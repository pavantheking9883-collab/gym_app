import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { generateUuidV7 } from '@gym/database';
import type { PrismaService } from '../../../infra/prisma.service';
import { TotpCryptoService } from './totp-crypto.service';

export const MAX_MFA_FAILED_ATTEMPTS = 5;
export const MFA_LOCKOUT_MS = 15 * 60 * 1000;

export interface LockedMfaSecretRow {
  id: string;
  encrypted_secret: string;
  key_version: number;
  recovery_code_hashes: string[];
  enrolled_at: Date | null;
  enrollment_deadline_at: Date | null;
  last_verified_step: number | null;
  failed_attempts: number;
  locked_until: Date | null;
}

export type TotpLockVerificationResult =
  | { valid: true; mfa: LockedMfaSecretRow; step: number }
  | { valid: false; errorCode: 'MFA_CODE_REPLAYED' | 'MFA_INVALID_CODE'; message: string };

type TenantTx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

@Injectable()
export class MfaVerifierService {
  constructor(private readonly totpCrypto: TotpCryptoService) {}

  /**
   * Locks `user_mfa_secrets` via SELECT ... FOR UPDATE, checks lockout,
   * verifies RFC 6238 TOTP with replay protection, and atomically updates
   * `failed_attempts` / `locked_until` / `last_verified_step` inside the caller's TX.
   *
   * Returns `{ valid: false, ... }` instead of throwing so the caller's transaction
   * commits the incremented `failed_attempts` / `locked_until` / `audit_logs` before
   * throwing HTTP 401 outside the transaction.
   */
  async verifyLockedTotp(params: {
    tx: TenantTx;
    gymId: string;
    userId: string;
    code: string;
    requireEnrolled: boolean;
    auditActionOnFail: string;
    now?: Date;
  }): Promise<TotpLockVerificationResult> {
    const now = params.now ?? new Date();
    const rows = await params.tx.$queryRaw<LockedMfaSecretRow[]>`
      SELECT id, encrypted_secret, key_version, recovery_code_hashes, enrolled_at,
             enrollment_deadline_at, last_verified_step, failed_attempts, locked_until
      FROM user_mfa_secrets
      WHERE gym_id = ${params.gymId}::uuid AND user_id = ${params.userId}::uuid
      FOR UPDATE
    `;
    const mfa = rows[0];

    if (!mfa || !mfa.encrypted_secret) {
      throw new BadRequestException({
        errorCode: params.requireEnrolled ? 'MFA_NOT_ENROLLED' : 'MFA_ENROLLMENT_NOT_INITIATED',
        message: params.requireEnrolled ? 'MFA is not enrolled' : 'MFA enrollment not initiated',
      });
    }

    if (params.requireEnrolled && !mfa.enrolled_at) {
      throw new BadRequestException({
        errorCode: 'MFA_NOT_ENROLLED',
        message: 'MFA is not enrolled',
      });
    }

    if (!params.requireEnrolled && mfa.enrollment_deadline_at && mfa.enrollment_deadline_at < now) {
      throw new ForbiddenException({
        errorCode: 'MFA_ENROLLMENT_DEADLINE_EXPIRED',
        message: 'MFA re-enrollment deadline has expired',
      });
    }

    if (mfa.locked_until && mfa.locked_until > now) {
      throw new ForbiddenException({
        errorCode: 'MFA_LOCKED',
        message: 'Too many failed MFA attempts. Please try again later.',
      });
    }

    const secretBase32 = this.totpCrypto.decryptSecret(
      mfa.encrypted_secret,
      params.gymId,
      params.userId,
      mfa.key_version,
    );
    const verification = this.totpCrypto.verifyTotp(
      secretBase32,
      params.code,
      mfa.last_verified_step,
      now.getTime(),
    );

    if (!verification.valid) {
      const nextAttempts = mfa.failed_attempts + 1;
      const lockedUntil =
        nextAttempts >= MAX_MFA_FAILED_ATTEMPTS ? new Date(now.getTime() + MFA_LOCKOUT_MS) : null;

      await params.tx.userMfaSecret.update({
        where: { id: mfa.id },
        data: { failedAttempts: nextAttempts, lockedUntil },
      });

      await params.tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.userId,
          action: verification.replay ? 'AUTH_MFA_REPLAY_REJECTED' : params.auditActionOnFail,
          targetType: 'user',
          targetId: params.userId,
          metadata: {
            replay: verification.replay,
            failedAttempts: nextAttempts,
            locked: lockedUntil !== null,
          },
        },
      });

      return verification.replay
        ? {
            valid: false,
            errorCode: 'MFA_CODE_REPLAYED',
            message: 'Verification code has already been used',
          }
        : {
            valid: false,
            errorCode: 'MFA_INVALID_CODE',
            message: 'Invalid verification code',
          };
    }

    await params.tx.userMfaSecret.update({
      where: { id: mfa.id },
      data: {
        lastVerifiedStep: verification.step,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });

    return { valid: true, mfa, step: verification.step };
  }
}
