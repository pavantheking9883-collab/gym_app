import { HttpException, HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../infra/prisma.service';
import type { RedisService } from '../../../infra/redis.service';
import type { IdentityResolutionService } from '../identity-resolution.service';
import type { SessionService } from '../sessions/session.service';
import { OtpAuthService } from './otp-auth.service';
import type { OtpChallengeStore } from './otp-challenge.store';
import { OtpProviderError, type OtpProvider } from './otp-provider.interface';
import type { OtpRateLimiterService } from './otp-rate-limiter.service';

describe('OtpAuthService (Unit Security Controls)', () => {
  const gymId = '01900000-0000-7000-8000-000000000001';

  function makeHarness(overrides?: {
    sendOtp?: OtpProvider['sendOtp'];
    rateLimit?: OtpRateLimiterService['checkAndConsumeRequestLimits'];
    consume?: OtpChallengeStore['consumeChallenge'];
  }) {
    const auditLogs: Array<{ action: string; metadata: unknown }> = [];
    const prisma = {
      gym: {
        findUnique: vi.fn().mockResolvedValue({ id: gymId, defaultLocale: 'en' }),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn().mockResolvedValue(1),
          auditLog: {
            create: vi.fn(async ({ data }: { data: { action: string; metadata: unknown } }) => {
              auditLogs.push({ action: data.action, metadata: data.metadata });
              return data;
            }),
          },
        }),
      ),
    } as unknown as PrismaService;

    const rateLimiter = {
      checkAndConsumeRequestLimits:
        overrides?.rateLimit ?? vi.fn().mockResolvedValue({ allowed: true }),
    } as unknown as OtpRateLimiterService;

    const challengeStore = {
      computePhoneHash: vi.fn().mockReturnValue('a'.repeat(64)),
      computeCodeHmac: vi.fn().mockReturnValue('b'.repeat(64)),
      saveChallenge: vi.fn().mockResolvedValue(undefined),
      deleteChallenge: vi.fn().mockResolvedValue(undefined),
      consumeChallenge:
        overrides?.consume ??
        vi.fn().mockResolvedValue({ status: 'VERIFIED', challengeId: 'chg-1' }),
    } as unknown as OtpChallengeStore;

    const otpProvider: OtpProvider = {
      providerName: 'mock',
      sendOtp:
        overrides?.sendOtp ??
        vi.fn().mockResolvedValue({
          accepted: true,
          providerName: 'mock',
          acceptedAt: new Date(),
        }),
    };

    const identityResolution = {
      resolveVerifiedPhoneIdentity: vi.fn().mockResolvedValue({
        status: 'EXISTING_ACCOUNT',
        userId: 'usr-1',
        gymId,
        phoneVerified: true,
        onboardingRequired: false,
        roles: ['MEMBER'],
        mfaRequired: false,
        mfaEnabled: false,
        tokenEpoch: 1,
      }),
    } as unknown as IdentityResolutionService;

    const redisService = {
      getClient: vi.fn().mockReturnValue({ set: vi.fn().mockResolvedValue('OK') }),
    } as unknown as RedisService;

    const sessionService = {
      issueSession: vi.fn().mockResolvedValue({
        accessToken: 'jwt-token',
        expiresInSeconds: 900,
        authLevel: 'FULL',
        sessionId: 'fam-1',
        refreshCookieValue: `${gymId}.secret`,
        refreshMaxAgeMs: 86400000,
      }),
    } as unknown as SessionService;

    const service = new OtpAuthService(
      prisma,
      redisService,
      rateLimiter,
      challengeStore,
      otpProvider,
      identityResolution,
      sessionService,
    );

    return { service, challengeStore, otpProvider, auditLogs };
  }

  it('generates 6-digit numeric OTP and returns uniform anti-enumeration response', async () => {
    let capturedCode = '';
    const { service, auditLogs } = makeHarness({
      sendOtp: vi.fn(async (req) => {
        capturedCode = req.code;
        return { accepted: true, providerName: 'mock', acceptedAt: new Date() };
      }),
    });

    const res = await service.requestOtp(
      { gymSlug: 'alpha', phone: '+919876543210', purpose: 'MEMBER_LOGIN' },
      '127.0.0.1',
    );

    expect(res).toEqual({ message: 'If the number is eligible, an OTP will be sent.' });
    expect(capturedCode).toMatch(/^\d{6}$/);
    expect(JSON.stringify(auditLogs)).not.toContain(capturedCode);
    expect(JSON.stringify(auditLogs)).not.toContain('+919876543210');
  });

  it('deletes un-delivered challenge and returns 503 when OtpProvider fails', async () => {
    const { service, challengeStore } = makeHarness({
      sendOtp: vi
        .fn()
        .mockRejectedValue(new OtpProviderError('PROVIDER_UNAVAILABLE', 'mock', 'Vendor down')),
    });

    await expect(
      service.requestOtp(
        { gymSlug: 'alpha', phone: '+919876543210', purpose: 'MEMBER_LOGIN' },
        '127.0.0.1',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.SERVICE_UNAVAILABLE });

    expect(challengeStore.deleteChallenge).toHaveBeenCalledTimes(1);
  });

  it('fails closed (503) when Redis rate limiter or challenge store throws', async () => {
    const { service } = makeHarness({
      rateLimit: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    });

    await expect(
      service.requestOtp(
        { gymSlug: 'alpha', phone: '+919876543210', purpose: 'MEMBER_LOGIN' },
        '127.0.0.1',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.SERVICE_UNAVAILABLE });

    const { service: verifyFailService } = makeHarness({
      consume: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    });

    await expect(
      verifyFailService.verifyOtp({
        gymSlug: 'alpha',
        phone: '+919876543210',
        code: '123456',
        purpose: 'MEMBER_LOGIN',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.SERVICE_UNAVAILABLE });
  });

  it('throws 429 when rate limiter denies request', async () => {
    const { service } = makeHarness({
      rateLimit: vi.fn().mockResolvedValue({
        allowed: false,
        reason: 'RESEND_COOLDOWN',
        retryAfterSeconds: 45,
      }),
    });

    try {
      await service.requestOtp(
        { gymSlug: 'alpha', phone: '+919876543210', purpose: 'MEMBER_LOGIN' },
        '127.0.0.1',
      );
      expect.unreachable('Expected 429');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
  });
});
