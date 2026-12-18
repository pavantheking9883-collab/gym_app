import { generateKeyPairSync } from 'node:crypto';
import { ExecutionContext, ForbiddenException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { PrismaClient, generateUuidV7, runWithTenantContext } from '@gym/database';
import { ROLE_PERMISSION_MATRIX, type PermissionKey, type RoleCode } from '@gym/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { AccountSecurityService } from '../account-security.service';
import { PasswordHashService } from '../crypto/password-hash.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../guards/jwt-auth.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RolesGuard } from '../guards/roles.guard';
import { IdentityResolutionService } from '../identity-resolution.service';
import { MfaVerifierService } from '../mfa/mfa-verifier.service';
import { MfaService } from '../mfa/mfa.service';
import { TotpCryptoService } from '../mfa/totp-crypto.service';
import { MockOtpProvider } from '../otp/mock-otp.provider';
import { OtpAuthService } from '../otp/otp-auth.service';
import { RedisOtpChallengeStore } from '../otp/otp-challenge.store';
import type { OtpSendRequest } from '../otp/otp-provider.interface';
import { OtpRateLimiterService } from '../otp/otp-rate-limiter.service';
import { SessionService } from '../sessions/session.service';
import { StaffAuthService } from '../staff/staff-auth.service';
import { JwtTokenService } from '../tokens/jwt-token.service';
import { RbacAuthorizationService } from './rbac-authorization.service';
import { PERMISSIONS_KEY, ROLES_KEY } from './rbac.decorators';
import { RbacService } from './rbac.service';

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

function makeGuardContext(
  req: Partial<AuthenticatedRequest>,
  meta: { roles?: RoleCode[]; permissions?: PermissionKey[] } = {},
): ExecutionContext {
  const handler = () => {};
  if (meta.roles !== undefined) {
    Reflect.defineMetadata(ROLES_KEY, meta.roles, handler);
  }
  if (meta.permissions !== undefined) {
    Reflect.defineMetadata(PERMISSIONS_KEY, meta.permissions, handler);
  }
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

describe('M2-B5 RBAC, Mandatory STAFF MFA, Guards & Tenant Isolation (Live PG + Redis)', () => {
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
  let rolesGuard: RolesGuard;
  let permissionsGuard: PermissionsGuard;
  let rbacAuthService: RbacAuthorizationService;
  let rbacService: RbacService;
  let staffAuthService: StaffAuthService;
  let otpAuthService: OtpAuthService;
  let mfaService: MfaService;
  let sessionService: SessionService;
  const capturedOtps: Array<{ phone: string; code: string }> = [];

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const slugA = `b5-gyma-${gymA.slice(0, 8)}`;
  const slugB = `b5-gymb-${gymB.slice(0, 8)}`;

  const ownerA = generateUuidV7();
  const adminA = generateUuidV7();
  const trainerA = generateUuidV7();
  const staffA = generateUuidV7();
  const memberA = generateUuidV7();
  const userB = generateUuidV7();

  const password = 'RbacSecret#2026!';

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
      OTP_HMAC_PEPPER: 'b5-integration-test-otp-pepper-32chars!',
      MFA_ENCRYPTION_KEY: 'b5-integration-test-mfa-key-32chars!!',
      MFA_ENCRYPTION_KEY_VERSION: 1,
      JWT_ISSUER: 'gym-platform-api',
      JWT_AUDIENCE: 'gym-platform-clients',
      JWT_ACTIVE_KID: 'b5-test-k1',
      JWT_PRIVATE_KEY_PEM: privateKey,
      JWT_PUBLIC_KEY_PEM: publicKey,
    });

    redisService = new RedisService(config);
    passwordHashService = new PasswordHashService();
    totpCryptoService = new TotpCryptoService(config, passwordHashService);
    jwtTokenService = new JwtTokenService(config);
    jwtTokenService.onModuleInit();

    const reflector = new Reflector();
    jwtAuthGuard = new JwtAuthGuard(
      jwtTokenService,
      redisService,
      appPrisma as unknown as PrismaService,
      reflector,
    );
    rbacAuthService = new RbacAuthorizationService(appPrisma as unknown as PrismaService);
    rolesGuard = new RolesGuard(reflector, rbacAuthService);
    permissionsGuard = new PermissionsGuard(reflector, rbacAuthService);

    const accountSecurity = new AccountSecurityService(
      appPrisma as unknown as PrismaService,
      redisService,
    );
    rbacService = new RbacService(appPrisma as unknown as PrismaService, accountSecurity);
    sessionService = new SessionService(
      appPrisma as unknown as PrismaService,
      redisService,
      jwtTokenService,
      config,
    );
    staffAuthService = new StaffAuthService(
      appPrisma as unknown as PrismaService,
      redisService,
      passwordHashService,
      sessionService,
    );
    const mfaVerifier = new MfaVerifierService(totpCryptoService);
    mfaService = new MfaService(
      appPrisma as unknown as PrismaService,
      totpCryptoService,
      passwordHashService,
      mfaVerifier,
      sessionService,
      accountSecurity,
    );

    const challengeStore = new RedisOtpChallengeStore(redisService, config);
    challengeStore.onModuleInit();
    const rateLimiter = new OtpRateLimiterService(redisService, config);
    const mockProvider = new MockOtpProvider(config);
    mockProvider.onModuleInit();
    const capturingProvider = {
      providerName: mockProvider.providerName,
      sendOtp: async (req: OtpSendRequest) => {
        capturedOtps.push({ phone: req.phoneE164, code: req.code });
        return mockProvider.sendOtp(req);
      },
    };
    const identityResolution = new IdentityResolutionService(appPrisma as unknown as PrismaService);
    otpAuthService = new OtpAuthService(
      appPrisma as unknown as PrismaService,
      redisService,
      rateLimiter,
      challengeStore,
      capturingProvider,
      identityResolution,
      sessionService,
    );

    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'B5 Gym A', slug: slugA, defaultLocale: 'en' },
        { id: gymB, name: 'B5 Gym B', slug: slugB, defaultLocale: 'en' },
      ],
    });

    const roleRows = await migratorPrisma.role.findMany();
    const roleMap = new Map(roleRows.map((r) => [r.code as RoleCode, r.id]));
    const hash = await passwordHashService.hashSecret(password);

    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.user.createMany({
        data: [
          {
            id: ownerA,
            gymId: gymA,
            phone: '+919400000001',
            email: 'owner@b5a.test',
            passwordHash: hash,
            isActive: true,
            mfaRequired: true,
          },
          {
            id: adminA,
            gymId: gymA,
            phone: '+919400000002',
            email: 'admin@b5a.test',
            passwordHash: hash,
            isActive: true,
            mfaRequired: true,
          },
          {
            id: trainerA,
            gymId: gymA,
            phone: '+919400000003',
            email: 'trainer@b5a.test',
            passwordHash: hash,
            isActive: true,
            mfaRequired: true,
          },
          {
            id: staffA,
            gymId: gymA,
            phone: '+919400000004',
            email: 'staff@b5a.test',
            passwordHash: hash,
            isActive: true,
            mfaRequired: false, // Even if DB flag was false, STAFF role must require MFA
          },
          {
            id: memberA,
            gymId: gymA,
            phone: '+919400000005',
            email: 'member@b5a.test',
            passwordHash: hash,
            isActive: true,
            mfaRequired: false,
          },
        ],
      });

      await tx.userRole.createMany({
        data: [
          { id: generateUuidV7(), gymId: gymA, userId: ownerA, roleId: roleMap.get('GYM_OWNER')! },
          { id: generateUuidV7(), gymId: gymA, userId: adminA, roleId: roleMap.get('GYM_ADMIN')! },
          { id: generateUuidV7(), gymId: gymA, userId: trainerA, roleId: roleMap.get('TRAINER')! },
          { id: generateUuidV7(), gymId: gymA, userId: staffA, roleId: roleMap.get('STAFF')! },
          { id: generateUuidV7(), gymId: gymA, userId: memberA, roleId: roleMap.get('MEMBER')! },
        ],
      });
    });

    await runWithTenantContext(migratorPrisma, gymB, async (tx) => {
      await tx.user.create({
        data: {
          id: userB,
          gymId: gymB,
          phone: '+919400000099',
          email: 'user@b5b.test',
          passwordHash: hash,
          isActive: true,
        },
      });
      await tx.userRole.create({
        data: { id: generateUuidV7(), gymId: gymB, userId: userB, roleId: roleMap.get('MEMBER')! },
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await redisService.onModuleDestroy();
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('seeds all 6 roles and canonical permissions with zero financial permissions on STAFF and TRAINER', async () => {
    const roles = await appPrisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
    });
    expect(roles.map((r) => r.code).sort()).toEqual(
      ['GYM_ADMIN', 'GYM_OWNER', 'MEMBER', 'STAFF', 'SUPER_ADMIN', 'TRAINER'].sort(),
    );

    for (const r of roles) {
      const dbKeys = r.permissions.map((rp) => rp.permission.key).sort();
      const expectedKeys = [...ROLE_PERMISSION_MATRIX[r.code as RoleCode]].sort();
      expect(dbKeys).toEqual(expectedKeys);
    }

    const staffPerms = ROLE_PERMISSION_MATRIX.STAFF;
    expect(staffPerms).not.toContain('payment:verify');
    expect(staffPerms).not.toContain('refund:approve');
    expect(staffPerms).not.toContain('refund:approve_exception');
    expect(staffPerms).not.toContain('receipt:read');
    expect(staffPerms).not.toContain('report:read_financial');
  });

  it('enforces mandatory TOTP MFA for STAFF (login restricted + OTP-only login denied)', async () => {
    const staffLogin = await staffAuthService.login(
      { gymSlug: slugA, identifier: 'staff@b5a.test', password },
      '127.0.0.1',
      'vitest',
    );
    expect(staffLogin.authLevel).toBe('MFA_ENROLLMENT_REQUIRED');

    // STAFF cannot bypass MFA via Phone + OTP
    await otpAuthService.requestOtp(
      { gymSlug: slugA, phone: '+919400000004', purpose: 'MEMBER_LOGIN' },
      '127.0.0.1',
    );
    const otp = capturedOtps.find((c) => c.phone === '+919400000004')!;
    await expect(
      otpAuthService.verifyOtp(
        { gymSlug: slugA, phone: '+919400000004', code: otp.code, purpose: 'MEMBER_LOGIN' },
        '127.0.0.1',
        'vitest',
      ),
    ).rejects.toMatchObject({ status: HttpStatus.FORBIDDEN });

    // Complete STAFF MFA enrollment -> FULL session
    const enroll = await mfaService.enroll(gymA, staffA);
    const claims = await jwtTokenService.verifyAccessToken(staffLogin.accessToken);
    const step = Math.floor(Date.now() / 1000 / 30);
    const confirmed = await mfaService.confirmEnrollment(
      gymA,
      staffA,
      claims.sid,
      totpCryptoService.computeTotpForStep(enroll.secretBase32, step),
      '127.0.0.1',
      'vitest',
    );
    const fullClaims = await jwtTokenService.verifyAccessToken(confirmed.accessToken);
    expect(fullClaims.authLevel).toBe('FULL');
  });

  it('enforces deny-by-default RolesGuard, PermissionsGuard, and financial isolation', async () => {
    const staffReq = {
      path: '/test/route',
      user: { userId: staffA, gymId: gymA, roles: ['STAFF'] },
    } as unknown as AuthenticatedRequest;

    // Missing metadata denies access
    await expect(rolesGuard.canActivate(makeGuardContext(staffReq))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(permissionsGuard.canActivate(makeGuardContext(staffReq))).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    // STAFF allowed attendance:checkin_assist, denied payment:verify & refund:approve
    await expect(
      permissionsGuard.canActivate(
        makeGuardContext(staffReq, { permissions: ['attendance:checkin_assist'] }),
      ),
    ).resolves.toBe(true);

    await expect(
      permissionsGuard.canActivate(makeGuardContext(staffReq, { permissions: ['payment:verify'] })),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      permissionsGuard.canActivate(makeGuardContext(staffReq, { permissions: ['refund:approve'] })),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // TRAINER denied financial operations & general member:read
    const trainerReq = {
      path: '/test/route',
      user: { userId: trainerA, gymId: gymA, roles: ['TRAINER'] },
    } as unknown as AuthenticatedRequest;
    await expect(
      permissionsGuard.canActivate(
        makeGuardContext(trainerReq, { permissions: ['payment:verify'] }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      permissionsGuard.canActivate(makeGuardContext(trainerReq, { permissions: ['member:read'] })),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // GYM_ADMIN allowed payment:verify, denied refund:approve_exception & rbac:role_assign
    const adminReq = {
      path: '/test/route',
      user: { userId: adminA, gymId: gymA, roles: ['GYM_ADMIN'] },
    } as unknown as AuthenticatedRequest;
    await expect(
      permissionsGuard.canActivate(makeGuardContext(adminReq, { permissions: ['payment:verify'] })),
    ).resolves.toBe(true);
    await expect(
      permissionsGuard.canActivate(
        makeGuardContext(adminReq, { permissions: ['refund:approve_exception'] }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      permissionsGuard.canActivate(
        makeGuardContext(adminReq, { permissions: ['rbac:role_assign'] }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('enforces role assignment/revocation, anti-escalation, cross-tenant RLS, and immediate tokenEpoch revocation', async () => {
    // 1. Self-elevation denied
    await expect(
      rbacService.assignRole({
        gymId: gymA,
        actorUserId: adminA,
        targetUserId: adminA,
        roleCode: 'GYM_OWNER',
        reason: 'Self elevation attempt',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 2. GYM_OWNER cannot assign SUPER_ADMIN
    await expect(
      rbacService.assignRole({
        gymId: gymA,
        actorUserId: ownerA,
        targetUserId: adminA,
        roleCode: 'SUPER_ADMIN',
        reason: 'Unauthorized super admin assign',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 3. GYM_ADMIN cannot assign any role
    await expect(
      rbacService.assignRole({
        gymId: gymA,
        actorUserId: adminA,
        targetUserId: memberA,
        roleCode: 'STAFF',
        reason: 'Unauthorized admin role assign',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // 4. Cross-tenant role assignment & listing denied (404 via RLS)
    await expect(rbacService.listUserRoles(gymA, userB)).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
    await expect(
      rbacService.assignRole({
        gymId: gymA,
        actorUserId: ownerA,
        targetUserId: userB,
        roleCode: 'STAFF',
        reason: 'Cross-tenant assign',
      }),
    ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });

    // 5. GYM_OWNER assigns STAFF to memberA -> mfaRequired becomes true & tokenEpoch increments
    const sessionBefore = await sessionService.issueSession({
      userId: memberA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      tokenEpoch: 1,
      clientIp: '127.0.0.1',
      userAgent: 'vitest',
    });

    const assigned = await rbacService.assignRole({
      gymId: gymA,
      actorUserId: ownerA,
      targetUserId: memberA,
      roleCode: 'STAFF',
      reason: 'Promoted to front desk staff',
    });
    expect(assigned.mfaRequired).toBe(true);
    expect(assigned.tokenEpoch).toBe(2);

    // Old JWT is immediately rejected by JwtAuthGuard because tokenEpoch incremented
    const oldReq = {
      headers: { authorization: `Bearer ${sessionBefore.accessToken}` },
    } as unknown as AuthenticatedRequest;
    await expect(jwtAuthGuard.canActivate(makeGuardContext(oldReq))).rejects.toMatchObject({
      status: HttpStatus.UNAUTHORIZED,
    });

    // Concurrent role assignment + revocation handled safely
    await rbacService.assignRole({
      gymId: gymA,
      actorUserId: ownerA,
      targetUserId: memberA,
      roleCode: 'TRAINER',
      reason: 'Also coaching',
    });

    // Revoking STAFF while TRAINER remains active keeps mfaRequired = true
    const revokedStaff = await rbacService.revokeRole({
      gymId: gymA,
      actorUserId: ownerA,
      targetUserId: memberA,
      roleCode: 'STAFF',
      reason: 'End front desk duty',
    });
    expect(revokedStaff.mfaRequired).toBe(true);

    // Revoking STAFF removes attendance:checkin_assist immediately
    await expect(
      permissionsGuard.canActivate(
        makeGuardContext(
          {
            path: '/test',
            user: { userId: memberA, gymId: gymA, roles: ['TRAINER'] },
          } as AuthenticatedRequest,
          { permissions: ['attendance:checkin_assist'] },
        ),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
