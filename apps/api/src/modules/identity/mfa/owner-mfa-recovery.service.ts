import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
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
import { StaffAuthService } from '../staff/staff-auth.service';
import { MfaVerifierService } from './mfa-verifier.service';
import { SecurityNotificationService } from './security-notification.service';
import { TotpCryptoService } from './totp-crypto.service';

const NORMAL_WAIT_MS = 24 * 60 * 60 * 1000;
const ANOMALOUS_WAIT_MS = 72 * 60 * 60 * 1000;
const REQUEST_EXPIRY_MS = 48 * 60 * 60 * 1000;
const REENROLLMENT_DEADLINE_MS = 24 * 60 * 60 * 1000;
const MAX_REQUESTS_PER_30_DAYS = 3;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_REDEEM_FAILURES = 5;

interface LockedRecoveryRow {
  id: string;
  gym_id: string;
  owner_user_id: string;
  initiated_by_user_id: string | null;
  first_approver_user_id: string | null;
  second_approver_user_id: string | null;
  is_anomalous: boolean;
  requires_dual_approval: boolean;
  approval_token_hash: string | null;
  status: string;
  failed_redeem_attempts: number;
  eligible_at: Date | null;
  expires_at: Date;
}

@Injectable()
export class OwnerMfaRecoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHash: PasswordHashService,
    private readonly totpCrypto: TotpCryptoService,
    private readonly mfaVerifier: MfaVerifierService,
    private readonly staffAuthService: StaffAuthService,
    private readonly securityNotification: SecurityNotificationService,
    private readonly sessionService: SessionService,
    private readonly accountSecurity: AccountSecurityService,
  ) {}

  async initiate(
    input: {
      gymSlug: string;
      identifier: string;
      password: string;
      isAnomalous?: boolean;
    },
    clientIp: string,
  ): Promise<{
    requestId: string;
    status: 'PENDING_VERIFICATION';
    isAnomalous: boolean;
    expiresAt: string;
  }> {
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

    const normalizedIdentifier = input.identifier.trim().toLowerCase();
    await this.staffAuthService.enforceRateLimit(gym.id, normalizedIdentifier, clientIp);

    const outcome = await runWithTenantContext(this.prisma, gym.id, async (tx) => {
      const now = new Date();
      const cred = await this.staffAuthService.verifyStaffCredentialInsideTx({
        tx,
        gymId: gym.id,
        rawIdentifier: input.identifier.trim(),
        normalizedIdentifier,
        password: input.password,
        requiredRole: 'GYM_OWNER',
        auditContext: 'OWNER_MFA_RECOVERY',
      });

      if (!cred) {
        return { ok: false as const };
      }

      const existingActive = await tx.ownerMfaRecoveryRequest.findFirst({
        where: {
          gymId: gym.id,
          ownerUserId: cred.userId,
          status: { in: ['PENDING_VERIFICATION', 'APPROVED_WAITING'] },
        },
        select: { id: true },
      });
      if (existingActive) {
        throw new ConflictException({
          errorCode: 'RECOVERY_REQUEST_ALREADY_ACTIVE',
          message: 'An active MFA recovery request already exists for this owner',
        });
      }

      const recentCount = await tx.ownerMfaRecoveryRequest.count({
        where: {
          gymId: gym.id,
          ownerUserId: cred.userId,
          createdAt: { gte: new Date(now.getTime() - THIRTY_DAYS_MS) },
        },
      });
      if (recentCount >= MAX_REQUESTS_PER_30_DAYS) {
        throw new HttpException(
          {
            errorCode: 'RECOVERY_FREQUENCY_LIMIT_EXCEEDED',
            message: 'Maximum MFA recovery requests per 30 days exceeded',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const requestId = generateUuidV7();
      const expiresAt = new Date(now.getTime() + REQUEST_EXPIRY_MS);
      const isAnomalous = Boolean(input.isAnomalous);

      await tx.ownerMfaRecoveryRequest.create({
        data: {
          id: requestId,
          gymId: gym.id,
          ownerUserId: cred.userId,
          initiatedByUserId: cred.userId,
          isAnomalous,
          requiresDualApproval: false,
          status: 'PENDING_VERIFICATION',
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: gym.id,
          actorUserId: cred.userId,
          action: 'AUTH_OWNER_MFA_RECOVERY_INITIATED',
          targetType: 'owner_mfa_recovery_request',
          targetId: requestId,
          metadata: { isAnomalous, expiresAt: expiresAt.toISOString() },
        },
      });

      await this.securityNotification.recordOwnerRecoveryAlertsInTx(tx, {
        gymId: gym.id,
        ownerUserId: cred.userId,
        requestId,
        eventType: 'OWNER_RECOVERY_INITIATED',
        metadata: { isAnomalous, expiresAt: expiresAt.toISOString() },
      });

      return {
        ok: true as const,
        ownerUserId: cred.userId,
        requestId,
        isAnomalous,
        expiresAt: expiresAt.toISOString(),
      };
    });

    if (!outcome.ok) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      });
    }

    return {
      requestId: outcome.requestId,
      status: 'PENDING_VERIFICATION',
      isAnomalous: outcome.isAnomalous,
      expiresAt: outcome.expiresAt,
    };
  }

  async approve(
    actorGymId: string,
    actorUserId: string,
    input: {
      targetGymId: string;
      requestId: string;
      kycReference: string;
      freshTotpCode: string;
      isAnomalous?: boolean;
    },
  ): Promise<{
    requestId: string;
    status: 'PENDING_VERIFICATION' | 'APPROVED_WAITING';
    awaitingSecondApprover: boolean;
    requiresDualApproval: boolean;
    isAnomalous: boolean;
    eligibleAt?: string;
    expiresAt: string;
    approvalToken?: string;
  }> {
    // 1. Verify SUPER_ADMIN actor, fresh TOTP with lockout persistence, and SUPER_ADMIN count
    const actorCheck = await runWithTenantContext(this.prisma, actorGymId, async (tx) => {
      const now = new Date();
      const actor = await tx.user.findUnique({
        where: { gymId_id: { gymId: actorGymId, id: actorUserId } },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      });

      if (!actor || actor.deletedAt !== null || !actor.isActive || actor.suspendedAt !== null) {
        throw new ForbiddenException({
          errorCode: 'ACTOR_INACTIVE',
          message: 'Approver account is not active',
        });
      }

      const actorRoles = actor.userRoles.map((ur) => ur.role.code as RoleCode);
      if (!actorRoles.includes('SUPER_ADMIN')) {
        throw new ForbiddenException({
          errorCode: 'SUPER_ADMIN_REQUIRED',
          message: 'Only Platform SUPER_ADMIN may approve owner MFA recovery',
        });
      }

      const verification = await this.mfaVerifier.verifyLockedTotp({
        tx,
        gymId: actorGymId,
        userId: actorUserId,
        code: input.freshTotpCode,
        requireEnrolled: true,
        auditActionOnFail: 'AUTH_OWNER_MFA_APPROVE_TOTP_FAILED',
        now,
      });

      if (!verification.valid) {
        return {
          ok: false as const,
          errorCode: verification.errorCode,
          message: verification.message,
        };
      }

      const activeSuperAdminCount = await tx.userRole.count({
        where: {
          gymId: actorGymId,
          revokedAt: null,
          role: { code: 'SUPER_ADMIN' },
          user: { isActive: true, suspendedAt: null, deletedAt: null },
        },
      });

      return { ok: true as const, activeSuperAdminCount };
    });

    if (!actorCheck.ok) {
      throw new UnauthorizedException({
        errorCode: actorCheck.errorCode,
        message: actorCheck.message,
      });
    }

    // 2. Lock and update OwnerMfaRecoveryRequest in targetGymId
    const approvalResult = await runWithTenantContext(
      this.prisma,
      input.targetGymId,
      async (tx) => {
        const now = new Date();
        const rows = await tx.$queryRaw<LockedRecoveryRow[]>`
          SELECT id, gym_id, owner_user_id, initiated_by_user_id, first_approver_user_id,
                 second_approver_user_id, is_anomalous, requires_dual_approval,
                 approval_token_hash, status, failed_redeem_attempts, eligible_at, expires_at
          FROM owner_mfa_recovery_requests
          WHERE gym_id = ${input.targetGymId}::uuid AND id = ${input.requestId}::uuid
          FOR UPDATE
        `;
        const req = rows[0];
        if (!req) {
          throw new NotFoundException({
            errorCode: 'RECOVERY_REQUEST_NOT_FOUND',
            message: 'Owner MFA recovery request not found',
          });
        }

        if (req.status !== 'PENDING_VERIFICATION') {
          throw new ConflictException({
            errorCode: 'RECOVERY_INVALID_STATE',
            message: 'Recovery request is not pending verification',
          });
        }

        if (req.expires_at <= now) {
          await tx.ownerMfaRecoveryRequest.update({
            where: { id: req.id },
            data: { status: 'EXPIRED' },
          });
          return { expired: true as const };
        }

        if (req.owner_user_id === actorUserId || req.initiated_by_user_id === actorUserId) {
          throw new ForbiddenException({
            errorCode: 'SEPARATION_OF_DUTIES_VIOLATION',
            message: 'Requester and approver must be distinct users',
          });
        }

        const effectiveAnomalous = req.is_anomalous || Boolean(input.isAnomalous);
        const needsDual = effectiveAnomalous && actorCheck.activeSuperAdminCount >= 2;

        if (!req.first_approver_user_id && needsDual) {
          await tx.ownerMfaRecoveryRequest.update({
            where: { id: req.id },
            data: {
              firstApproverUserId: actorUserId,
              isAnomalous: true,
              requiresDualApproval: true,
              kycReference: input.kycReference,
            },
          });

          await tx.auditLog.create({
            data: {
              id: generateUuidV7(),
              gymId: input.targetGymId,
              actorUserId,
              action: 'AUTH_OWNER_MFA_RECOVERY_FIRST_APPROVED',
              targetType: 'owner_mfa_recovery_request',
              targetId: req.id,
              metadata: { kycReference: input.kycReference, requiresDualApproval: true },
            },
          });

          return {
            expired: false as const,
            ownerUserId: req.owner_user_id,
            requestId: req.id,
            status: 'PENDING_VERIFICATION' as const,
            awaitingSecondApprover: true,
            requiresDualApproval: true,
            isAnomalous: true,
            expiresAt: req.expires_at.toISOString(),
          };
        }

        if (req.first_approver_user_id && req.first_approver_user_id === actorUserId) {
          throw new ForbiddenException({
            errorCode: 'DUAL_APPROVAL_DISTINCT_ADMIN_REQUIRED',
            message: 'Second approval must come from a distinct SUPER_ADMIN',
          });
        }

        const approvalToken = randomBytes(32).toString('hex');
        const approvalTokenHash = createHash('sha256').update(approvalToken).digest('hex');
        const waitMs = effectiveAnomalous ? ANOMALOUS_WAIT_MS : NORMAL_WAIT_MS;
        const eligibleAt = new Date(now.getTime() + waitMs);
        const expiresAt = new Date(eligibleAt.getTime() + REQUEST_EXPIRY_MS);

        await tx.ownerMfaRecoveryRequest.update({
          where: { id: req.id },
          data: {
            status: 'APPROVED_WAITING',
            firstApproverUserId: req.first_approver_user_id ?? actorUserId,
            secondApproverUserId: req.first_approver_user_id ? actorUserId : null,
            isAnomalous: effectiveAnomalous,
            requiresDualApproval: Boolean(req.first_approver_user_id),
            kycReference: input.kycReference,
            approvalTokenHash,
            eligibleAt,
            expiresAt,
            approvedAt: now,
          },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: input.targetGymId,
            actorUserId,
            action: req.first_approver_user_id
              ? 'AUTH_OWNER_MFA_RECOVERY_SECOND_APPROVED'
              : 'AUTH_OWNER_MFA_RECOVERY_APPROVED',
            targetType: 'owner_mfa_recovery_request',
            targetId: req.id,
            metadata: {
              isAnomalous: effectiveAnomalous,
              singleSuperAdminContingency:
                effectiveAnomalous && actorCheck.activeSuperAdminCount < 2,
              eligibleAt: eligibleAt.toISOString(),
              expiresAt: expiresAt.toISOString(),
            },
          },
        });

        await this.securityNotification.recordOwnerRecoveryAlertsInTx(tx, {
          gymId: input.targetGymId,
          ownerUserId: req.owner_user_id,
          requestId: req.id,
          eventType: 'OWNER_RECOVERY_APPROVED',
          metadata: {
            isAnomalous: effectiveAnomalous,
            eligibleAt: eligibleAt.toISOString(),
          },
        });

        return {
          expired: false as const,
          ownerUserId: req.owner_user_id,
          requestId: req.id,
          status: 'APPROVED_WAITING' as const,
          awaitingSecondApprover: false,
          requiresDualApproval: Boolean(req.first_approver_user_id),
          isAnomalous: effectiveAnomalous,
          eligibleAt: eligibleAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          approvalToken,
        };
      },
    );

    if (approvalResult.expired) {
      throw new ForbiddenException({
        errorCode: 'RECOVERY_REQUEST_EXPIRED',
        message: 'Recovery request has expired',
      });
    }

    const { ownerUserId: _ownerId, expired: _exp, ...response } = approvalResult;
    return response;
  }

  async redeem(
    input: { gymSlug: string; requestId: string; approvalToken: string },
    clientIp: string,
    userAgent: string,
  ): Promise<IssuedSessionResult & { userId: string; gymId: string; roles: RoleCode[] }> {
    const gym = await this.prisma.gym.findUnique({
      where: { slug: input.gymSlug.trim() },
      select: { id: true },
    });
    if (!gym) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_RECOVERY_TOKEN',
        message: 'Invalid recovery request or token',
      });
    }

    const submittedHash = createHash('sha256').update(input.approvalToken.trim()).digest('hex');

    const outcome = await runWithTenantContext(this.prisma, gym.id, async (tx) => {
      const now = new Date();
      const rows = await tx.$queryRaw<LockedRecoveryRow[]>`
        SELECT id, gym_id, owner_user_id, initiated_by_user_id, first_approver_user_id,
               second_approver_user_id, is_anomalous, requires_dual_approval,
               approval_token_hash, status, failed_redeem_attempts, eligible_at, expires_at
        FROM owner_mfa_recovery_requests
        WHERE gym_id = ${gym.id}::uuid AND id = ${input.requestId}::uuid
        FOR UPDATE
      `;
      const req = rows[0];
      if (!req || req.status !== 'APPROVED_WAITING' || !req.approval_token_hash) {
        throw new UnauthorizedException({
          errorCode: 'INVALID_RECOVERY_TOKEN',
          message: 'Invalid or already consumed recovery request',
        });
      }

      if (req.expires_at <= now) {
        await tx.ownerMfaRecoveryRequest.update({
          where: { id: req.id },
          data: { status: 'EXPIRED', approvalTokenHash: null },
        });
        return { outcome: 'EXPIRED' as const };
      }

      if (!req.eligible_at || req.eligible_at > now) {
        throw new ForbiddenException({
          errorCode: 'RECOVERY_WAITING_PERIOD_ACTIVE',
          message: 'Recovery waiting period has not elapsed yet',
        });
      }

      const expectedBuf = Buffer.from(req.approval_token_hash, 'hex');
      const submittedBuf = Buffer.from(submittedHash, 'hex');
      const tokenMatches =
        expectedBuf.length === submittedBuf.length && timingSafeEqual(expectedBuf, submittedBuf);

      if (!tokenMatches) {
        const nextFailed = req.failed_redeem_attempts + 1;
        await tx.ownerMfaRecoveryRequest.update({
          where: { id: req.id },
          data: {
            failedRedeemAttempts: nextFailed,
            ...(nextFailed >= MAX_REDEEM_FAILURES
              ? { status: 'EXPIRED', approvalTokenHash: null }
              : {}),
          },
        });
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: gym.id,
            actorUserId: req.owner_user_id,
            action: 'AUTH_OWNER_MFA_RECOVERY_REDEEM_FAILED',
            targetType: 'owner_mfa_recovery_request',
            targetId: req.id,
            metadata: { failedRedeemAttempts: nextFailed },
          },
        });
        return { outcome: 'INVALID_TOKEN' as const };
      }

      await tx.ownerMfaRecoveryRequest.update({
        where: { id: req.id },
        data: {
          status: 'COMPLETED',
          consumedAt: now,
          approvalTokenHash: null,
        },
      });

      const updatedOwner = await tx.user.update({
        where: { gymId_id: { gymId: gym.id, id: req.owner_user_id } },
        data: {
          mfaEnabled: false,
          tokenEpoch: { increment: 1 },
        },
        select: {
          id: true,
          tokenEpoch: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      });

      const deadlineAt = new Date(now.getTime() + REENROLLMENT_DEADLINE_MS);
      await tx.userMfaSecret.upsert({
        where: { gymId_userId: { gymId: gym.id, userId: req.owner_user_id } },
        create: {
          id: generateUuidV7(),
          gymId: gym.id,
          userId: req.owner_user_id,
          encryptedSecret: '',
          keyVersion: this.totpCrypto.getActiveKeyVersion(),
          recoveryCodeHashes: [],
          enrolledAt: null,
          enrollmentDeadlineAt: deadlineAt,
          resetCount: 1,
          lastResetAt: now,
          lastResetByUserId: req.second_approver_user_id ?? req.first_approver_user_id,
        },
        update: {
          encryptedSecret: '',
          recoveryCodeHashes: [],
          enrolledAt: null,
          enrollmentDeadlineAt: deadlineAt,
          lastVerifiedStep: null,
          failedAttempts: 0,
          lockedUntil: null,
          resetCount: { increment: 1 },
          lastResetAt: now,
          lastResetByUserId: req.second_approver_user_id ?? req.first_approver_user_id,
        },
      });

      const activeFamilies = await tx.refreshToken.findMany({
        where: { gymId: gym.id, userId: req.owner_user_id, revokedAt: null },
        select: { familyId: true },
        distinct: ['familyId'],
      });

      await tx.refreshToken.updateMany({
        where: { gymId: gym.id, userId: req.owner_user_id, revokedAt: null },
        data: { revokedAt: now, revocationReason: 'OWNER_MFA_RECOVERY_REDEEMED' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: gym.id,
          actorUserId: req.owner_user_id,
          action: 'AUTH_OWNER_MFA_RECOVERY_REDEEMED',
          targetType: 'owner_mfa_recovery_request',
          targetId: req.id,
          metadata: {
            newTokenEpoch: updatedOwner.tokenEpoch,
            enrollmentDeadlineAt: deadlineAt.toISOString(),
          },
        },
      });

      await this.securityNotification.recordOwnerRecoveryAlertsInTx(tx, {
        gymId: gym.id,
        ownerUserId: req.owner_user_id,
        requestId: input.requestId,
        eventType: 'OWNER_RECOVERY_COMPLETED',
      });

      return {
        outcome: 'REDEEMED' as const,
        ownerUserId: updatedOwner.id,
        roles: updatedOwner.userRoles.map((ur) => ur.role.code as RoleCode),
        tokenEpoch: updatedOwner.tokenEpoch,
        familyIds: activeFamilies.map((f) => f.familyId),
      };
    });

    if (outcome.outcome === 'EXPIRED') {
      throw new ForbiddenException({
        errorCode: 'RECOVERY_REQUEST_EXPIRED',
        message: 'Recovery request has expired',
      });
    }

    if (outcome.outcome === 'INVALID_TOKEN') {
      throw new UnauthorizedException({
        errorCode: 'INVALID_RECOVERY_TOKEN',
        message: 'Invalid recovery token',
      });
    }

    await this.accountSecurity.syncRevokedTokenEpoch(
      gym.id,
      outcome.ownerUserId,
      outcome.tokenEpoch,
      outcome.familyIds,
    );

    const session = await this.sessionService.issueSession({
      userId: outcome.ownerUserId,
      gymId: gym.id,
      roles: outcome.roles,
      authLevel: 'MFA_ENROLLMENT_REQUIRED',
      tokenEpoch: outcome.tokenEpoch,
      clientIp,
      userAgent,
    });

    return {
      ...session,
      userId: outcome.ownerUserId,
      gymId: gym.id,
      roles: outcome.roles,
    };
  }

  /**
   * Authenticated cancellation (HIGH-01 remediation):
   * - Requires `FULL` authenticated session.
   * - Owner may cancel only their own request in their own gym.
   * - `SUPER_ADMIN` may cancel a request in `targetGymId` (or their own gym) with fresh TOTP.
   */
  async cancel(
    actorGymId: string,
    actorUserId: string,
    actorRoles: RoleCode[],
    input: {
      requestId: string;
      reason: string;
      targetGymId?: string;
      freshTotpCode?: string;
    },
  ): Promise<{
    requestId: string;
    status: 'CANCELLED';
    alreadyCancelled: boolean;
  }> {
    const isSuperAdmin = actorRoles.includes('SUPER_ADMIN');
    const targetGymId = isSuperAdmin && input.targetGymId ? input.targetGymId : actorGymId;

    if (!isSuperAdmin && input.targetGymId && input.targetGymId !== actorGymId) {
      throw new ForbiddenException({
        errorCode: 'TENANT_MISMATCH',
        message: 'Cross-tenant cancellation denied',
      });
    }

    if (isSuperAdmin) {
      if (!input.freshTotpCode) {
        throw new BadRequestException({
          errorCode: 'FRESH_TOTP_REQUIRED',
          message: 'SUPER_ADMIN cancellation requires a fresh TOTP code',
        });
      }

      const totpCheck = await runWithTenantContext(this.prisma, actorGymId, async (tx) => {
        const actor = await tx.user.findUnique({
          where: { gymId_id: { gymId: actorGymId, id: actorUserId } },
          select: {
            isActive: true,
            suspendedAt: true,
            deletedAt: true,
            userRoles: { where: { revokedAt: null }, select: { role: { select: { code: true } } } },
          },
        });
        if (
          !actor ||
          actor.deletedAt !== null ||
          !actor.isActive ||
          actor.suspendedAt !== null ||
          !actor.userRoles.some((ur) => ur.role.code === 'SUPER_ADMIN')
        ) {
          throw new ForbiddenException({
            errorCode: 'SUPER_ADMIN_REQUIRED',
            message: 'Active SUPER_ADMIN role required',
          });
        }

        const verification = await this.mfaVerifier.verifyLockedTotp({
          tx,
          gymId: actorGymId,
          userId: actorUserId,
          code: input.freshTotpCode!,
          requireEnrolled: true,
          auditActionOnFail: 'AUTH_OWNER_MFA_CANCEL_TOTP_FAILED',
        });
        return verification.valid
          ? { ok: true as const }
          : {
              ok: false as const,
              errorCode: verification.errorCode,
              message: verification.message,
            };
      });

      if (!totpCheck.ok) {
        throw new UnauthorizedException({
          errorCode: totpCheck.errorCode,
          message: totpCheck.message,
        });
      }
    }

    const cancelOutcome = await runWithTenantContext(this.prisma, targetGymId, async (tx) => {
      const now = new Date();
      const rows = await tx.$queryRaw<LockedRecoveryRow[]>`
        SELECT id, gym_id, owner_user_id, status
        FROM owner_mfa_recovery_requests
        WHERE gym_id = ${targetGymId}::uuid AND id = ${input.requestId}::uuid
        FOR UPDATE
      `;
      const req = rows[0];
      if (!req) {
        throw new NotFoundException({
          errorCode: 'RECOVERY_REQUEST_NOT_FOUND',
          message: 'Recovery request not found',
        });
      }

      if (!isSuperAdmin && req.owner_user_id !== actorUserId) {
        throw new ForbiddenException({
          errorCode: 'RECOVERY_OWNERSHIP_REQUIRED',
          message: 'Only the request owner or SUPER_ADMIN may cancel this recovery request',
        });
      }

      if (req.status === 'CANCELLED') {
        return {
          requestId: req.id,
          ownerUserId: req.owner_user_id,
          status: 'CANCELLED' as const,
          alreadyCancelled: true,
        };
      }

      if (!['PENDING_VERIFICATION', 'APPROVED_WAITING'].includes(req.status)) {
        throw new ConflictException({
          errorCode: 'RECOVERY_CANNOT_BE_CANCELLED',
          message: `Cannot cancel recovery request in ${req.status} state`,
        });
      }

      await tx.ownerMfaRecoveryRequest.update({
        where: { id: req.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
          approvalTokenHash: null,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: targetGymId,
          actorUserId,
          action: 'AUTH_OWNER_MFA_RECOVERY_CANCELLED',
          targetType: 'owner_mfa_recovery_request',
          targetId: req.id,
          metadata: {
            reason: input.reason,
            cancelledAt: now.toISOString(),
            cancelledBySuperAdmin: isSuperAdmin,
          },
        },
      });

      await this.securityNotification.recordOwnerRecoveryAlertsInTx(tx, {
        gymId: targetGymId,
        ownerUserId: req.owner_user_id,
        requestId: req.id,
        eventType: 'OWNER_RECOVERY_CANCELLED',
        metadata: { reason: input.reason },
      });

      return {
        requestId: req.id,
        ownerUserId: req.owner_user_id,
        status: 'CANCELLED' as const,
        alreadyCancelled: false,
      };
    });

    return {
      requestId: cancelOutcome.requestId,
      status: cancelOutcome.status,
      alreadyCancelled: cancelOutcome.alreadyCancelled,
    };
  }
}
