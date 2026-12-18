import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { AuthLevel, RoleCode, SessionSummary } from '@gym/types';
import { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { JwtTokenService } from '../tokens/jwt-token.service';

export const REFRESH_COOKIE_NAME = 'gym_refresh_token';
const SESSION_REVOKED_MARKER_TTL_SEC = 960; // 15-min access token + 30s clock skew + buffer
const STAFF_REFRESH_TTL_DAYS = 7;
const MEMBER_REFRESH_TTL_DAYS = 30;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface IssuedSessionResult {
  accessToken: string;
  expiresInSeconds: number;
  authLevel: AuthLevel;
  sessionId: string;
  refreshCookieValue: string;
  refreshMaxAgeMs: number;
}

interface LockedRefreshRow {
  id: string;
  gym_id: string;
  user_id: string;
  family_id: string;
  auth_level: AuthLevel;
  used_at: Date | null;
  revoked_at: Date | null;
  expires_at: Date;
}

@Injectable()
export class SessionService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly jwtTokenService: JwtTokenService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    this.getPepper();
  }

  private getPepper(): string {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const configured = this.configService.get<string>('OTP_HMAC_PEPPER');
    if (nodeEnv === 'production') {
      if (!configured || configured.length < 32) {
        throw new Error('OTP_HMAC_PEPPER (>= 32 chars) is required in production');
      }
      return configured;
    }
    if (configured !== undefined && configured.length < 32) {
      throw new Error('OTP_HMAC_PEPPER must be at least 32 characters');
    }
    return configured ?? 'dev-only-otp-hmac-pepper-change-in-production-32b';
  }

  private hashToken(rawCookieValue: string): string {
    return createHash('sha256').update(rawCookieValue).digest('hex');
  }

  private hashClientAttr(prefix: string, value: string): string {
    return createHmac('sha256', this.getPepper()).update(`${prefix}:${value}`).digest('hex');
  }

  private isStaffRoles(roles: RoleCode[]): boolean {
    return roles.some((r) =>
      ['SUPER_ADMIN', 'GYM_OWNER', 'GYM_ADMIN', 'TRAINER', 'STAFF'].includes(r),
    );
  }

  private async markSessionRevokedInRedis(gymId: string, familyId: string): Promise<void> {
    await this.redisService
      .getClient()
      .set(`session:revoked:${gymId}:${familyId}`, '1', 'EX', SESSION_REVOKED_MARKER_TTL_SEC)
      .catch(() => {});
  }

  async issueSession(params: {
    userId: string;
    gymId: string;
    roles: RoleCode[];
    authLevel: AuthLevel;
    tokenEpoch: number;
    clientIp: string;
    userAgent: string;
  }): Promise<IssuedSessionResult> {
    const familyId = generateUuidV7();
    const tokenId = generateUuidV7();
    const rawSecret = randomBytes(32).toString('base64url');
    const refreshCookieValue = `${params.gymId}.${rawSecret}`;
    const tokenHash = this.hashToken(refreshCookieValue);
    const ipHash = this.hashClientAttr('ip', params.clientIp || 'unknown');
    const ttlDays = this.isStaffRoles(params.roles)
      ? STAFF_REFRESH_TTL_DAYS
      : MEMBER_REFRESH_TTL_DAYS;
    const refreshMaxAgeMs = ttlDays * 86400 * 1000;
    const expiresAt = new Date(Date.now() + refreshMaxAgeMs);

    await runWithTenantContext(this.prisma, params.gymId, async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: tokenId,
          gymId: params.gymId,
          userId: params.userId,
          tokenHash,
          familyId,
          authLevel: params.authLevel,
          deviceInfo: (params.userAgent || 'unknown').slice(0, 255),
          ipHash,
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.userId,
          action:
            params.authLevel === 'FULL' ? 'AUTH_SESSION_ISSUED' : 'AUTH_SESSION_RESTRICTED_ISSUED',
          targetType: 'refresh_token_family',
          targetId: familyId,
          metadata: { authLevel: params.authLevel, roles: params.roles },
        },
      });
    });

    await this.redisService
      .getClient()
      .set(
        `user:token_epoch:${params.gymId}:${params.userId}`,
        String(params.tokenEpoch),
        'EX',
        900,
      )
      .catch(() => {});

    const { accessToken, expiresInSeconds } = this.jwtTokenService.issueAccessToken({
      userId: params.userId,
      gymId: params.gymId,
      sid: familyId,
      roles: params.roles,
      authLevel: params.authLevel,
      ver: params.tokenEpoch,
    });

    return {
      accessToken,
      expiresInSeconds,
      authLevel: params.authLevel,
      sessionId: familyId,
      refreshCookieValue,
      refreshMaxAgeMs,
    };
  }

  /**
   * Strict atomic single-use refresh rotation via PostgreSQL SELECT ... FOR UPDATE.
   * No server-side plaintext credential caching in Redis; any replay of a consumed
   * token revokes the entire token family immediately.
   */
  async rotateRefreshToken(
    rawCookieValue: string,
    clientIp: string,
    userAgent: string,
  ): Promise<IssuedSessionResult> {
    const dotIdx = rawCookieValue.indexOf('.');
    if (dotIdx <= 0) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid refresh token',
      });
    }
    const gymId = rawCookieValue.slice(0, dotIdx);
    if (!UUID_REGEX.test(gymId)) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid refresh token',
      });
    }

    const gym = await this.prisma.gym.findUnique({ where: { id: gymId }, select: { id: true } });
    if (!gym) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid refresh token',
      });
    }

    const tokenHash = this.hashToken(rawCookieValue);
    const ipHash = this.hashClientAttr('ip', clientIp || 'unknown');

    const outcome = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.$queryRaw<LockedRefreshRow[]>`
        SELECT id, gym_id, user_id, family_id, auth_level, used_at, revoked_at, expires_at
        FROM refresh_tokens
        WHERE token_hash = ${tokenHash}
        FOR UPDATE
      `;
      const row = rows[0];
      if (!row) {
        return { kind: 'NOT_FOUND' as const };
      }
      if (row.revoked_at !== null) {
        return { kind: 'REVOKED' as const };
      }
      if (row.expires_at <= new Date()) {
        return { kind: 'EXPIRED' as const };
      }

      if (row.used_at !== null) {
        await tx.refreshToken.updateMany({
          where: { gymId, familyId: row.family_id, revokedAt: null },
          data: { revokedAt: new Date(), revocationReason: 'REUSE_DETECTED' },
        });
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId: row.user_id,
            action: 'AUTH_REFRESH_REUSE_DETECTED',
            targetType: 'refresh_token_family',
            targetId: row.family_id,
            metadata: { tokenId: row.id },
          },
        });
        return { kind: 'REUSE_DETECTED' as const, familyId: row.family_id };
      }

      const user = await tx.user.findUnique({
        where: { id: row.user_id },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          tokenEpoch: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      });

      if (!user || user.deletedAt !== null || !user.isActive || user.suspendedAt !== null) {
        await tx.refreshToken.updateMany({
          where: { gymId, familyId: row.family_id, revokedAt: null },
          data: { revokedAt: new Date(), revocationReason: 'ACCOUNT_SUSPENDED' },
        });
        return { kind: 'SUSPENDED' as const, familyId: row.family_id };
      }

      const roles = user.userRoles.map((ur) => ur.role.code as RoleCode);
      const newTokenId = generateUuidV7();
      const newSecret = randomBytes(32).toString('base64url');
      const newCookieValue = `${gymId}.${newSecret}`;
      const newTokenHash = this.hashToken(newCookieValue);
      const ttlDays = this.isStaffRoles(roles) ? STAFF_REFRESH_TTL_DAYS : MEMBER_REFRESH_TTL_DAYS;
      const refreshMaxAgeMs = ttlDays * 86400 * 1000;
      const now = new Date();

      await tx.refreshToken.create({
        data: {
          id: newTokenId,
          gymId,
          userId: user.id,
          tokenHash: newTokenHash,
          familyId: row.family_id,
          authLevel: row.auth_level,
          deviceInfo: (userAgent || 'unknown').slice(0, 255),
          ipHash,
          expiresAt: new Date(Date.now() + refreshMaxAgeMs),
        },
      });

      await tx.refreshToken.update({
        where: { id: row.id },
        data: { usedAt: now, lastUsedAt: now, replacedByTokenId: newTokenId },
      });

      const { accessToken, expiresInSeconds } = this.jwtTokenService.issueAccessToken({
        userId: user.id,
        gymId,
        sid: row.family_id,
        roles,
        authLevel: row.auth_level,
        ver: user.tokenEpoch,
      });

      return {
        kind: 'ROTATED' as const,
        userId: user.id,
        tokenEpoch: user.tokenEpoch,
        result: {
          accessToken,
          expiresInSeconds,
          authLevel: row.auth_level,
          sessionId: row.family_id,
          refreshCookieValue: newCookieValue,
          refreshMaxAgeMs,
        },
      };
    });

    if (outcome.kind === 'SUSPENDED') {
      await this.markSessionRevokedInRedis(gymId, outcome.familyId);
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_SUSPENDED',
        message: 'Account is suspended or inactive',
      });
    }
    if (outcome.kind === 'REUSE_DETECTED') {
      await this.markSessionRevokedInRedis(gymId, outcome.familyId);
      throw new UnauthorizedException({
        errorCode: 'REFRESH_REUSE_DETECTED',
        message: 'Refresh token reuse detected; session family revoked',
      });
    }
    if (outcome.kind !== 'ROTATED') {
      throw new UnauthorizedException({
        errorCode: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid or expired refresh token',
      });
    }

    await this.redisService
      .getClient()
      .set(`user:token_epoch:${gymId}:${outcome.userId}`, String(outcome.tokenEpoch), 'EX', 900)
      .catch(() => {});

    return outcome.result;
  }

  async listSessions(
    gymId: string,
    userId: string,
    currentFamilyId?: string,
  ): Promise<SessionSummary[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const tokens = await tx.refreshToken.findMany({
        where: {
          gymId,
          userId,
          revokedAt: null,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          familyId: true,
          deviceInfo: true,
          authLevel: true,
          createdAt: true,
          lastUsedAt: true,
          expiresAt: true,
        },
      });

      return tokens.map((t) => ({
        id: t.familyId,
        deviceInfo: t.deviceInfo,
        authLevel: t.authLevel,
        createdAt: t.createdAt.toISOString(),
        lastUsedAt: t.lastUsedAt ? t.lastUsedAt.toISOString() : null,
        expiresAt: t.expiresAt.toISOString(),
        isCurrent: t.familyId === currentFamilyId,
      }));
    });
  }

  async revokeSession(gymId: string, userId: string, familyId: string): Promise<void> {
    if (!UUID_REGEX.test(familyId)) {
      throw new NotFoundException({ errorCode: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }

    await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const updated = await tx.refreshToken.updateMany({
        where: { gymId, userId, familyId, revokedAt: null },
        data: { revokedAt: new Date(), revocationReason: 'USER_REVOKED' },
      });

      if (updated.count === 0) {
        throw new NotFoundException({
          errorCode: 'SESSION_NOT_FOUND',
          message: 'Active session not found',
        });
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_SESSION_REVOKED',
          targetType: 'refresh_token_family',
          targetId: familyId,
        },
      });
    });

    await this.markSessionRevokedInRedis(gymId, familyId);
  }

  async logoutAll(gymId: string, userId: string): Promise<void> {
    const newEpoch = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      await tx.refreshToken.updateMany({
        where: { gymId, userId, revokedAt: null },
        data: { revokedAt: new Date(), revocationReason: 'LOGOUT_ALL' },
      });

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { tokenEpoch: { increment: 1 } },
        select: { tokenEpoch: true },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_LOGOUT_ALL',
          targetType: 'user',
          targetId: userId,
          metadata: { newTokenEpoch: updatedUser.tokenEpoch },
        },
      });

      return updatedUser.tokenEpoch;
    });

    await this.redisService
      .getClient()
      .set(`user:token_epoch:${gymId}:${userId}`, String(newEpoch), 'EX', 900)
      .catch(() => {});
  }
}
