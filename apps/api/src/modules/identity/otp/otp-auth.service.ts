import { randomInt } from 'node:crypto';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { AuthLevel, Locale, OtpTemplatePurpose, RoleCode } from '@gym/types';
import { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { IdentityResolutionService } from '../identity-resolution.service';
import { SessionService } from '../sessions/session.service';
import {
  OTP_CHALLENGE_STORE_TOKEN,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SECONDS,
  OtpChallengeStore,
  OtpConsumeOutcome,
} from './otp-challenge.store';
import { OTP_PROVIDER_TOKEN, OtpProvider, OtpProviderError } from './otp-provider.interface';
import { OtpRateLimiterService } from './otp-rate-limiter.service';

const STAFF_MFA_ROLES: ReadonlySet<RoleCode> = new Set([
  'SUPER_ADMIN',
  'GYM_OWNER',
  'GYM_ADMIN',
  'TRAINER',
  'STAFF',
]);

export interface OtpRequestInput {
  gymSlug: string;
  phone: string;
  purpose: OtpTemplatePurpose;
}

export interface OtpVerifyInput {
  gymSlug: string;
  phone: string;
  code: string;
  purpose: OtpTemplatePurpose;
}

export interface OtpRequestAcceptedResponse {
  message: string;
}

export interface OtpVerifySessionResponse {
  status: 'EXISTING_ACCOUNT' | 'ONBOARDING_REQUIRED';
  userId: string;
  gymId: string;
  phoneVerified: boolean;
  onboardingRequired: boolean;
  accessToken: string;
  expiresInSeconds: number;
  authLevel: AuthLevel;
  refreshCookieValue: string;
  refreshMaxAgeMs: number;
}

@Injectable()
export class OtpAuthService {
  private readonly logger = new Logger(OtpAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly rateLimiter: OtpRateLimiterService,
    @Inject(OTP_CHALLENGE_STORE_TOKEN) private readonly challengeStore: OtpChallengeStore,
    @Inject(OTP_PROVIDER_TOKEN) private readonly otpProvider: OtpProvider,
    private readonly identityResolution: IdentityResolutionService,
    private readonly sessionService: SessionService,
  ) {}

  async requestOtp(input: OtpRequestInput, clientIp: string): Promise<OtpRequestAcceptedResponse> {
    const gym = await this.prisma.gym.findUnique({
      where: { slug: input.gymSlug },
      select: { id: true, defaultLocale: true },
    });
    if (!gym) {
      throw new NotFoundException({
        errorCode: 'GYM_NOT_FOUND',
        message: 'Gym not found',
      });
    }

    const phoneHash = this.challengeStore.computePhoneHash(gym.id, input.phone);

    if (input.purpose === 'PHONE_CHANGE') {
      await this.recordAudit(gym.id, 'AUTH_UNAUTHORIZED_PHONE_CHANGE_ATTEMPT', {
        phoneHash,
        stage: 'OTP_REQUEST',
      });
      throw new UnauthorizedException({
        errorCode: 'AUTHENTICATION_REQUIRED',
        message: 'Authenticated session required for PHONE_CHANGE',
      });
    }

    await this.issueChallengeInternal(
      gym.id,
      gym.defaultLocale === 'te' ? 'te' : 'en',
      input.phone,
      phoneHash,
      input.purpose,
      clientIp,
    );

    // Uniform anti-enumeration response
    return {
      message: 'If the number is eligible, an OTP will be sent.',
    };
  }

  async requestAuthenticatedPhoneChange(
    gymId: string,
    userId: string,
    newPhone: string,
    clientIp: string,
  ): Promise<OtpRequestAcceptedResponse> {
    await this.assertNoActiveOwnerRecovery(gymId, userId);

    const gym = await this.prisma.gym.findUnique({
      where: { id: gymId },
      select: { id: true, defaultLocale: true },
    });
    if (!gym) {
      throw new NotFoundException({ errorCode: 'GYM_NOT_FOUND', message: 'Gym not found' });
    }

    const phoneHash = this.challengeStore.computePhoneHash(gymId, newPhone);
    await this.issueChallengeInternal(
      gymId,
      gym.defaultLocale === 'te' ? 'te' : 'en',
      newPhone,
      phoneHash,
      'PHONE_CHANGE',
      clientIp,
      userId,
    );

    return {
      message: 'If the number is eligible, an OTP will be sent.',
    };
  }

  private async issueChallengeInternal(
    gymId: string,
    locale: Locale,
    phone: string,
    phoneHash: string,
    purpose: OtpTemplatePurpose,
    clientIp: string,
    actorUserId?: string,
  ): Promise<void> {
    let rateDecision;
    try {
      rateDecision = await this.rateLimiter.checkAndConsumeRequestLimits(
        gymId,
        phoneHash,
        clientIp,
      );
    } catch (err) {
      this.logger.error(
        { gymId, err: err instanceof Error ? err.message : 'redis_error' },
        'OTP rate limiter unavailable (failing closed)',
      );
      throw new ServiceUnavailableException({
        errorCode: 'OTP_SERVICE_UNAVAILABLE',
        message: 'OTP service temporarily unavailable',
      });
    }

    if (!rateDecision.allowed) {
      await this.recordAudit(
        gymId,
        'AUTH_OTP_RATE_LIMITED',
        { phoneHash, purpose, reason: rateDecision.reason },
        actorUserId,
      );
      throw new HttpException(
        {
          errorCode: 'OTP_RATE_LIMITED',
          message: 'Too many OTP requests. Please try again later.',
          retryAfterSeconds: rateDecision.retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const otpCode = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const challengeId = generateUuidV7();
    const requestId = generateUuidV7();
    const issuedAt = Math.floor(Date.now() / 1000);
    const hmacHash = this.challengeStore.computeCodeHmac(gymId, phone, purpose, otpCode);

    try {
      await this.challengeStore.saveChallenge({
        challengeId,
        gymId,
        phoneHash,
        purpose,
        hmacHash,
        attemptsRemaining: OTP_MAX_ATTEMPTS,
        issuedAtEpochSec: issuedAt,
        expiresAtEpochSec: issuedAt + OTP_TTL_SECONDS,
      });
    } catch (err) {
      this.logger.error(
        { gymId, challengeId, err: err instanceof Error ? err.message : 'redis_error' },
        'Failed to persist OTP challenge in Redis (failing closed)',
      );
      throw new ServiceUnavailableException({
        errorCode: 'OTP_SERVICE_UNAVAILABLE',
        message: 'OTP service temporarily unavailable',
      });
    }

    try {
      await this.otpProvider.sendOtp({
        requestId,
        challengeId,
        gymId,
        phoneE164: phone,
        templatePurpose: purpose,
        templateRef: `OTP_${purpose}_${locale.toUpperCase()}`,
        code: otpCode,
        ttlSeconds: OTP_TTL_SECONDS,
        locale,
      });
    } catch (err) {
      await this.challengeStore.deleteChallenge(gymId, phoneHash, purpose).catch(() => {});
      const category = err instanceof OtpProviderError ? err.category : 'PROVIDER_UNAVAILABLE';
      await this.recordAudit(
        gymId,
        'AUTH_OTP_DELIVERY_FAILED',
        { challengeId, phoneHash, purpose, category },
        actorUserId,
      );
      throw new ServiceUnavailableException({
        errorCode: 'OTP_DELIVERY_UNAVAILABLE',
        message: 'Unable to deliver OTP at this time',
      });
    }

    await this.recordAudit(
      gymId,
      'AUTH_OTP_REQUESTED',
      { challengeId, phoneHash, purpose },
      actorUserId,
    );
  }

  async verifyOtp(
    input: OtpVerifyInput,
    clientIp: string = 'unknown',
    userAgent: string = 'unknown',
  ): Promise<OtpVerifySessionResponse> {
    const gym = await this.prisma.gym.findUnique({
      where: { slug: input.gymSlug },
      select: { id: true },
    });
    if (!gym) {
      throw new NotFoundException({
        errorCode: 'GYM_NOT_FOUND',
        message: 'Gym not found',
      });
    }

    const phoneHash = this.challengeStore.computePhoneHash(gym.id, input.phone);

    if (input.purpose === 'PHONE_CHANGE') {
      await this.recordAudit(gym.id, 'AUTH_UNAUTHORIZED_PHONE_CHANGE_ATTEMPT', {
        phoneHash,
        stage: 'OTP_VERIFY',
      });
      throw new UnauthorizedException({
        errorCode: 'AUTHENTICATION_REQUIRED',
        message: 'Authenticated session required for PHONE_CHANGE',
      });
    }

    const challengeId = await this.consumeAndValidateChallenge(
      gym.id,
      input.phone,
      phoneHash,
      input.purpose,
      input.code,
    );

    const resolved = await this.identityResolution.resolveVerifiedPhoneIdentity(
      gym.id,
      input.phone,
      phoneHash,
      input.purpose,
      challengeId,
    );

    // DEC-M2-03 Mandatory Staff MFA Protection:
    // OTP-only flow must NEVER bypass staff password + TOTP MFA or grant a FULL session.
    const requiresStaffMfa =
      resolved.mfaRequired || resolved.roles.some((r) => STAFF_MFA_ROLES.has(r));

    if (requiresStaffMfa) {
      await this.recordAudit(
        gym.id,
        'AUTH_STAFF_OTP_LOGIN_DENIED',
        { challengeId, phoneHash, roles: resolved.roles },
        resolved.userId,
      );
      throw new ForbiddenException({
        errorCode: 'STAFF_PASSWORD_MFA_REQUIRED',
        message: 'Staff accounts require password and TOTP MFA authentication',
      });
    }

    const session = await this.sessionService.issueSession({
      userId: resolved.userId,
      gymId: gym.id,
      roles: resolved.roles,
      authLevel: 'FULL',
      tokenEpoch: resolved.tokenEpoch,
      clientIp,
      userAgent,
    });

    return {
      status: resolved.status,
      userId: resolved.userId,
      gymId: resolved.gymId,
      phoneVerified: resolved.phoneVerified,
      onboardingRequired: resolved.onboardingRequired,
      accessToken: session.accessToken,
      expiresInSeconds: session.expiresInSeconds,
      authLevel: session.authLevel,
      refreshCookieValue: session.refreshCookieValue,
      refreshMaxAgeMs: session.refreshMaxAgeMs,
    };
  }

  async verifyAuthenticatedPhoneChange(
    gymId: string,
    userId: string,
    newPhone: string,
    code: string,
  ): Promise<{ phoneUpdated: true }> {
    await this.assertNoActiveOwnerRecovery(gymId, userId);

    const phoneHash = this.challengeStore.computePhoneHash(gymId, newPhone);
    const challengeId = await this.consumeAndValidateChallenge(
      gymId,
      newPhone,
      phoneHash,
      'PHONE_CHANGE',
      code,
      userId,
    );

    const result = await this.identityResolution.completeAuthenticatedPhoneChange(
      gymId,
      userId,
      newPhone,
      phoneHash,
      challengeId,
    );

    await this.redisService
      .getClient()
      .set(`user:token_epoch:${gymId}:${userId}`, String(result.newTokenEpoch), 'EX', 900)
      .catch(() => {});

    return { phoneUpdated: true };
  }

  private async assertNoActiveOwnerRecovery(gymId: string, userId: string): Promise<void> {
    const active = await runWithTenantContext(this.prisma, gymId, (tx) =>
      tx.ownerMfaRecoveryRequest.findFirst({
        where: {
          gymId,
          ownerUserId: userId,
          status: { in: ['PENDING_VERIFICATION', 'APPROVED_WAITING'] },
        },
        select: { id: true },
      }),
    );

    if (active) {
      throw new ForbiddenException({
        errorCode: 'ACCOUNT_CONTACT_FROZEN_DURING_RECOVERY',
        message: 'Phone number changes are frozen while an owner MFA recovery request is active',
      });
    }
  }

  private async consumeAndValidateChallenge(
    gymId: string,
    phone: string,
    phoneHash: string,
    purpose: OtpTemplatePurpose,
    code: string,
    actorUserId?: string,
  ): Promise<string> {
    let outcome: OtpConsumeOutcome;
    try {
      outcome = await this.challengeStore.consumeChallenge(gymId, phone, purpose, code);
    } catch (err) {
      this.logger.error(
        { gymId, err: err instanceof Error ? err.message : 'redis_error' },
        'OTP verification failed due to Redis outage (failing closed)',
      );
      throw new ServiceUnavailableException({
        errorCode: 'OTP_SERVICE_UNAVAILABLE',
        message: 'OTP verification temporarily unavailable',
      });
    }

    if (outcome.status === 'EXPIRED_OR_MISSING') {
      await this.recordAudit(
        gymId,
        'AUTH_OTP_EXPIRED_OR_MISSING',
        { phoneHash, purpose },
        actorUserId,
      );
      throw new UnauthorizedException({
        errorCode: 'OTP_EXPIRED_OR_INVALID',
        message: 'Invalid or expired OTP',
      });
    }

    if (outcome.status === 'ATTEMPTS_EXHAUSTED') {
      await this.recordAudit(
        gymId,
        'AUTH_OTP_ATTEMPTS_EXHAUSTED',
        { phoneHash, purpose },
        actorUserId,
      );
      throw new HttpException(
        {
          errorCode: 'OTP_ATTEMPTS_EXHAUSTED',
          message: 'Maximum OTP verification attempts exceeded',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (outcome.status === 'INVALID_CODE') {
      await this.recordAudit(
        gymId,
        'AUTH_OTP_VERIFICATION_FAILED',
        { phoneHash, purpose, attemptsRemaining: outcome.attemptsRemaining },
        actorUserId,
      );
      throw new UnauthorizedException({
        errorCode: 'OTP_INVALID',
        message: 'Invalid OTP',
      });
    }

    return outcome.challengeId;
  }

  private async recordAudit(
    gymId: string,
    action: string,
    metadata: Record<string, unknown>,
    actorUserId?: string,
  ): Promise<void> {
    await runWithTenantContext(this.prisma, gymId, async (tx) => {
      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: actorUserId ?? null,
          action,
          targetType: 'otp_challenge',
          metadata: metadata as object,
        },
      });
    });
  }
}
