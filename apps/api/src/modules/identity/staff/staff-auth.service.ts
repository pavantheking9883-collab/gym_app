import { createHash } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { AuthLevel, RoleCode } from '@gym/types';
import { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { PasswordHashService } from '../crypto/password-hash.service';
import { SessionService } from '../sessions/session.service';

const MFA_MANDATORY_ROLES = new Set<RoleCode>([
  'SUPER_ADMIN',
  'GYM_ADMIN',
  'TRAINER',
  'STAFF',
]);
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const RATE_WINDOW_SECONDS = 900;
const MAX_ATTEMPTS_PER_IP = 30;
const MAX_ATTEMPTS_PER_IDENTIFIER = 10;

export interface StaffLoginInput {
  gymSlug: string;
  identifier: string;
  password: string;
  forceLogoutPrevious?: boolean;
}

export interface StaffLoginSessionResponse {
  userId: string;
  gymId: string;
  roles: RoleCode[];
  authLevel: AuthLevel;
  accessToken: string;
  expiresInSeconds: number;
  refreshCookieValue: string;
  refreshMaxAgeMs: number;
}

export interface VerifiedStaffCredential {
  userId: string;
  roles: RoleCode[];
  mfaRequired: boolean;
  mfaEnabled: boolean;
  tokenEpoch: number;
}

type TenantTx = Parameters<Parameters<typeof runWithTenantContext>[2]>[0];

@Injectable()
export class StaffAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly passwordHash: PasswordHashService,
    private readonly sessionService: SessionService,
  ) {}

  async login(
    input: StaffLoginInput,
    clientIp: string,
    userAgent: string,
  ): Promise<StaffLoginSessionResponse> {
    const normalizedIdentifier = input.identifier.trim().toLowerCase();
    const gym = await this.prisma.gym.findUnique({
      where: { slug: input.gymSlug.trim() },
      select: { id: true },
    });

    if (!gym) {
      await this.passwordHash.verifyDummy(input.password);
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      });
    }

    await this.enforceRateLimit(gym.id, normalizedIdentifier, clientIp);

    const authOutcome = await runWithTenantContext(this.prisma, gym.id, async (tx) => {
      const cred = await this.verifyStaffCredentialInsideTx({
        tx,
        gymId: gym.id,
        rawIdentifier: input.identifier.trim(),
        normalizedIdentifier,
        password: input.password,
        auditContext: 'STAFF_LOGIN',
      });

      if (!cred) {
        return { ok: false as const, conflict: false as const };
      }

      const activeSessions = await tx.refreshToken.findMany({
        where: {
          gymId: gym.id,
          userId: cred.userId,
          revokedAt: null,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { familyId: true },
      });

      if (activeSessions.length > 0 && !input.forceLogoutPrevious) {
        return {
          ok: false as const,
          conflict: true as const,
          activeDeviceCount: activeSessions.length,
        };
      }

      let tokenEpoch = cred.tokenEpoch;
      const replacedFamilyIds: string[] = [];

      if (activeSessions.length > 0 && input.forceLogoutPrevious) {
        await tx.refreshToken.updateMany({
          where: { gymId: gym.id, userId: cred.userId, revokedAt: null },
          data: { revokedAt: new Date(), revocationReason: 'SINGLE_DEVICE_REPLACE' },
        });
        const updatedUser = await tx.user.update({
          where: { id: cred.userId },
          data: { tokenEpoch: { increment: 1 } },
          select: { tokenEpoch: true },
        });
        tokenEpoch = updatedUser.tokenEpoch;
        for (const s of activeSessions) {
          replacedFamilyIds.push(s.familyId);
        }

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: gym.id,
            actorUserId: cred.userId,
            action: 'AUTH_PREVIOUS_DEVICE_LOGGED_OUT',
            targetType: 'user',
            targetId: cred.userId,
            metadata: { replacedCount: activeSessions.length, newTokenEpoch: tokenEpoch },
          },
        });
      }

      const mfaMandatory = cred.mfaRequired || cred.roles.some((r) => MFA_MANDATORY_ROLES.has(r));

      let authLevel: AuthLevel = 'FULL';
      if (mfaMandatory) {
        authLevel = cred.mfaEnabled ? 'MFA_PENDING' : 'MFA_ENROLLMENT_REQUIRED';
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: gym.id,
          actorUserId: cred.userId,
          action: 'AUTH_STAFF_LOGIN_SUCCESS',
          targetType: 'user',
          targetId: cred.userId,
          metadata: { authLevel, roles: cred.roles },
        },
      });

      return {
        ok: true as const,
        userId: cred.userId,
        roles: cred.roles,
        authLevel,
        tokenEpoch,
        replacedFamilyIds,
      };
    });

    if (!authOutcome.ok) {
      if (authOutcome.conflict) {
        throw new ConflictException({
          errorCode: 'ACTIVE_SESSION_EXISTS',
          message:
            'You are already logged in on another device. Continuing here will automatically log out the previous device.',
        });
      }
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      });
    }

    if (authOutcome.replacedFamilyIds.length > 0) {
      const redisClient = this.redis.getClient();
      await Promise.all([
        redisClient
          .set(`user:token_epoch:${gym.id}:${authOutcome.userId}`, String(authOutcome.tokenEpoch), 'EX', 900)
          .catch(() => {}),
        ...authOutcome.replacedFamilyIds.map((familyId) =>
          redisClient
            .set(`session:revoked:${gym.id}:${familyId}`, '1', 'EX', 960)
            .catch(() => {}),
        ),
      ]);
    }

    const session = await this.sessionService.issueSession({
      userId: authOutcome.userId,
      gymId: gym.id,
      roles: authOutcome.roles,
      authLevel: authOutcome.authLevel,
      tokenEpoch: authOutcome.tokenEpoch,
      clientIp,
      userAgent,
    });

    return {
      userId: authOutcome.userId,
      gymId: gym.id,
      roles: authOutcome.roles,
      authLevel: authOutcome.authLevel,
      accessToken: session.accessToken,
      expiresInSeconds: session.expiresInSeconds,
      refreshCookieValue: session.refreshCookieValue,
      refreshMaxAgeMs: session.refreshMaxAgeMs,
    };
  }

  async changePassword(params: {
    gymId: string;
    userId: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<{ changed: true }> {
    const { gymId, userId, currentPassword, newPassword } = params;
    const newHash = await this.passwordHash.hashSecret(newPassword);

    const outcome = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, gymId: true, passwordHash: true, isActive: true },
      });
      if (!user || user.gymId !== gymId || !user.isActive || !user.passwordHash) {
        return { ok: false as const };
      }

      const valid = await this.passwordHash.verifySecret(user.passwordHash, currentPassword);
      if (!valid) {
        return { ok: false as const };
      }

      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newHash, updatedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_PASSWORD_CHANGED',
          targetType: 'user',
          targetId: userId,
        },
      });

      return { ok: true as const };
    });

    if (!outcome.ok) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect.',
      });
    }

    return { changed: true };
  }

  /**
   * Shared atomic credential verification + 5-attempt lockout helper for staff login
   * and owner MFA recovery initiation. Locks the user row via SELECT ... FOR UPDATE
   * to prevent concurrent password attempts from bypassing lockout.
   */
  async verifyStaffCredentialInsideTx(params: {
    tx: TenantTx;
    gymId: string;
    rawIdentifier: string;
    normalizedIdentifier: string;
    password: string;
    requiredRole?: RoleCode;
    auditContext: 'STAFF_LOGIN' | 'OWNER_MFA_RECOVERY';
  }): Promise<VerifiedStaffCredential | null> {
    const now = new Date();
    const digitsOnly = params.rawIdentifier.replace(/\D/g, '');
    const normalizedPhoneCandidates =
      digitsOnly.length === 10
        ? [params.rawIdentifier, `+91${digitsOnly}`, digitsOnly]
        : [params.rawIdentifier];
    const normalizedLoginId = params.rawIdentifier.trim().toUpperCase();
    const lockedRows = await params.tx.$queryRaw<
      Array<{
        id: string;
        password_hash: string | null;
        is_active: boolean;
        suspended_at: Date | null;
        deleted_at: Date | null;
        mfa_required: boolean;
        mfa_enabled: boolean;
        failed_login_attempts: number;
        locked_until: Date | null;
        token_epoch: number;
      }>
    >`
      SELECT id, password_hash, is_active, suspended_at, deleted_at,
             mfa_required, mfa_enabled, failed_login_attempts, locked_until, token_epoch
      FROM users
      WHERE gym_id = ${params.gymId}::uuid
        AND (
          LOWER(email) = ${params.normalizedIdentifier}
          OR phone = ANY(${normalizedPhoneCandidates}::text[])
          OR UPPER(login_id) = ${normalizedLoginId}
        )
      LIMIT 1
      FOR UPDATE
    `;
    const user = lockedRows[0];

    if (!user || !user.password_hash) {
      await this.passwordHash.verifyDummy(params.password);
      await params.tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: null,
          action: 'AUTH_STAFF_LOGIN_FAILED',
          targetType: 'user',
          targetId: null,
          metadata: { reason: 'UNKNOWN_OR_NO_PASSWORD', context: params.auditContext },
        },
      });
      return null;
    }

    if (user.deleted_at !== null || !user.is_active || user.suspended_at !== null) {
      await this.passwordHash.verifyDummy(params.password);
      await params.tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: user.id,
          action: 'AUTH_STAFF_LOGIN_REJECTED_INACTIVE',
          targetType: 'user',
          targetId: user.id,
          metadata: {
            suspended: user.suspended_at !== null,
            isActive: user.is_active,
            context: params.auditContext,
          },
        },
      });
      return null;
    }

    if (user.locked_until && user.locked_until > now) {
      await this.passwordHash.verifyDummy(params.password);
      await params.tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: user.id,
          action: 'AUTH_STAFF_LOGIN_LOCKED',
          targetType: 'user',
          targetId: user.id,
          metadata: { lockedUntil: user.locked_until.toISOString(), context: params.auditContext },
        },
      });
      return null;
    }

    const passwordValid = await this.passwordHash.verifySecret(params.password, user.password_hash);
    if (!passwordValid) {
      const nextAttempts = user.failed_login_attempts + 1;
      const lockedUntil =
        nextAttempts >= MAX_FAILED_ATTEMPTS ? new Date(now.getTime() + LOCKOUT_MS) : null;

      await params.tx.user.update({
        where: { gymId_id: { gymId: params.gymId, id: user.id } },
        data: {
          failedLoginAttempts: nextAttempts,
          lockedUntil,
        },
      });

      await params.tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: user.id,
          action: 'AUTH_STAFF_LOGIN_FAILED',
          targetType: 'user',
          targetId: user.id,
          metadata: {
            reason: 'BAD_PASSWORD',
            failedAttempts: nextAttempts,
            locked: lockedUntil !== null,
            context: params.auditContext,
          },
        },
      });

      return null;
    }

    const userRoles = await params.tx.userRole.findMany({
      where: { gymId: params.gymId, userId: user.id, revokedAt: null },
      select: { role: { select: { code: true } } },
    });
    const roles = userRoles.map((ur) => ur.role.code as RoleCode);

    if (params.requiredRole && !roles.includes(params.requiredRole)) {
      await params.tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: user.id,
          action: 'AUTH_STAFF_LOGIN_FAILED',
          targetType: 'user',
          targetId: user.id,
          metadata: { reason: 'ROLE_MISMATCH', context: params.auditContext },
        },
      });
      return null;
    }

    await params.tx.user.update({
      where: { gymId_id: { gymId: params.gymId, id: user.id } },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    return {
      userId: user.id,
      roles,
      mfaRequired: user.mfa_required,
      mfaEnabled: user.mfa_enabled,
      tokenEpoch: user.token_epoch,
    };
  }

  async enforceRateLimit(
    gymId: string,
    normalizedIdentifier: string,
    clientIp: string,
  ): Promise<void> {
    const identHash = createHash('sha256').update(normalizedIdentifier).digest('hex');
    const ipKey = `staff:login:rl:ip:${gymId}:${clientIp}`;
    const identKey = `staff:login:rl:ident:${gymId}:${identHash}`;

    let ipCount = 0;
    let identCount = 0;

    try {
      const client = this.redis.getClient();
      const pipeline = client.pipeline();
      pipeline.incr(ipKey);
      pipeline.expire(ipKey, RATE_WINDOW_SECONDS, 'NX');
      pipeline.incr(identKey);
      pipeline.expire(identKey, RATE_WINDOW_SECONDS, 'NX');
      const res = await pipeline.exec();
      if (!res || res.some(([err]) => err !== null)) {
        throw new Error('Redis rate limit pipeline error');
      }
      ipCount = Number(res[0]?.[1] ?? 0);
      identCount = Number(res[2]?.[1] ?? 0);
    } catch {
      throw new ServiceUnavailableException({
        errorCode: 'RATE_LIMIT_UNAVAILABLE',
        message: 'Authentication rate limiter is temporarily unavailable',
      });
    }

    if (ipCount > MAX_ATTEMPTS_PER_IP || identCount > MAX_ATTEMPTS_PER_IDENTIFIER) {
      throw new HttpException(
        {
          errorCode: 'RATE_LIMITED',
          message: 'Too many login attempts. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
