import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { RoleCode } from '@gym/types';
import { PrismaService } from '../../../infra/prisma.service';
import { AccountSecurityService } from '../account-security.service';
import { PasswordHashService } from '../crypto/password-hash.service';
import { type IssuedSessionResult, SessionService } from '../sessions/session.service';
import {
  type LockedMfaSecretRow,
  MAX_MFA_FAILED_ATTEMPTS,
  MFA_LOCKOUT_MS,
  MfaVerifierService,
} from './mfa-verifier.service';
import { TotpCryptoService } from './totp-crypto.service';

@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly totpCrypto: TotpCryptoService,
    private readonly passwordHash: PasswordHashService,
    private readonly mfaVerifier: MfaVerifierService,
    private readonly sessionService: SessionService,
    private readonly accountSecurity: AccountSecurityService,
  ) {}

  async enroll(
    gymId: string,
    userId: string,
  ): Promise<{ otpauthUri: string; secretBase32: string; recoveryCodes: string[] }> {
    const secretBase32 = this.totpCrypto.generateSecretBase32();
    const keyVersion = this.totpCrypto.getActiveKeyVersion();
    const encryptedSecret = this.totpCrypto.encryptSecret(secretBase32, gymId, userId, keyVersion);
    const { plaintextCodes, hashes } = await this.totpCrypto.generateRecoveryCodes();

    const { gymName, accountLabel } = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const now = new Date();
      const user = await tx.user.findUnique({
        where: { gymId_id: { gymId, id: userId } },
        select: {
          id: true,
          email: true,
          phone: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          mfaEnabled: true,
          gym: { select: { name: true } },
          mfaSecret: { select: { enrollmentDeadlineAt: true } },
        },
      });

      if (!user || user.deletedAt !== null || !user.isActive || user.suspendedAt !== null) {
        throw new ForbiddenException({
          errorCode: 'ACCOUNT_INACTIVE',
          message: 'Account is not active',
        });
      }

      if (user.mfaEnabled) {
        throw new ConflictException({
          errorCode: 'MFA_ALREADY_ENABLED',
          message: 'MFA is already enabled for this account',
        });
      }

      if (user.mfaSecret?.enrollmentDeadlineAt && user.mfaSecret.enrollmentDeadlineAt < now) {
        throw new ForbiddenException({
          errorCode: 'MFA_ENROLLMENT_DEADLINE_EXPIRED',
          message: 'MFA re-enrollment deadline has expired. Please initiate recovery again.',
        });
      }

      await tx.userMfaSecret.upsert({
        where: { gymId_userId: { gymId, userId } },
        create: {
          id: generateUuidV7(),
          gymId,
          userId,
          encryptedSecret,
          keyVersion,
          recoveryCodeHashes: hashes,
          enrolledAt: null,
          lastVerifiedStep: null,
          failedAttempts: 0,
          lockedUntil: null,
        },
        update: {
          encryptedSecret,
          keyVersion,
          recoveryCodeHashes: hashes,
          enrolledAt: null,
          lastVerifiedStep: null,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_MFA_ENROLL_INITIATED',
          targetType: 'user',
          targetId: userId,
          metadata: { keyVersion },
        },
      });

      return {
        gymName: user.gym.name,
        accountLabel: user.email ?? user.phone,
      };
    });

    const otpauthUri = this.totpCrypto.buildOtpAuthUri(gymName, accountLabel, secretBase32);
    return { otpauthUri, secretBase32, recoveryCodes: plaintextCodes };
  }

  async confirmEnrollment(
    gymId: string,
    userId: string,
    sessionId: string,
    code: string,
    clientIp: string,
    userAgent: string,
  ): Promise<IssuedSessionResult & { userId: string; gymId: string; roles: RoleCode[] }> {
    const outcome = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const now = new Date();
      const user = await tx.user.findUnique({
        where: { gymId_id: { gymId, id: userId } },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          mfaEnabled: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      });

      if (!user || user.deletedAt !== null || !user.isActive || user.suspendedAt !== null) {
        throw new ForbiddenException({
          errorCode: 'ACCOUNT_INACTIVE',
          message: 'Account is not active',
        });
      }
      if (user.mfaEnabled) {
        throw new ConflictException({
          errorCode: 'MFA_ALREADY_ENABLED',
          message: 'MFA is already enabled',
        });
      }

      const verification = await this.mfaVerifier.verifyLockedTotp({
        tx,
        gymId,
        userId,
        code,
        requireEnrolled: false,
        auditActionOnFail: 'AUTH_MFA_CONFIRM_FAILED',
        now,
      });

      if (!verification.valid) {
        return {
          ok: false as const,
          errorCode: verification.errorCode,
          message: verification.message,
        };
      }

      await tx.userMfaSecret.update({
        where: { id: verification.mfa.id },
        data: {
          enrolledAt: now,
          enrollmentDeadlineAt: null,
        },
      });

      const updatedUser = await tx.user.update({
        where: { gymId_id: { gymId, id: userId } },
        data: {
          mfaEnabled: true,
          tokenEpoch: { increment: 1 },
        },
        select: { tokenEpoch: true },
      });

      await tx.refreshToken.updateMany({
        where: { gymId, userId, familyId: sessionId, revokedAt: null },
        data: { revokedAt: now, revocationReason: 'MFA_ENROLLED_UPGRADE' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_MFA_ENROLLED',
          targetType: 'user',
          targetId: userId,
          metadata: { newTokenEpoch: updatedUser.tokenEpoch },
        },
      });

      return {
        ok: true as const,
        roles: user.userRoles.map((ur) => ur.role.code as RoleCode),
        tokenEpoch: updatedUser.tokenEpoch,
      };
    });

    if (!outcome.ok) {
      throw new UnauthorizedException({
        errorCode: outcome.errorCode,
        message: outcome.message,
      });
    }

    await this.accountSecurity.syncRevokedTokenEpoch(gymId, userId, outcome.tokenEpoch, [
      sessionId,
    ]);

    const issued = await this.sessionService.issueSession({
      userId,
      gymId,
      roles: outcome.roles,
      authLevel: 'FULL',
      tokenEpoch: outcome.tokenEpoch,
      clientIp,
      userAgent,
    });

    return { ...issued, userId, gymId, roles: outcome.roles };
  }

  async verifyMfa(
    gymId: string,
    userId: string,
    sessionId: string,
    code: string,
    clientIp: string,
    userAgent: string,
  ): Promise<IssuedSessionResult & { userId: string; gymId: string; roles: RoleCode[] }> {
    const outcome = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const now = new Date();
      const user = await tx.user.findUnique({
        where: { gymId_id: { gymId, id: userId } },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          mfaEnabled: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      });

      if (!user || user.deletedAt !== null || !user.isActive || user.suspendedAt !== null) {
        throw new ForbiddenException({
          errorCode: 'ACCOUNT_INACTIVE',
          message: 'Account is not active',
        });
      }
      if (!user.mfaEnabled) {
        throw new BadRequestException({
          errorCode: 'MFA_NOT_ENROLLED',
          message: 'MFA is not enabled on this account',
        });
      }

      const verification = await this.mfaVerifier.verifyLockedTotp({
        tx,
        gymId,
        userId,
        code,
        requireEnrolled: true,
        auditActionOnFail: 'AUTH_MFA_VERIFY_FAILED',
        now,
      });

      if (!verification.valid) {
        return {
          ok: false as const,
          errorCode: verification.errorCode,
          message: verification.message,
        };
      }

      const updatedUser = await tx.user.update({
        where: { gymId_id: { gymId, id: userId } },
        data: { tokenEpoch: { increment: 1 } },
        select: { tokenEpoch: true },
      });

      await tx.refreshToken.updateMany({
        where: { gymId, userId, familyId: sessionId, revokedAt: null },
        data: { revokedAt: now, revocationReason: 'MFA_VERIFIED_UPGRADE' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_MFA_VERIFIED',
          targetType: 'user',
          targetId: userId,
          metadata: { newTokenEpoch: updatedUser.tokenEpoch },
        },
      });

      return {
        ok: true as const,
        roles: user.userRoles.map((ur) => ur.role.code as RoleCode),
        tokenEpoch: updatedUser.tokenEpoch,
      };
    });

    if (!outcome.ok) {
      throw new UnauthorizedException({
        errorCode: outcome.errorCode,
        message: outcome.message,
      });
    }

    await this.accountSecurity.syncRevokedTokenEpoch(gymId, userId, outcome.tokenEpoch, [
      sessionId,
    ]);

    const issued = await this.sessionService.issueSession({
      userId,
      gymId,
      roles: outcome.roles,
      authLevel: 'FULL',
      tokenEpoch: outcome.tokenEpoch,
      clientIp,
      userAgent,
    });

    return { ...issued, userId, gymId, roles: outcome.roles };
  }

  async recoverWithCode(
    gymId: string,
    userId: string,
    sessionId: string,
    recoveryCode: string,
    clientIp: string,
    userAgent: string,
  ): Promise<
    IssuedSessionResult & {
      userId: string;
      gymId: string;
      roles: RoleCode[];
      remainingRecoveryCodes: number;
    }
  > {
    const normalizedCode = recoveryCode.trim().toUpperCase();

    const outcome = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const now = new Date();
      const user = await tx.user.findUnique({
        where: { gymId_id: { gymId, id: userId } },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          mfaEnabled: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      });

      if (!user || user.deletedAt !== null || !user.isActive || user.suspendedAt !== null) {
        throw new ForbiddenException({
          errorCode: 'ACCOUNT_INACTIVE',
          message: 'Account is not active',
        });
      }
      if (!user.mfaEnabled) {
        throw new BadRequestException({
          errorCode: 'MFA_NOT_ENROLLED',
          message: 'MFA is not enabled on this account',
        });
      }

      const lockedRows = await tx.$queryRaw<LockedMfaSecretRow[]>`
        SELECT id, encrypted_secret, key_version, recovery_code_hashes, enrolled_at,
               enrollment_deadline_at, last_verified_step, failed_attempts, locked_until
        FROM user_mfa_secrets
        WHERE gym_id = ${gymId}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;
      const mfa = lockedRows[0];
      if (!mfa || !mfa.enrolled_at) {
        throw new BadRequestException({
          errorCode: 'MFA_NOT_ENROLLED',
          message: 'MFA is not enrolled',
        });
      }

      if (mfa.locked_until && mfa.locked_until > now) {
        throw new ForbiddenException({
          errorCode: 'MFA_LOCKED',
          message: 'Too many failed MFA attempts. Please try again later.',
        });
      }

      let matchedIndex = -1;
      for (let i = 0; i < mfa.recovery_code_hashes.length; i += 1) {
        const hash = mfa.recovery_code_hashes[i];
        if (hash && (await this.passwordHash.verifySecret(normalizedCode, hash))) {
          matchedIndex = i;
          break;
        }
      }

      if (matchedIndex === -1) {
        const nextAttempts = mfa.failed_attempts + 1;
        const lockedUntil =
          nextAttempts >= MAX_MFA_FAILED_ATTEMPTS ? new Date(now.getTime() + MFA_LOCKOUT_MS) : null;

        await tx.userMfaSecret.update({
          where: { id: mfa.id },
          data: { failedAttempts: nextAttempts, lockedUntil },
        });
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId: userId,
            action: 'AUTH_MFA_RECOVERY_CODE_FAILED',
            targetType: 'user',
            targetId: userId,
            metadata: { failedAttempts: nextAttempts, locked: lockedUntil !== null },
          },
        });
        return { ok: false as const };
      }

      const remainingHashes = mfa.recovery_code_hashes.filter((_, idx) => idx !== matchedIndex);
      await tx.userMfaSecret.update({
        where: { id: mfa.id },
        data: {
          recoveryCodeHashes: remainingHashes,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });

      const updatedUser = await tx.user.update({
        where: { gymId_id: { gymId, id: userId } },
        data: { tokenEpoch: { increment: 1 } },
        select: { tokenEpoch: true },
      });

      await tx.refreshToken.updateMany({
        where: { gymId, userId, familyId: sessionId, revokedAt: null },
        data: { revokedAt: now, revocationReason: 'MFA_RECOVERY_CODE_USED' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_MFA_RECOVERY_CODE_USED',
          targetType: 'user',
          targetId: userId,
          metadata: {
            remainingRecoveryCodes: remainingHashes.length,
            newTokenEpoch: updatedUser.tokenEpoch,
          },
        },
      });

      return {
        ok: true as const,
        roles: user.userRoles.map((ur) => ur.role.code as RoleCode),
        tokenEpoch: updatedUser.tokenEpoch,
        remainingRecoveryCodes: remainingHashes.length,
      };
    });

    if (!outcome.ok) {
      throw new UnauthorizedException({
        errorCode: 'MFA_INVALID_RECOVERY_CODE',
        message: 'Invalid recovery code',
      });
    }

    await this.accountSecurity.syncRevokedTokenEpoch(gymId, userId, outcome.tokenEpoch, [
      sessionId,
    ]);

    const issued = await this.sessionService.issueSession({
      userId,
      gymId,
      roles: outcome.roles,
      authLevel: 'FULL',
      tokenEpoch: outcome.tokenEpoch,
      clientIp,
      userAgent,
    });

    return {
      ...issued,
      userId,
      gymId,
      roles: outcome.roles,
      remainingRecoveryCodes: outcome.remainingRecoveryCodes,
    };
  }

  async regenerateRecoveryCodes(
    gymId: string,
    userId: string,
    code: string,
  ): Promise<{ recoveryCodes: string[] }> {
    const { plaintextCodes, hashes } = await this.totpCrypto.generateRecoveryCodes();

    const outcome = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const now = new Date();
      const verification = await this.mfaVerifier.verifyLockedTotp({
        tx,
        gymId,
        userId,
        code,
        requireEnrolled: true,
        auditActionOnFail: 'AUTH_MFA_REGENERATE_CODES_FAILED',
        now,
      });

      if (!verification.valid) {
        return {
          ok: false as const,
          errorCode: verification.errorCode,
          message: verification.message,
        };
      }

      await tx.userMfaSecret.update({
        where: { id: verification.mfa.id },
        data: { recoveryCodeHashes: hashes },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_MFA_RECOVERY_CODES_REGENERATED',
          targetType: 'user',
          targetId: userId,
          metadata: { count: hashes.length },
        },
      });

      return { ok: true as const };
    });

    if (!outcome.ok) {
      throw new UnauthorizedException({
        errorCode: outcome.errorCode,
        message: outcome.message,
      });
    }

    return { recoveryCodes: plaintextCodes };
  }

  async resetNonOwnerMfa(params: {
    gymId: string;
    actorUserId: string;
    targetUserId: string;
    reason: string;
    freshTotpCode: string;
  }): Promise<{ targetUserId: string; resetAt: string }> {
    const result = await runWithTenantContext(this.prisma, params.gymId, async (tx) => {
      const now = new Date();
      const [actor, target] = await Promise.all([
        tx.user.findUnique({
          where: { gymId_id: { gymId: params.gymId, id: params.actorUserId } },
          select: {
            id: true,
            isActive: true,
            suspendedAt: true,
            deletedAt: true,
            mfaEnabled: true,
            userRoles: {
              where: { revokedAt: null },
              select: { role: { select: { code: true } } },
            },
          },
        }),
        tx.user.findUnique({
          where: { gymId_id: { gymId: params.gymId, id: params.targetUserId } },
          select: {
            id: true,
            deletedAt: true,
            userRoles: {
              where: { revokedAt: null },
              select: { role: { select: { code: true } } },
            },
          },
        }),
      ]);

      if (!actor || actor.deletedAt !== null || !actor.isActive || actor.suspendedAt !== null) {
        throw new ForbiddenException({
          errorCode: 'ACTOR_INACTIVE',
          message: 'Actor account is not active',
        });
      }

      const actorRoles = actor.userRoles.map((ur) => ur.role.code as RoleCode);
      if (!actorRoles.includes('GYM_OWNER') && !actorRoles.includes('SUPER_ADMIN')) {
        throw new ForbiddenException({
          errorCode: 'INSUFFICIENT_ROLE',
          message: 'Only GYM_OWNER or SUPER_ADMIN may reset staff MFA',
        });
      }

      if (!target || target.deletedAt !== null) {
        throw new NotFoundException({
          errorCode: 'USER_NOT_FOUND',
          message: 'Target user not found',
        });
      }

      const targetRoles = target.userRoles.map((ur) => ur.role.code as RoleCode);
      if (targetRoles.includes('GYM_OWNER') || targetRoles.includes('SUPER_ADMIN')) {
        throw new ForbiddenException({
          errorCode: 'OWNER_RECOVERY_WORKFLOW_REQUIRED',
          message: 'GYM_OWNER and SUPER_ADMIN MFA cannot be reset via standard staff reset',
        });
      }

      const verification = await this.mfaVerifier.verifyLockedTotp({
        tx,
        gymId: params.gymId,
        userId: params.actorUserId,
        code: params.freshTotpCode,
        requireEnrolled: true,
        auditActionOnFail: 'AUTH_MFA_ADMIN_RESET_TOTP_FAILED',
        now,
      });

      if (!verification.valid) {
        return {
          ok: false as const,
          errorCode: verification.errorCode,
          message: verification.message,
        };
      }

      const updatedTarget = await tx.user.update({
        where: { gymId_id: { gymId: params.gymId, id: params.targetUserId } },
        data: {
          mfaEnabled: false,
          tokenEpoch: { increment: 1 },
        },
        select: { tokenEpoch: true },
      });

      await tx.userMfaSecret.updateMany({
        where: { gymId: params.gymId, userId: params.targetUserId },
        data: {
          encryptedSecret: '',
          recoveryCodeHashes: [],
          enrolledAt: null,
          lastVerifiedStep: null,
          failedAttempts: 0,
          lockedUntil: null,
          resetCount: { increment: 1 },
          lastResetAt: now,
          lastResetByUserId: params.actorUserId,
        },
      });

      const activeFamilies = await tx.refreshToken.findMany({
        where: { gymId: params.gymId, userId: params.targetUserId, revokedAt: null },
        select: { familyId: true },
        distinct: ['familyId'],
      });

      await tx.refreshToken.updateMany({
        where: { gymId: params.gymId, userId: params.targetUserId, revokedAt: null },
        data: { revokedAt: now, revocationReason: 'MFA_ADMIN_RESET' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.actorUserId,
          action: 'AUTH_MFA_ADMIN_RESET',
          targetType: 'user',
          targetId: params.targetUserId,
          metadata: {
            reason: params.reason,
            newTokenEpoch: updatedTarget.tokenEpoch,
          },
        },
      });

      return {
        ok: true as const,
        tokenEpoch: updatedTarget.tokenEpoch,
        familyIds: activeFamilies.map((f) => f.familyId),
        resetAt: now.toISOString(),
      };
    });

    if (!result.ok) {
      throw new UnauthorizedException({
        errorCode: result.errorCode,
        message: result.message,
      });
    }

    await this.accountSecurity.syncRevokedTokenEpoch(
      params.gymId,
      params.targetUserId,
      result.tokenEpoch,
      result.familyIds,
    );

    return {
      targetUserId: params.targetUserId,
      resetAt: result.resetAt,
    };
  }
}
