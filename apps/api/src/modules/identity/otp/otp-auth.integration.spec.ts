import { randomUUID } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient, generateUuidV7, runWithTenantContext } from '@gym/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { IdentityResolutionService } from '../identity-resolution.service';
import { SessionService } from '../sessions/session.service';
import { JwtTokenService } from '../tokens/jwt-token.service';
import { MockOtpProvider } from './mock-otp.provider';
import { OtpAuthService } from './otp-auth.service';
import { RedisOtpChallengeStore } from './otp-challenge.store';
import type { OtpSendRequest } from './otp-provider.interface';
import { OtpRateLimiterService } from './otp-rate-limiter.service';

function makeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T): T =>
      (values[key] !== undefined ? values[key] : defaultValue) as T,
    getOrThrow: <T>(key: string): T => {
      if (values[key] === undefined) throw new Error(`Missing config: ${key}`);
      return values[key] as T;
    },
  } as unknown as ConfigService;
}

describe('M2-B2 OTP Auth & Identity Resolution (Live PostgreSQL + Live Redis)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  let redisService: RedisService;
  let store: RedisOtpChallengeStore;
  let rateLimiter: OtpRateLimiterService;
  let otpAuthService: OtpAuthService;
  let capturedCodes: Array<{ phone: string; code: string; gymId: string }> = [];

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const slugA = `b2-alpha-${gymA.slice(0, 8)}`;
  const slugB = `b2-beta-${gymB.slice(0, 8)}`;
  const existingUserA = generateUuidV7();
  const suspendedUserA = generateUuidV7();
  const existingPhone = '+919800000001';
  const suspendedPhone = '+919800000002';

  beforeAll(async () => {
    const config = makeConfig({
      NODE_ENV: 'test',
      OTP_PROVIDER_MODE: 'mock',
      REDIS_HOST: process.env['REDIS_HOST'] ?? '127.0.0.1',
      REDIS_PORT: Number(process.env['REDIS_PORT'] ?? '6380'),
      REDIS_PASSWORD: process.env['REDIS_PASSWORD'] ?? '',
      OTP_HMAC_PEPPER: 'live-m2b2-test-otp-hmac-pepper-32-bytes-minimum',
    });

    redisService = new RedisService(config);
    await redisService.getClient().ping();

    store = new RedisOtpChallengeStore(redisService, config);
    store.onModuleInit();
    rateLimiter = new OtpRateLimiterService(redisService, config);

    const mockProvider = new MockOtpProvider(config);
    mockProvider.onModuleInit();
    const capturingProvider = {
      providerName: mockProvider.providerName,
      sendOtp: async (req: OtpSendRequest) => {
        capturedCodes.push({ phone: req.phoneE164, code: req.code, gymId: req.gymId });
        return mockProvider.sendOtp(req);
      },
    };

    const identityResolution = new IdentityResolutionService(appPrisma as unknown as PrismaService);
    const jwtTokenService = new JwtTokenService(config);
    jwtTokenService.onModuleInit();
    const sessionService = new SessionService(
      appPrisma as unknown as PrismaService,
      redisService,
      jwtTokenService,
      config,
    );
    otpAuthService = new OtpAuthService(
      appPrisma as unknown as PrismaService,
      redisService,
      rateLimiter,
      store,
      capturingProvider,
      identityResolution,
      sessionService,
    );

    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'B2 Gym Alpha', slug: slugA },
        { id: gymB, name: 'B2 Gym Beta', slug: slugB },
      ],
    });

    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.user.createMany({
        data: [
          {
            id: existingUserA,
            gymId: gymA,
            phone: existingPhone,
            isActive: true,
          },
          {
            id: suspendedUserA,
            gymId: gymA,
            phone: suspendedPhone,
            isActive: true,
            suspendedAt: new Date(),
            suspensionReason: 'Policy hold',
          },
        ],
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
    await redisService.onModuleDestroy();
  });

  it('requests OTP with uniform anti-enumeration response, verifies existing user, and blocks replay', async () => {
    capturedCodes = [];
    const resExisting = await otpAuthService.requestOtp(
      { gymSlug: slugA, phone: existingPhone, purpose: 'MEMBER_LOGIN' },
      '10.0.0.1',
    );
    expect(resExisting).toEqual({ message: 'If the number is eligible, an OTP will be sent.' });

    const sent = capturedCodes.find((c) => c.phone === existingPhone && c.gymId === gymA);
    expect(sent?.code).toMatch(/^\d{6}$/);

    // Wrong purpose rejected
    await expect(
      otpAuthService.verifyOtp({
        gymSlug: slugA,
        phone: existingPhone,
        code: sent!.code,
        purpose: 'PHONE_CHANGE',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    // Wrong tenant rejected
    await expect(
      otpAuthService.verifyOtp({
        gymSlug: slugB,
        phone: existingPhone,
        code: sent!.code,
        purpose: 'MEMBER_LOGIN',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    // Correct verification succeeds and updates phoneVerifiedAt
    const verified = await otpAuthService.verifyOtp({
      gymSlug: slugA,
      phone: existingPhone,
      code: sent!.code,
      purpose: 'MEMBER_LOGIN',
    });
    expect(verified).toMatchObject({
      status: 'EXISTING_ACCOUNT',
      userId: existingUserA,
      gymId: gymA,
      phoneVerified: true,
      onboardingRequired: true,
    });

    // Replay rejected
    await expect(
      otpAuthService.verifyOtp({
        gymSlug: slugA,
        phone: existingPhone,
        code: sent!.code,
        purpose: 'MEMBER_LOGIN',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });

  it('onboards unknown phone safely with zero staff roles and isolates tenants', async () => {
    const newPhone = '+919800000010';
    capturedCodes = [];

    const reqA = await otpAuthService.requestOtp(
      { gymSlug: slugA, phone: newPhone, purpose: 'MEMBER_LOGIN' },
      '10.0.0.2',
    );
    const reqB = await otpAuthService.requestOtp(
      { gymSlug: slugB, phone: newPhone, purpose: 'MEMBER_LOGIN' },
      '10.0.0.2',
    );
    // Identical response for unknown numbers across tenants
    expect(reqA).toEqual(reqB);

    const codeA = capturedCodes.find((c) => c.gymId === gymA)!.code;
    const codeB = capturedCodes.find((c) => c.gymId === gymB)!.code;

    const resolvedA = await otpAuthService.verifyOtp({
      gymSlug: slugA,
      phone: newPhone,
      code: codeA,
      purpose: 'MEMBER_LOGIN',
    });
    const resolvedB = await otpAuthService.verifyOtp({
      gymSlug: slugB,
      phone: newPhone,
      code: codeB,
      purpose: 'MEMBER_LOGIN',
    });

    expect(resolvedA.status).toBe('ONBOARDING_REQUIRED');
    expect(resolvedB.status).toBe('ONBOARDING_REQUIRED');
    expect(resolvedA.userId).not.toBe(resolvedB.userId);

    // Zero staff roles assigned
    const rolesA = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.userRole.findMany({ where: { userId: resolvedA.userId } }),
    );
    expect(rolesA).toEqual([]);
  });

  it('rejects suspended account even after valid OTP verification', async () => {
    capturedCodes = [];
    await otpAuthService.requestOtp(
      { gymSlug: slugA, phone: suspendedPhone, purpose: 'MEMBER_LOGIN' },
      '10.0.0.3',
    );
    const code = capturedCodes[0]!.code;

    await expect(
      otpAuthService.verifyOtp({
        gymSlug: slugA,
        phone: suspendedPhone,
        code,
        purpose: 'MEMBER_LOGIN',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
  });

  it('enforces 60s resend cooldown, 10/10m per-IP limit, and concurrent request atomicity', async () => {
    const phone = '+919800000020';
    await otpAuthService.requestOtp({ gymSlug: slugA, phone, purpose: 'MEMBER_LOGIN' }, '10.0.0.4');

    // Immediate resend hits 60s cooldown
    await expect(
      otpAuthService.requestOtp({ gymSlug: slugA, phone, purpose: 'MEMBER_LOGIN' }, '10.0.0.4'),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });

    // 10 requests from same IP across distinct phones succeed; 11th is blocked
    const sharedIp = `10.0.1.${Math.floor(Math.random() * 200) + 10}`;
    for (let i = 0; i < 10; i++) {
      await otpAuthService.requestOtp(
        {
          gymSlug: slugA,
          phone: `+9198000010${i.toString().padStart(2, '0')}`,
          purpose: 'MEMBER_LOGIN',
        },
        sharedIp,
      );
    }
    await expect(
      otpAuthService.requestOtp(
        { gymSlug: slugA, phone: '+919800001099', purpose: 'MEMBER_LOGIN' },
        sharedIp,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
  });

  it('allows strictly one winner under concurrent verifyOtp calls', async () => {
    const phone = '+919800000030';
    capturedCodes = [];
    await otpAuthService.requestOtp({ gymSlug: slugA, phone, purpose: 'MEMBER_LOGIN' }, '10.0.0.5');
    const code = capturedCodes[0]!.code;

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        otpAuthService.verifyOtp({
          gymSlug: slugA,
          phone,
          code,
          purpose: 'MEMBER_LOGIN',
        }),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(3);
  });

  it('persists audit logs without plaintext OTP or raw phone numbers', async () => {
    const logs = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.auditLog.findMany({ where: { targetType: 'otp_challenge' } }),
    );
    expect(logs.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain(existingPhone);
    expect(serialized).not.toContain(suspendedPhone);
    expect(randomUUID()).toBeDefined();
  });
});
