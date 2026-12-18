import { ExecutionContext, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { PrismaClient, generateUuidV7, runWithTenantContext } from '@gym/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../guards/jwt-auth.guard';
import { IdentityResolutionService } from '../identity-resolution.service';
import { MockOtpProvider } from '../otp/mock-otp.provider';
import { OtpAuthService } from '../otp/otp-auth.service';
import { RedisOtpChallengeStore } from '../otp/otp-challenge.store';
import type { OtpSendRequest } from '../otp/otp-provider.interface';
import { OtpRateLimiterService } from '../otp/otp-rate-limiter.service';
import { JwtTokenService } from '../tokens/jwt-token.service';
import { SessionController } from './session.controller';
import { SessionService } from './session.service';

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

function makeHttpContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => () => {},
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

describe('M2-B3 Sessions, EdDSA Guard, Staff MFA Gate & PHONE_CHANGE (Live PG + Redis)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  let redisService: RedisService;
  let jwtTokenService: JwtTokenService;
  let jwtAuthGuard: JwtAuthGuard;
  let sessionService: SessionService;
  let sessionController: SessionController;
  let otpAuthService: OtpAuthService;
  let capturedCodes: Array<{ phone: string; code: string; gymId: string }> = [];

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const slugA = `b3-alpha-${gymA.slice(0, 8)}`;
  const slugB = `b3-beta-${gymB.slice(0, 8)}`;
  const trainerRoleId = generateUuidV7();
  const ownerRoleId = generateUuidV7();
  const adminRoleId = generateUuidV7();
  const memberUserA = generateUuidV7();
  const memberUserB = generateUuidV7();
  const trainerUserA = generateUuidV7();
  const ownerUserA = generateUuidV7();
  const adminUserA = generateUuidV7();
  const memberPhone = '+919700000001';
  const newMemberPhone = '+919700000002';
  const trainerPhone = '+919700000003';
  const ownerPhone = '+919700000004';
  const adminPhone = '+919700000005';
  const memberBPhone = '+919700000006';

  beforeAll(async () => {
    const config = makeConfig({
      NODE_ENV: 'test',
      OTP_PROVIDER_MODE: 'mock',
      JWT_ACTIVE_KID: 'test-kid-1',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000,https://app.gym.local',
      REDIS_HOST: process.env['REDIS_HOST'] ?? '127.0.0.1',
      REDIS_PORT: Number(process.env['REDIS_PORT'] ?? '6380'),
      REDIS_PASSWORD: process.env['REDIS_PASSWORD'] ?? '',
      OTP_HMAC_PEPPER: 'live-m2b3-test-otp-hmac-pepper-32-bytes-minimum',
    });

    redisService = new RedisService(config);
    await redisService.getClient().ping();

    jwtTokenService = new JwtTokenService(config);
    jwtTokenService.onModuleInit();

    const store = new RedisOtpChallengeStore(redisService, config);
    store.onModuleInit();
    const rateLimiter = new OtpRateLimiterService(redisService, config);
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
    sessionService = new SessionService(
      appPrisma as unknown as PrismaService,
      redisService,
      jwtTokenService,
      config,
    );
    sessionController = new SessionController(sessionService, config);
    jwtAuthGuard = new JwtAuthGuard(
      jwtTokenService,
      redisService,
      appPrisma as unknown as PrismaService,
      new Reflector(),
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
        { id: gymA, name: 'B3 Gym Alpha', slug: slugA },
        { id: gymB, name: 'B3 Gym Beta', slug: slugB },
      ],
    });
    await migratorPrisma.role.upsert({
      where: { code: 'TRAINER' },
      update: {},
      create: { id: trainerRoleId, code: 'TRAINER', name: 'Trainer' },
    });
    await migratorPrisma.role.upsert({
      where: { code: 'GYM_OWNER' },
      update: {},
      create: { id: ownerRoleId, code: 'GYM_OWNER', name: 'Gym Owner' },
    });
    await migratorPrisma.role.upsert({
      where: { code: 'GYM_ADMIN' },
      update: {},
      create: { id: adminRoleId, code: 'GYM_ADMIN', name: 'Gym Admin' },
    });
    const trainerRole = await migratorPrisma.role.findUniqueOrThrow({ where: { code: 'TRAINER' } });
    const ownerRole = await migratorPrisma.role.findUniqueOrThrow({ where: { code: 'GYM_OWNER' } });
    const adminRole = await migratorPrisma.role.findUniqueOrThrow({ where: { code: 'GYM_ADMIN' } });

    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.user.createMany({
        data: [
          { id: memberUserA, gymId: gymA, phone: memberPhone, isActive: true },
          { id: trainerUserA, gymId: gymA, phone: trainerPhone, isActive: true, mfaRequired: true },
          { id: ownerUserA, gymId: gymA, phone: ownerPhone, isActive: true, mfaRequired: true },
          { id: adminUserA, gymId: gymA, phone: adminPhone, isActive: true, mfaRequired: true },
        ],
      });
      await tx.userRole.createMany({
        data: [
          { id: generateUuidV7(), gymId: gymA, userId: trainerUserA, roleId: trainerRole.id },
          { id: generateUuidV7(), gymId: gymA, userId: ownerUserA, roleId: ownerRole.id },
          { id: generateUuidV7(), gymId: gymA, userId: adminUserA, roleId: adminRole.id },
        ],
      });
    });

    await runWithTenantContext(appPrisma, gymB, async (tx) => {
      await tx.user.create({
        data: { id: memberUserB, gymId: gymB, phone: memberBPhone, isActive: true },
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
    await redisService.onModuleDestroy();
  });

  it('denies OTP-only login for staff/trainer (DEC-M2-03) and issues FULL session for member', async () => {
    capturedCodes = [];
    await otpAuthService.requestOtp(
      { gymSlug: slugA, phone: trainerPhone, purpose: 'MEMBER_LOGIN' },
      '10.1.0.1',
    );
    const trainerOtp = capturedCodes.find((c) => c.phone === trainerPhone)!.code;

    await expect(
      otpAuthService.verifyOtp({
        gymSlug: slugA,
        phone: trainerPhone,
        code: trainerOtp,
        purpose: 'MEMBER_LOGIN',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // Member OTP issues FULL EdDSA access token + refresh cookie
    capturedCodes = [];
    await otpAuthService.requestOtp(
      { gymSlug: slugA, phone: memberPhone, purpose: 'MEMBER_LOGIN' },
      '10.1.0.2',
    );
    const memberOtp = capturedCodes.find((c) => c.phone === memberPhone)!.code;
    const session = await otpAuthService.verifyOtp(
      { gymSlug: slugA, phone: memberPhone, code: memberOtp, purpose: 'MEMBER_LOGIN' },
      '10.1.0.2',
      'Vitest-Agent',
    );

    expect(session.authLevel).toBe('FULL');
    expect(session.accessToken.split('.')).toHaveLength(3);
    expect(session.refreshCookieValue.startsWith(`${gymA}.`)).toBe(true);

    // JwtAuthGuard rejects cross-tenant X-Gym-Id mismatch
    await expect(
      jwtAuthGuard.canActivate(
        makeHttpContext({
          headers: {
            authorization: `Bearer ${session.accessToken}`,
            'x-gym-id': gymB,
          },
        }),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // JwtAuthGuard rejects restricted MFA_PENDING token on FULL routes
    const restricted = jwtTokenService.issueAccessToken({
      userId: trainerUserA,
      gymId: gymA,
      sid: generateUuidV7(),
      roles: ['TRAINER'],
      authLevel: 'MFA_PENDING',
      ver: 1,
    });
    await expect(
      jwtAuthGuard.canActivate(
        makeHttpContext({
          headers: { authorization: `Bearer ${restricted.accessToken}` },
        }),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
  });

  it('enforces CSRF header, refresh rotation, and family revocation on token reuse', async () => {
    const issued = await sessionService.issueSession({
      userId: memberUserA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 1,
      clientIp: '10.1.0.3',
      userAgent: 'Agent-A',
    });

    // Missing X-Requested-With -> 403 CSRF
    await expect(
      sessionController.refresh(
        { headers: { cookie: `gym_refresh_token=${issued.refreshCookieValue}` } } as never,
        { cookie: () => {} } as never,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // Valid rotation A -> B
    const rotated = await sessionService.rotateRefreshToken(
      issued.refreshCookieValue,
      '10.1.0.3',
      'Agent-A',
    );
    expect(rotated.refreshCookieValue).not.toBe(issued.refreshCookieValue);

    // Replay A from different IP/UA -> revokes entire familyId (including B)
    await expect(
      sessionService.rotateRefreshToken(issued.refreshCookieValue, '10.9.9.9', 'Attacker-UA'),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    await expect(
      sessionService.rotateRefreshToken(rotated.refreshCookieValue, '10.1.0.3', 'Agent-A'),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });

  it('rejects unauthenticated PHONE_CHANGE and enforces authenticated ownership + epoch revocation', async () => {
    // Unauthenticated PHONE_CHANGE rejected
    await expect(
      otpAuthService.requestOtp(
        { gymSlug: slugA, phone: newMemberPhone, purpose: 'PHONE_CHANGE' },
        '10.1.0.4',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    const issued = await sessionService.issueSession({
      userId: memberUserA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 1,
      clientIp: '10.1.0.4',
      userAgent: 'Agent-A',
    });

    // Authenticated phone change
    capturedCodes = [];
    await otpAuthService.requestAuthenticatedPhoneChange(
      gymA,
      memberUserA,
      newMemberPhone,
      '10.1.0.4',
    );
    const code = capturedCodes.find((c) => c.phone === newMemberPhone)!.code;
    const changed = await otpAuthService.verifyAuthenticatedPhoneChange(
      gymA,
      memberUserA,
      newMemberPhone,
      code,
    );
    expect(changed.phoneUpdated).toBe(true);

    // Old access token (ver=1) is now rejected by JwtAuthGuard (tokenEpoch incremented to 2)
    await expect(
      jwtAuthGuard.canActivate(
        makeHttpContext({
          headers: { authorization: `Bearer ${issued.accessToken}` },
        }),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });

  it('enforces logoutAll and PostgreSQL fallback when Redis epoch key is absent', async () => {
    const issued = await sessionService.issueSession({
      userId: memberUserA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 2,
      clientIp: '10.1.0.5',
      userAgent: 'Agent-A',
    });

    await sessionService.logoutAll(gymA, memberUserA);

    // Delete Redis cache key to force PostgreSQL fallback check
    await redisService.getClient().del(`user:token_epoch:${gymA}:${memberUserA}`);

    await expect(
      jwtAuthGuard.canActivate(
        makeHttpContext({
          headers: { authorization: `Bearer ${issued.accessToken}` },
        }),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });

  it('denies OTP-only login for GYM_OWNER and GYM_ADMIN (DEC-M2-03)', async () => {
    for (const phone of [ownerPhone, adminPhone]) {
      capturedCodes = [];
      await otpAuthService.requestOtp(
        { gymSlug: slugA, phone, purpose: 'MEMBER_LOGIN' },
        '10.1.0.6',
      );
      const otp = capturedCodes.find((c) => c.phone === phone)!.code;
      await expect(
        otpAuthService.verifyOtp({
          gymSlug: slugA,
          phone,
          code: otp,
          purpose: 'MEMBER_LOGIN',
        }),
      ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
    }
  });

  it('lists active sessions, revokes individual session via DELETE & logout, and immediately invalidates its access JWT', async () => {
    const s1 = await sessionService.issueSession({
      userId: memberUserA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 3,
      clientIp: '10.1.0.7',
      userAgent: 'Device-1',
    });
    const s2 = await sessionService.issueSession({
      userId: memberUserA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 3,
      clientIp: '10.1.0.8',
      userAgent: 'Device-2',
    });

    const list = await sessionController.listSessions({
      user: { userId: memberUserA, gymId: gymA, roles: ['MEMBER'], sid: s1.sessionId },
    } as never);
    expect(list.some((s) => s.id === s1.sessionId && s.isCurrent)).toBe(true);
    expect(list.some((s) => s.id === s2.sessionId && !s.isCurrent)).toBe(true);

    // Cross-user and cross-tenant revocation denied (404)
    await expect(
      sessionController.revokeSession(
        { user: { userId: trainerUserA, gymId: gymA, roles: ['TRAINER'] } } as never,
        s2.sessionId,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
    await expect(
      sessionController.revokeSession(
        { user: { userId: memberUserB, gymId: gymB, roles: ['MEMBER'] } } as never,
        s2.sessionId,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });

    // Revoke s2 while user:token_epoch is still cached in Redis
    await sessionController.revokeSession(
      { user: { userId: memberUserA, gymId: gymA, roles: ['MEMBER'], sid: s1.sessionId } } as never,
      s2.sessionId,
    );

    // s2 access JWT must be rejected immediately (session:revoked marker)
    await expect(
      jwtAuthGuard.canActivate(
        makeHttpContext({ headers: { authorization: `Bearer ${s2.accessToken}` } }),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    // s1 access JWT remains valid
    await expect(
      jwtAuthGuard.canActivate(
        makeHttpContext({ headers: { authorization: `Bearer ${s1.accessToken}` } }),
      ),
    ).resolves.toBe(true);

    // Verify soft-revocation only (row still exists in DB)
    const rowInDb = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.refreshToken.findFirst({ where: { familyId: s2.sessionId } }),
    );
    expect(rowInDb?.revokedAt).not.toBeNull();

    // POST /auth/logout clears cookie and immediately invalidates s1 access JWT
    const clearedCookies: Array<{ name: string; opts: unknown }> = [];
    await sessionController.logout(
      {
        headers: { 'x-requested-with': 'gym-client', origin: 'http://localhost:3000' },
        user: { userId: memberUserA, gymId: gymA, roles: ['MEMBER'], sid: s1.sessionId },
      } as never,
      {
        clearCookie: (name: string, opts: unknown) => clearedCookies.push({ name, opts }),
      } as never,
    );
    expect(clearedCookies).toHaveLength(1);
    expect(clearedCookies[0]?.name).toBe('gym_refresh_token');

    await expect(
      jwtAuthGuard.canActivate(
        makeHttpContext({ headers: { authorization: `Bearer ${s1.accessToken}` } }),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });

  it('enforces CSRF Origin validation and concurrent single-use refresh protection', async () => {
    const s = await sessionService.issueSession({
      userId: memberUserA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 3,
      clientIp: '10.1.0.9',
      userAgent: 'Agent-Concurrent',
    });

    // Untrusted Origin rejected (403)
    await expect(
      sessionController.refresh(
        {
          headers: {
            'x-requested-with': 'gym-client',
            origin: 'https://evil.attacker.test',
            cookie: `gym_refresh_token=${s.refreshCookieValue}`,
          },
        } as never,
        { cookie: () => {} } as never,
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // Concurrent refresh calls: strictly 1 succeeds; no duplicate descendants
    const results = await Promise.allSettled([
      sessionService.rotateRefreshToken(s.refreshCookieValue, '10.1.0.9', 'Agent-Concurrent'),
      sessionService.rotateRefreshToken(s.refreshCookieValue, '10.1.0.9', 'Agent-Concurrent'),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it('falls back to PostgreSQL when Redis is completely unreachable in JwtAuthGuard', async () => {
    const sActive = await sessionService.issueSession({
      userId: memberUserA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 3,
      clientIp: '10.1.0.10',
      userAgent: 'Agent-Outage',
    });

    const failingRedis = {
      getClient: () => ({
        get: async () => {
          throw new Error('ECONNREFUSED');
        },
        set: async () => {
          throw new Error('ECONNREFUSED');
        },
      }),
    } as unknown as RedisService;

    const outageGuard = new JwtAuthGuard(
      jwtTokenService,
      failingRedis,
      appPrisma as unknown as PrismaService,
      new Reflector(),
    );

    // Active session succeeds via PostgreSQL fallback
    await expect(
      outageGuard.canActivate(
        makeHttpContext({ headers: { authorization: `Bearer ${sActive.accessToken}` } }),
      ),
    ).resolves.toBe(true);

    // Revoke session in DB, then verify outageGuard rejects it via PostgreSQL fallback
    await sessionService.revokeSession(gymA, memberUserA, sActive.sessionId);
    await expect(
      outageGuard.canActivate(
        makeHttpContext({ headers: { authorization: `Bearer ${sActive.accessToken}` } }),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
  });
});
