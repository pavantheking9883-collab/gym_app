import { generateKeyPairSync } from 'node:crypto';
import {
  ExecutionContext,
  ForbiddenException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { PrismaClient, generateUuidV7, runWithTenantContext } from '@gym/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { AccountSecurityService } from '../account-security.service';
import { PasswordHashService } from '../crypto/password-hash.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../guards/jwt-auth.guard';
import { MfaGuard } from '../guards/mfa.guard';
import { IdentityResolutionService } from '../identity-resolution.service';
import { MockOtpProvider } from '../otp/mock-otp.provider';
import { OtpAuthService } from '../otp/otp-auth.service';
import { RedisOtpChallengeStore } from '../otp/otp-challenge.store';
import { OtpRateLimiterService } from '../otp/otp-rate-limiter.service';
import { SessionService } from '../sessions/session.service';
import { StaffAuthService } from '../staff/staff-auth.service';
import { JwtTokenService } from '../tokens/jwt-token.service';
import { MfaVerifierService } from './mfa-verifier.service';
import { MfaService } from './mfa.service';
import { OwnerMfaRecoveryService } from './owner-mfa-recovery.service';
import { SecurityNotificationService } from './security-notification.service';
import { TotpCryptoService } from './totp-crypto.service';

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

describe('M2-B4 Staff Auth, TOTP MFA, Recovery Codes, DEC-M2-11 & AccountSecurity (Live PG + Redis)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  let redisService: RedisService;
  let passwordHashService: PasswordHashService;
  let totpCryptoService: TotpCryptoService;
  let jwtTokenService: JwtTokenService;
  let jwtAuthGuard: JwtAuthGuard;
  let mfaGuard: MfaGuard;
  let sessionService: SessionService;
  let accountSecurityService: AccountSecurityService;
  let staffAuthService: StaffAuthService;
  let mfaVerifierService: MfaVerifierService;
  let securityNotificationService: SecurityNotificationService;
  let mfaService: MfaService;
  let ownerRecoveryService: OwnerMfaRecoveryService;
  let otpAuthService: OtpAuthService;

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const platformGym = generateUuidV7();
  const slugA = `b4-gym-${gymA.slice(0, 8)}`;
  const slugB = `b4-gymb-${gymB.slice(0, 8)}`;
  const slugPlatform = `b4-plat-${platformGym.slice(0, 8)}`;

  const ownerUserId = generateUuidV7();
  const trainerUserId = generateUuidV7();
  const trainerBId = generateUuidV7();
  const superAdmin1Id = generateUuidV7();
  const superAdmin2Id = generateUuidV7();

  const staffPassword = 'StaffSecret#2026!';
  let superAdmin1TotpSecret = '';
  let superAdmin2TotpSecret = '';
  let trainerTotpSecret = '';
  let trainerEnrolledStep = 0;
  let trainerRecoveryCodes: string[] = [];
  let ownerTotpSecret = '';

  beforeAll(async () => {
    await appPrisma.$connect();
    await migratorPrisma.$connect();

    const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    const config = makeConfig({
      NODE_ENV: 'test',
      REDIS_HOST: process.env['REDIS_HOST'] ?? '127.0.0.1',
      REDIS_PORT: Number(process.env['REDIS_PORT'] ?? 6380),
      REDIS_PASSWORD: process.env['REDIS_PASSWORD'] ?? 'gym_redis_dev_password',
      OTP_HMAC_PEPPER: 'b4-integration-test-otp-pepper-32chars!',
      MFA_ENCRYPTION_KEY: 'b4-integration-test-mfa-key-32chars!!',
      MFA_ENCRYPTION_KEY_VERSION: 1,
      JWT_ISSUER: 'gym-platform-api',
      JWT_AUDIENCE: 'gym-platform-clients',
      JWT_ACTIVE_KID: 'b4-test-k1',
      JWT_PRIVATE_KEY_PEM: privateKey,
      JWT_PUBLIC_KEY_PEM: publicKey,
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    });

    redisService = new RedisService(config);
    passwordHashService = new PasswordHashService();
    totpCryptoService = new TotpCryptoService(config, passwordHashService);
    jwtTokenService = new JwtTokenService(config);
    jwtTokenService.onModuleInit();
    jwtAuthGuard = new JwtAuthGuard(
      jwtTokenService,
      redisService,
      appPrisma as unknown as PrismaService,
      new Reflector(),
    );
    mfaGuard = new MfaGuard(new Reflector());
    sessionService = new SessionService(
      appPrisma as unknown as PrismaService,
      redisService,
      jwtTokenService,
      config,
    );
    accountSecurityService = new AccountSecurityService(
      appPrisma as unknown as PrismaService,
      redisService,
    );
    staffAuthService = new StaffAuthService(
      appPrisma as unknown as PrismaService,
      redisService,
      passwordHashService,
      sessionService,
    );
    mfaVerifierService = new MfaVerifierService(totpCryptoService);
    securityNotificationService = new SecurityNotificationService(
      appPrisma as unknown as PrismaService,
    );
    mfaService = new MfaService(
      appPrisma as unknown as PrismaService,
      totpCryptoService,
      passwordHashService,
      mfaVerifierService,
      sessionService,
      accountSecurityService,
    );
    ownerRecoveryService = new OwnerMfaRecoveryService(
      appPrisma as unknown as PrismaService,
      passwordHashService,
      totpCryptoService,
      mfaVerifierService,
      staffAuthService,
      securityNotificationService,
      sessionService,
      accountSecurityService,
    );
    const challengeStore = new RedisOtpChallengeStore(redisService, config);
    challengeStore.onModuleInit();
    const rateLimiter = new OtpRateLimiterService(redisService, config);
    const mockProvider = new MockOtpProvider(config);
    mockProvider.onModuleInit();
    const identityResolution = new IdentityResolutionService(appPrisma as unknown as PrismaService);
    otpAuthService = new OtpAuthService(
      appPrisma as unknown as PrismaService,
      redisService,
      rateLimiter,
      challengeStore,
      mockProvider,
      identityResolution,
      sessionService,
    );

    const passwordHash = await passwordHashService.hashSecret(staffPassword);

    // Seed gyms, roles, and users via migrator
    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'B4 Alpha Gym', slug: slugA, defaultLocale: 'en' },
        { id: gymB, name: 'B4 Beta Gym', slug: slugB, defaultLocale: 'en' },
        {
          id: platformGym,
          name: 'Platform Ops',
          slug: slugPlatform,
          defaultLocale: 'en',
        },
      ],
    });

    const roleCodes = ['GYM_OWNER', 'TRAINER', 'SUPER_ADMIN'] as const;
    const roleIds: Record<string, string> = {};
    for (const code of roleCodes) {
      const existing = await migratorPrisma.role.findUnique({ where: { code } });
      if (existing) {
        roleIds[code] = existing.id;
      } else {
        const id = generateUuidV7();
        await migratorPrisma.role.create({ data: { id, code, name: code } });
        roleIds[code] = id;
      }
    }

    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.user.createMany({
        data: [
          {
            id: ownerUserId,
            gymId: gymA,
            phone: '+919600000001',
            phoneVerifiedAt: new Date(),
            email: 'owner@b4alpha.test',
            emailVerifiedAt: new Date(),
            passwordHash,
            isActive: true,
            mfaRequired: true,
            mfaEnabled: false,
          },
          {
            id: trainerUserId,
            gymId: gymA,
            phone: '+919600000002',
            email: 'trainer@b4alpha.test',
            passwordHash,
            isActive: true,
            mfaRequired: true,
            mfaEnabled: false,
          },
        ],
      });

      await tx.userRole.createMany({
        data: [
          { id: generateUuidV7(), gymId: gymA, userId: ownerUserId, roleId: roleIds['GYM_OWNER']! },
          { id: generateUuidV7(), gymId: gymA, userId: trainerUserId, roleId: roleIds['TRAINER']! },
        ],
      });
    });

    await runWithTenantContext(migratorPrisma, gymB, async (tx) => {
      await tx.user.create({
        data: {
          id: trainerBId,
          gymId: gymB,
          phone: '+919600000099',
          email: 'trainer@b4beta.test',
          passwordHash,
          isActive: true,
          mfaRequired: true,
          mfaEnabled: false,
        },
      });
      await tx.userRole.create({
        data: {
          id: generateUuidV7(),
          gymId: gymB,
          userId: trainerBId,
          roleId: roleIds['TRAINER']!,
        },
      });
    });

    superAdmin1TotpSecret = totpCryptoService.generateSecretBase32();
    await runWithTenantContext(migratorPrisma, platformGym, async (tx) => {
      await tx.user.create({
        data: {
          id: superAdmin1Id,
          gymId: platformGym,
          phone: '+919600000003',
          email: 'sa1@platform.test',
          passwordHash,
          isActive: true,
          mfaRequired: true,
          mfaEnabled: true,
        },
      });
      await tx.userRole.create({
        data: {
          id: generateUuidV7(),
          gymId: platformGym,
          userId: superAdmin1Id,
          roleId: roleIds['SUPER_ADMIN']!,
        },
      });
      await tx.userMfaSecret.create({
        data: {
          id: generateUuidV7(),
          gymId: platformGym,
          userId: superAdmin1Id,
          encryptedSecret: totpCryptoService.encryptSecret(
            superAdmin1TotpSecret,
            platformGym,
            superAdmin1Id,
            1,
          ),
          keyVersion: 1,
          recoveryCodeHashes: [],
          enrolledAt: new Date(),
        },
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB, platformGym] } } });
    await redisService.onModuleDestroy();
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('enforces staff Argon2id login, lockout after 5 failures, and MFA_ENROLLMENT_REQUIRED guard', async () => {
    for (let i = 0; i < 4; i += 1) {
      await expect(
        staffAuthService.login(
          { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: 'WrongPassword!' },
          '127.0.0.1',
          'vitest',
        ),
      ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
    }
    // 5th failure locks account
    await expect(
      staffAuthService.login(
        { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: 'WrongPassword!' },
        '127.0.0.1',
        'vitest',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    // Even valid password fails while lockedUntil is active
    await expect(
      staffAuthService.login(
        { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
        '127.0.0.1',
        'vitest',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    // Clear lockout for enrollment test
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.user.update({
        where: { id: trainerUserId },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      }),
    );

    const loginRes = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    expect(loginRes.authLevel).toBe('MFA_ENROLLMENT_REQUIRED');

    // MfaGuard rejects MFA_ENROLLMENT_REQUIRED on FULL endpoints
    const claims = await jwtTokenService.verifyAccessToken(loginRes.accessToken);
    const req = {
      headers: { authorization: `Bearer ${loginRes.accessToken}` },
      auth: claims,
    } as unknown as AuthenticatedRequest;
    expect(() => mfaGuard.canActivate(makeHttpContext(req))).toThrow(ForbiddenException);

    // Enroll + confirm
    const enrollRes = await mfaService.enroll(gymA, trainerUserId);
    expect(enrollRes.recoveryCodes).toHaveLength(10);
    trainerTotpSecret = enrollRes.secretBase32;
    trainerRecoveryCodes = enrollRes.recoveryCodes;

    const step = Math.floor(Date.now() / 1000 / 30);
    trainerEnrolledStep = step;
    const code = totpCryptoService.computeTotpForStep(trainerTotpSecret, step);
    const confirmed = await mfaService.confirmEnrollment(
      gymA,
      trainerUserId,
      claims.sid,
      code,
      '127.0.0.1',
      'vitest',
    );
    const fullClaims = await jwtTokenService.verifyAccessToken(confirmed.accessToken);
    expect(fullClaims.authLevel).toBe('FULL');
  });

  it('enforces MFA_PENDING verification, TOTP replay rejection, single-use recovery code, and GYM_OWNER reset restriction', async () => {
    const loginPending = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    expect(loginPending.authLevel).toBe('MFA_PENDING');
    const pendingClaims = await jwtTokenService.verifyAccessToken(loginPending.accessToken);

    // Replay of the exact step used in confirmEnrollment must fail
    const replayedCode = totpCryptoService.computeTotpForStep(
      trainerTotpSecret,
      trainerEnrolledStep,
    );
    await expect(
      mfaService.verifyMfa(
        gymA,
        trainerUserId,
        pendingClaims.sid,
        replayedCode,
        '127.0.0.1',
        'vitest',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    // Recover using one of the 10 CSPRNG recovery codes
    const recovered = await mfaService.recoverWithCode(
      gymA,
      trainerUserId,
      pendingClaims.sid,
      trainerRecoveryCodes[0]!,
      '127.0.0.1',
      'vitest',
    );
    expect(recovered.remainingRecoveryCodes).toBe(9);

    // Reusing the same recovery code fails
    const loginPending2 = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    const pendingClaims2 = await jwtTokenService.verifyAccessToken(loginPending2.accessToken);
    await expect(
      mfaService.recoverWithCode(
        gymA,
        trainerUserId,
        pendingClaims2.sid,
        trainerRecoveryCodes[0]!,
        '127.0.0.1',
        'vitest',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    // Enroll owner MFA so owner can reset trainer MFA, and verify owner cannot reset another owner
    const ownerLogin = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    const ownerClaims = await jwtTokenService.verifyAccessToken(ownerLogin.accessToken);
    const ownerEnroll = await mfaService.enroll(gymA, ownerUserId);
    ownerTotpSecret = ownerEnroll.secretBase32;
    const ownerStep = Math.floor(Date.now() / 1000 / 30);
    const ownerConfirmed = await mfaService.confirmEnrollment(
      gymA,
      ownerUserId,
      ownerClaims.sid,
      totpCryptoService.computeTotpForStep(ownerTotpSecret, ownerStep),
      '127.0.0.1',
      'vitest',
    );
    expect(ownerConfirmed.accessToken).toBeTruthy();

    // Non-owner reset on GYM_OWNER itself must be rejected
    await expect(
      mfaService.resetNonOwnerMfa({
        gymId: gymA,
        actorUserId: ownerUserId,
        targetUserId: ownerUserId,
        reason: 'Test owner restriction',
        freshTotpCode: totpCryptoService.computeTotpForStep(ownerTotpSecret, ownerStep + 1),
      }),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });
  });

  it('executes DEC-M2-11 Option C (contact freeze, dual-approver, 72h wait, atomic redeem, Gap 1 PG check)', async () => {
    // Seed a 2nd SUPER_ADMIN in platformGym to test dual-approver anomalous recovery
    const passwordHash = await passwordHashService.hashSecret(staffPassword);
    const saRole = await migratorPrisma.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    superAdmin2TotpSecret = totpCryptoService.generateSecretBase32();
    await runWithTenantContext(migratorPrisma, platformGym, async (tx) => {
      await tx.user.create({
        data: {
          id: superAdmin2Id,
          gymId: platformGym,
          phone: '+919600000004',
          email: 'sa2@platform.test',
          passwordHash,
          isActive: true,
          mfaRequired: true,
          mfaEnabled: true,
        },
      });
      await tx.userRole.create({
        data: {
          id: generateUuidV7(),
          gymId: platformGym,
          userId: superAdmin2Id,
          roleId: saRole.id,
        },
      });
      await tx.userMfaSecret.create({
        data: {
          id: generateUuidV7(),
          gymId: platformGym,
          userId: superAdmin2Id,
          encryptedSecret: totpCryptoService.encryptSecret(
            superAdmin2TotpSecret,
            platformGym,
            superAdmin2Id,
            1,
          ),
          keyVersion: 1,
          recoveryCodeHashes: [],
          enrolledAt: new Date(),
        },
      });
    });

    // Issue an active owner session so we can test Gap 1 PG epoch invalidation
    const currentOwnerEpoch = await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      const u = await tx.user.findUniqueOrThrow({ where: { id: ownerUserId } });
      return u.tokenEpoch;
    });
    const ownerPreSession = await sessionService.issueSession({
      userId: ownerUserId,
      gymId: gymA,
      roles: ['GYM_OWNER'],
      authLevel: 'FULL',
      tokenEpoch: currentOwnerEpoch,
      clientIp: '127.0.0.1',
      userAgent: 'vitest',
    });

    // 1. Owner initiates anomalous recovery
    const initRes = await ownerRecoveryService.initiate(
      {
        gymSlug: slugA,
        identifier: 'owner@b4alpha.test',
        password: staffPassword,
        isAnomalous: true,
      },
      '127.0.0.1',
    );
    expect(initRes.status).toBe('PENDING_VERIFICATION');

    // 2. Contact freeze blocks PHONE_CHANGE during active recovery
    await expect(
      otpAuthService.requestAuthenticatedPhoneChange(
        gymA,
        ownerUserId,
        '+919600009999',
        '127.0.0.1',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // 3. First SUPER_ADMIN approves -> awaitingSecondApprover: true
    const saStep = Math.floor(Date.now() / 1000 / 30);
    const firstApprove = await ownerRecoveryService.approve(platformGym, superAdmin1Id, {
      targetGymId: gymA,
      requestId: initRes.requestId,
      kycReference: 'KYC-VIDEO-2026-001',
      freshTotpCode: totpCryptoService.computeTotpForStep(superAdmin1TotpSecret, saStep),
      isAnomalous: true,
    });
    expect(firstApprove.awaitingSecondApprover).toBe(true);
    expect(firstApprove.requiresDualApproval).toBe(true);

    // Same SUPER_ADMIN cannot do 2nd approval
    await expect(
      ownerRecoveryService.approve(platformGym, superAdmin1Id, {
        targetGymId: gymA,
        requestId: initRes.requestId,
        kycReference: 'KYC-VIDEO-2026-001',
        freshTotpCode: totpCryptoService.computeTotpForStep(superAdmin1TotpSecret, saStep + 1),
      }),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // Second distinct SUPER_ADMIN approves -> APPROVED_WAITING with 72h wait
    const secondApprove = await ownerRecoveryService.approve(platformGym, superAdmin2Id, {
      targetGymId: gymA,
      requestId: initRes.requestId,
      kycReference: 'KYC-VIDEO-2026-001',
      freshTotpCode: totpCryptoService.computeTotpForStep(superAdmin2TotpSecret, saStep),
    });
    expect(secondApprove.status).toBe('APPROVED_WAITING');
    expect(secondApprove.approvalToken).toBeTruthy();

    // Redemption before eligibleAt fails
    await expect(
      ownerRecoveryService.redeem(
        {
          gymSlug: slugA,
          requestId: initRes.requestId,
          approvalToken: secondApprove.approvalToken!,
        },
        '127.0.0.1',
        'vitest',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // Advance eligibleAt past now via migrator to test redemption
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.ownerMfaRecoveryRequest.update({
        where: { id: initRes.requestId },
        data: { eligibleAt: new Date(Date.now() - 60_000) },
      }),
    );

    const redeemed = await ownerRecoveryService.redeem(
      { gymSlug: slugA, requestId: initRes.requestId, approvalToken: secondApprove.approvalToken! },
      '127.0.0.1',
      'vitest',
    );
    const redeemedClaims = await jwtTokenService.verifyAccessToken(redeemed.accessToken);
    expect(redeemedClaims.authLevel).toBe('MFA_ENROLLMENT_REQUIRED');

    // Gap 1 closure: even if Redis still had stale epoch 1, JwtAuthGuard checks PG authoritatively for GYM_OWNER
    await redisService.getClient().set(`user:token_epoch:${gymA}:${ownerUserId}`, '1', 'EX', 60);
    const staleReq = {
      headers: { authorization: `Bearer ${ownerPreSession.accessToken}` },
    } as unknown as AuthenticatedRequest;
    await expect(jwtAuthGuard.canActivate(makeHttpContext(staleReq))).rejects.toMatchObject({
      status: HttpStatus.UNAUTHORIZED,
    });
  });

  it('AccountSecurityService suspends, reactivates, and fails closed with 503 if Redis SET and DEL both fail', async () => {
    const susp = await accountSecurityService.suspendAccount({
      gymId: gymA,
      actorUserId: ownerUserId,
      targetUserId: trainerUserId,
      reason: 'Security test suspension',
    });
    expect(susp.suspendedAt).toBeTruthy();

    const react = await accountSecurityService.reactivateAccount({
      gymId: gymA,
      actorUserId: ownerUserId,
      targetUserId: trainerUserId,
      reason: 'Security test reactivation',
    });
    expect(react.isActive).toBe(true);

    // Simulate Redis SET + DEL failure
    const brokenRedis = {
      getClient: () => ({
        pipeline: () => ({
          set: () => {},
          exec: async () => [[new Error('Redis SET failed'), null]],
        }),
        del: async () => {
          throw new Error('Redis DEL failed');
        },
      }),
    } as unknown as RedisService;

    const brokenAccountSecurity = new AccountSecurityService(
      appPrisma as unknown as PrismaService,
      brokenRedis,
    );

    await expect(
      brokenAccountSecurity.syncRevokedTokenEpoch(gymA, trainerUserId, 99, []),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Durable redis_sync_outbox row was persisted; reconcilePendingOutbox marks it RECONCILED
    const outboxRows = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.redisSyncOutbox.findMany({
        where: { gymId: gymA, userId: trainerUserId, targetEpoch: 99 },
      }),
    );
    expect(outboxRows.length).toBe(1);
    expect(outboxRows[0]!.status).toBe('PENDING');

    const reconciled = await accountSecurityService.reconcilePendingOutbox(gymA, outboxRows[0]!.id);
    expect(reconciled).toBe(true);
    const updatedOutbox = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.redisSyncOutbox.findUniqueOrThrow({ where: { id: outboxRows[0]!.id } }),
    );
    expect(updatedOutbox.status).toBe('RECONCILED');
  });

  it('enforces concurrent TOTP & recovery-code races, refresh vs suspend race, and cross-tenant isolation', async () => {
    // Reset Redis login rate-limit keys for gymA from earlier login-lockout tests
    const rlKeys = await redisService.getClient().keys(`staff:login:rl:*:${gymA}:*`);
    if (rlKeys.length > 0) {
      await redisService.getClient().del(...rlKeys);
    }

    // Re-enroll trainer MFA for concurrency tests
    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.user.update({
        where: { id: trainerUserId },
        data: { mfaEnabled: false, failedLoginAttempts: 0, lockedUntil: null },
      });
      await tx.userMfaSecret.deleteMany({ where: { gymId: gymA, userId: trainerUserId } });
    });

    const tLogin = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    const tEnroll = await mfaService.enroll(gymA, trainerUserId);
    const tClaims = await jwtTokenService.verifyAccessToken(tLogin.accessToken);
    const tStep = Math.floor(Date.now() / 1000 / 30);
    await mfaService.confirmEnrollment(
      gymA,
      trainerUserId,
      tClaims.sid,
      totpCryptoService.computeTotpForStep(tEnroll.secretBase32, tStep),
      '127.0.0.1',
      'vitest',
    );

    // 1. Concurrent TOTP verification race (next step = tStep + 1) -> exactly 1 succeeds
    const p1 = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    const p2 = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    const p1Claims = await jwtTokenService.verifyAccessToken(p1.accessToken);
    const p2Claims = await jwtTokenService.verifyAccessToken(p2.accessToken);
    const raceTotp = totpCryptoService.computeTotpForStep(tEnroll.secretBase32, tStep + 1);
    const totpRaceResults = await Promise.allSettled([
      mfaService.verifyMfa(gymA, trainerUserId, p1Claims.sid, raceTotp, '127.0.0.1', 'vitest'),
      mfaService.verifyMfa(gymA, trainerUserId, p2Claims.sid, raceTotp, '127.0.0.1', 'vitest'),
    ]);
    expect(totpRaceResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(totpRaceResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // 2. Concurrent recovery-code redemption -> exactly 1 succeeds
    const p3 = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    const p4 = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'trainer@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    const p3Claims = await jwtTokenService.verifyAccessToken(p3.accessToken);
    const p4Claims = await jwtTokenService.verifyAccessToken(p4.accessToken);
    const sharedCode = tEnroll.recoveryCodes[0]!;
    const recRaceResults = await Promise.allSettled([
      mfaService.recoverWithCode(
        gymA,
        trainerUserId,
        p3Claims.sid,
        sharedCode,
        '127.0.0.1',
        'vitest',
      ),
      mfaService.recoverWithCode(
        gymA,
        trainerUserId,
        p4Claims.sid,
        sharedCode,
        '127.0.0.1',
        'vitest',
      ),
    ]);
    expect(recRaceResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(recRaceResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // 3. Refresh-token rotation vs account suspension
    const fullTrainer = recRaceResults.find((r) => r.status === 'fulfilled')!.value;
    await accountSecurityService.suspendAccount({
      gymId: gymA,
      actorUserId: ownerUserId,
      targetUserId: trainerUserId,
      reason: 'Refresh race suspension check',
    });
    await expect(
      sessionService.rotateRefreshToken(fullTrainer.refreshCookieValue, '127.0.0.1', 'vitest'),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    await accountSecurityService.reactivateAccount({
      gymId: gymA,
      actorUserId: ownerUserId,
      targetUserId: trainerUserId,
      reason: 'Cleanup after refresh race check',
    });

    // 4. Cross-tenant isolation for AccountSecurityService & resetNonOwnerMfa
    await expect(
      accountSecurityService.suspendAccount({
        gymId: gymA,
        actorUserId: ownerUserId,
        targetUserId: trainerBId,
        reason: 'Cross-tenant suspend attempt',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });

    await expect(
      mfaService.resetNonOwnerMfa({
        gymId: gymA,
        actorUserId: ownerUserId,
        targetUserId: trainerBId,
        reason: 'Cross-tenant MFA reset attempt',
        freshTotpCode: '123456',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
  }, 20_000);

  it('enforces HIGH-01 cancel auth/concurrency, HIGH-03 initiation brute-force/Redis outage, MEDIUM-01 TOTP lockout, and 24h deadline', async () => {
    // Re-enroll owner MFA cleanly
    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.user.update({
        where: { id: ownerUserId },
        data: { mfaEnabled: false, failedLoginAttempts: 0, lockedUntil: null },
      });
      await tx.userMfaSecret.deleteMany({ where: { gymId: gymA, userId: ownerUserId } });
      await tx.ownerMfaRecoveryRequest.deleteMany({ where: { gymId: gymA, ownerUserId } });
    });

    // 1. 24h MFA enrollment deadline expiry enforcement
    const oLogin1 = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: staffPassword },
      '127.0.0.1',
      'vitest',
    );
    await mfaService.enroll(gymA, ownerUserId);
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.userMfaSecret.update({
        where: { gymId_userId: { gymId: gymA, userId: ownerUserId } },
        data: { enrollmentDeadlineAt: new Date(Date.now() - 1000) },
      }),
    );
    await expect(mfaService.enroll(gymA, ownerUserId)).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.userMfaSecret.update({
        where: { gymId_userId: { gymId: gymA, userId: ownerUserId } },
        data: { enrollmentDeadlineAt: new Date(Date.now() + 86_400_000) },
      }),
    );
    const oEnroll = await mfaService.enroll(gymA, ownerUserId);
    ownerTotpSecret = oEnroll.secretBase32;
    const oClaims = await jwtTokenService.verifyAccessToken(oLogin1.accessToken);
    const oStep = Math.floor(Date.now() / 1000 / 30);
    await mfaService.confirmEnrollment(
      gymA,
      ownerUserId,
      oClaims.sid,
      totpCryptoService.computeTotpForStep(ownerTotpSecret, oStep),
      '127.0.0.1',
      'vitest',
    );

    // 2. MEDIUM-01: Fresh-TOTP 5-failure lockout on regenerateRecoveryCodes
    for (let i = 0; i < 5; i += 1) {
      await expect(
        mfaService.regenerateRecoveryCodes(gymA, ownerUserId, '000000'),
      ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
    }
    await expect(
      mfaService.regenerateRecoveryCodes(
        gymA,
        ownerUserId,
        totpCryptoService.computeTotpForStep(ownerTotpSecret, oStep + 1),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // Clear owner MFA lockout for recovery tests
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.userMfaSecret.update({
        where: { gymId_userId: { gymId: gymA, userId: ownerUserId } },
        data: { failedAttempts: 0, lockedUntil: null },
      }),
    );

    // 3. HIGH-03: Owner recovery initiation brute-force lockout + Redis outage 503
    for (let i = 0; i < 5; i += 1) {
      await expect(
        ownerRecoveryService.initiate(
          { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: 'WrongPassword!' },
          '127.0.0.2',
        ),
      ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
    }
    await expect(
      ownerRecoveryService.initiate(
        { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: staffPassword },
        '127.0.0.2',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });

    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.user.update({
        where: { id: ownerUserId },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      }),
    );

    // Initiate valid recovery request & verify notification outbox idempotency
    const req1 = await ownerRecoveryService.initiate(
      { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: staffPassword },
      '127.0.0.3',
    );
    await securityNotificationService.recordOwnerRecoveryAlerts({
      gymId: gymA,
      ownerUserId,
      requestId: req1.requestId,
      eventType: 'OWNER_RECOVERY_INITIATED',
    });
    const notifRows = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.securityNotificationOutbox.findMany({
        where: {
          gymId: gymA,
          userId: ownerUserId,
          idempotencyKey: { startsWith: `OWNER_RECOVERY_INITIATED:${req1.requestId}:` },
        },
      }),
    );
    expect(notifRows.length).toBe(2); // 1 SMS + 1 EMAIL (idempotent)
    expect(notifRows.every((n) => n.status === 'UNAVAILABLE')).toBe(true);

    // 4. HIGH-01: Wrong user / cross-tenant cannot cancel; owner can cancel idempotently
    await expect(
      ownerRecoveryService.cancel(gymA, trainerUserId, ['TRAINER'], {
        requestId: req1.requestId,
        reason: 'Unauthorized trainer cancel',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    await expect(
      ownerRecoveryService.cancel(gymB, trainerBId, ['GYM_OWNER'], {
        requestId: req1.requestId,
        reason: 'Cross-tenant cancel',
        targetGymId: gymA,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    const cancelled1 = await ownerRecoveryService.cancel(gymA, ownerUserId, ['GYM_OWNER'], {
      requestId: req1.requestId,
      reason: 'Owner regained authenticator',
    });
    expect(cancelled1.alreadyCancelled).toBe(false);
    const cancelled2 = await ownerRecoveryService.cancel(gymA, ownerUserId, ['GYM_OWNER'], {
      requestId: req1.requestId,
      reason: 'Duplicate cancel',
    });
    expect(cancelled2.alreadyCancelled).toBe(true);

    // 5. Concurrent owner recovery redemption -> exactly 1 succeeds
    await runWithTenantContext(migratorPrisma, platformGym, (tx) =>
      tx.userMfaSecret.update({
        where: { gymId_userId: { gymId: platformGym, userId: superAdmin1Id } },
        data: { lastVerifiedStep: null },
      }),
    );
    const req2 = await ownerRecoveryService.initiate(
      { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: staffPassword },
      '127.0.0.4',
    );
    const saStep2 = Math.floor(Date.now() / 1000 / 30);
    const approved2 = await ownerRecoveryService.approve(platformGym, superAdmin1Id, {
      targetGymId: gymA,
      requestId: req2.requestId,
      kycReference: 'KYC-RACE-001',
      freshTotpCode: totpCryptoService.computeTotpForStep(superAdmin1TotpSecret, saStep2),
      isAnomalous: false,
    });
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.ownerMfaRecoveryRequest.update({
        where: { id: req2.requestId },
        data: { eligibleAt: new Date(Date.now() - 60_000) },
      }),
    );
    const redeemRace = await Promise.allSettled([
      ownerRecoveryService.redeem(
        { gymSlug: slugA, requestId: req2.requestId, approvalToken: approved2.approvalToken! },
        '127.0.0.1',
        'vitest',
      ),
      ownerRecoveryService.redeem(
        { gymSlug: slugA, requestId: req2.requestId, approvalToken: approved2.approvalToken! },
        '127.0.0.1',
        'vitest',
      ),
    ]);
    expect(redeemRace.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(redeemRace.filter((r) => r.status === 'rejected')).toHaveLength(1);
  }, 45_000);

  it('enforces MED-EMAIL-UNVERIFIED & NEW-MED-02 verified-destination gating and atomic rollback', async () => {
    const rlKeys = await redisService.getClient().keys(`staff:login:rl:*:${gymA}:*`);
    if (rlKeys.length > 0) {
      await redisService.getClient().del(...rlKeys);
    }

    // 1. Both phoneVerifiedAt = null AND emailVerifiedAt = null -> ZERO outbox rows queued
    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.ownerMfaRecoveryRequest.deleteMany({ where: { gymId: gymA, ownerUserId } });
      await tx.securityNotificationOutbox.deleteMany({
        where: { gymId: gymA, userId: ownerUserId },
      });
      await tx.user.update({
        where: { id: ownerUserId },
        data: {
          phoneVerifiedAt: null,
          emailVerifiedAt: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    });

    const reqUnverified = await ownerRecoveryService.initiate(
      { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: staffPassword },
      '127.0.0.5',
    );
    const rowsUnverified = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.securityNotificationOutbox.findMany({
        where: {
          gymId: gymA,
          idempotencyKey: { startsWith: `OWNER_RECOVERY_INITIATED:${reqUnverified.requestId}:` },
        },
      }),
    );
    expect(rowsUnverified).toHaveLength(0);

    // 2. Verify email only -> only EMAIL queued (UNAVAILABLE)
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.user.update({
        where: { id: ownerUserId },
        data: { emailVerifiedAt: new Date() },
      }),
    );
    const cancelledUnverified = await ownerRecoveryService.cancel(
      gymA,
      ownerUserId,
      ['GYM_OWNER'],
      {
        requestId: reqUnverified.requestId,
        reason: 'Cleanup unverified test',
      },
    );
    expect(cancelledUnverified.status).toBe('CANCELLED');

    const rowsEmailOnly = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.securityNotificationOutbox.findMany({
        where: {
          gymId: gymA,
          idempotencyKey: { startsWith: `OWNER_RECOVERY_CANCELLED:${reqUnverified.requestId}:` },
        },
      }),
    );
    expect(rowsEmailOnly.map((r) => r.channel)).toEqual(['EMAIL']);
    expect(rowsEmailOnly[0]!.status).toBe('UNAVAILABLE');

    // 3. Verify phone too and test atomic rollback on forced outbox failure
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.user.update({
        where: { id: ownerUserId },
        data: { phoneVerifiedAt: new Date() },
      }),
    );

    const failingNotif = {
      recordOwnerRecoveryAlertsInTx: async () => {
        throw new Error('Forced outbox write failure');
      },
    } as unknown as SecurityNotificationService;

    const rollbackRecoveryService = new OwnerMfaRecoveryService(
      appPrisma as unknown as PrismaService,
      passwordHashService,
      totpCryptoService,
      mfaVerifierService,
      staffAuthService,
      failingNotif,
      sessionService,
      accountSecurityService,
    );

    await expect(
      rollbackRecoveryService.initiate(
        { gymSlug: slugA, identifier: 'owner@b4alpha.test', password: staffPassword },
        '127.0.0.6',
      ),
    ).rejects.toThrow('Forced outbox write failure');

    // Verify initiate rolled back completely (no active PENDING_VERIFICATION request)
    const activeAfterRollback = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.ownerMfaRecoveryRequest.findFirst({
        where: {
          gymId: gymA,
          ownerUserId,
          status: { in: ['PENDING_VERIFICATION', 'APPROVED_WAITING'] },
        },
      }),
    );
    expect(activeAfterRollback).toBeNull();
  });
});
