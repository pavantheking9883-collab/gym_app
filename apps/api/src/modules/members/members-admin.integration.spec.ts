import { ValidationPipe, VersioningType, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaClient, generateUuidV7, runWithTenantContext } from '@gym/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CorrelationAndEnvelopeInterceptor } from '../../common/interceptors/correlation-envelope.interceptor';
import type { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';
import { JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RbacAuthorizationService } from '../identity/rbac/rbac-authorization.service';
import { JwtTokenService } from '../identity/tokens/jwt-token.service';
import { MemberCodeAllocationService } from './member-code-allocation.service';
import { MemberLifecycleService } from './member-lifecycle.service';
import { MembersAdminController } from './members-admin.controller';
import { MembersAdminService } from './members-admin.service';
import { MembersSelfController } from './members-self.controller';
import { MembersService } from './members.service';
import { TrainerAssignmentsService } from './trainer-assignments.service';

describe('M2-C3 Admin Member Directory & Lead Intake (Live PG + Redis)', () => {
  let app: INestApplication;
  let migratorPrisma: PrismaClient;
  let appPrisma: PrismaClient;
  let jwtTokenService: JwtTokenService;

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const branchA1 = generateUuidV7();

  const ownerA = generateUuidV7();
  const staffA = generateUuidV7();
  const trainerA = generateUuidV7();
  const memberSelfA = generateUuidV7();
  const ownerB = generateUuidV7();

  const sidOwnerA = generateUuidV7();
  const sidStaffA = generateUuidV7();
  const sidTrainerA = generateUuidV7();
  const sidMemberA = generateUuidV7();
  const sidOwnerB = generateUuidV7();

  let tokenOwnerA: string;
  let tokenOwnerAMfaPending: string;
  let tokenStaffA: string;
  let tokenTrainerA: string;
  let tokenMemberA: string;
  let tokenOwnerB: string;

  let createdLeadId: string;
  let createdLeadCode: string;
  let createdMemberId: string;

  beforeAll(async () => {
    const migratorUrl =
      process.env.DIRECT_MIGRATION_URL ??
      'postgresql://gym_migrator:gym_migrator_dev_password@localhost:5432/gym_platform?schema=public';
    const appUrl =
      process.env.DATABASE_URL ??
      'postgresql://gym_app:gym_app_dev_password@localhost:5432/gym_platform?schema=public';

    migratorPrisma = new PrismaClient({ datasources: { db: { url: migratorUrl } } });
    appPrisma = new PrismaClient({ datasources: { db: { url: appUrl } } });
    await migratorPrisma.$connect();
    await appPrisma.$connect();

    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'M2-C3 Gym A', slug: `m2c3-gym-a-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'M2-C3 Gym B', slug: `m2c3-gym-b-${gymB.slice(0, 8)}` },
      ],
    });

    const roles = await migratorPrisma.role.findMany({
      where: { code: { in: ['GYM_OWNER', 'STAFF', 'TRAINER', 'MEMBER'] } },
      select: { id: true, code: true },
    });
    const roleMap = new Map(roles.map((r) => [r.code, r.id]));

    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.branch.create({
        data: { id: branchA1, gymId: gymA, name: 'Main Branch A1', isActive: true },
      });
      await tx.gymMemberCodeSequence.create({
        data: { gymId: gymA, prefix: 'TFC', lastSequence: 0 },
      });

      const gymAUsers = [
        { id: ownerA, phone: '+919900001001', role: 'GYM_OWNER', sid: sidOwnerA },
        { id: staffA, phone: '+919900001002', role: 'STAFF', sid: sidStaffA },
        { id: trainerA, phone: '+919900001003', role: 'TRAINER', sid: sidTrainerA },
        { id: memberSelfA, phone: '+919900001004', role: 'MEMBER', sid: sidMemberA },
      ] as const;

      for (const u of gymAUsers) {
        await tx.user.create({
          data: {
            id: u.id,
            gymId: gymA,
            phone: u.phone,
            isActive: true,
            mfaRequired: u.role !== 'MEMBER',
            mfaEnabled: u.role !== 'MEMBER',
          },
        });
        await tx.userRole.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            userId: u.id,
            roleId: roleMap.get(u.role)!,
          },
        });
        await tx.refreshToken.create({
          data: {
            id: u.sid,
            gymId: gymA,
            userId: u.id,
            familyId: u.sid,
            tokenHash: `hash-${u.sid}`,
            authLevel: 'FULL',
            expiresAt: new Date(Date.now() + 86_400_000),
          },
        });
      }
    });

    await runWithTenantContext(migratorPrisma, gymB, async (tx) => {
      await tx.gymMemberCodeSequence.create({
        data: { gymId: gymB, prefix: 'GYMB', lastSequence: 0 },
      });
      await tx.user.create({
        data: {
          id: ownerB,
          gymId: gymB,
          phone: '+919900002001',
          isActive: true,
          mfaRequired: true,
          mfaEnabled: true,
        },
      });
      await tx.userRole.create({
        data: {
          id: generateUuidV7(),
          gymId: gymB,
          userId: ownerB,
          roleId: roleMap.get('GYM_OWNER')!,
        },
      });
      await tx.refreshToken.create({
        data: {
          id: sidOwnerB,
          gymId: gymB,
          userId: ownerB,
          familyId: sidOwnerB,
          tokenHash: `hash-${sidOwnerB}`,
          authLevel: 'FULL',
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
    });

    const configService = new ConfigService({
      ...process.env,
      JWT_ISSUER: process.env.JWT_ISSUER ?? 'gym-platform-test',
      JWT_AUDIENCE: process.env.JWT_AUDIENCE ?? 'gym-platform-api-test',
      JWT_ACTIVE_KID: process.env.JWT_ACTIVE_KID ?? 'test-kid-1',
    });

    jwtTokenService = new JwtTokenService(configService);
    const redisService = new RedisService(configService);
    const prismaService = appPrisma as unknown as PrismaService;
    const reflector = new Reflector();
    const rbacAuth = new RbacAuthorizationService(prismaService);
    const memberCodeAllocation = new MemberCodeAllocationService(prismaService);
    const membersService = new MembersService(prismaService, memberCodeAllocation);
    const membersAdminService = new MembersAdminService(
      prismaService,
      memberCodeAllocation,
      membersService,
    );

    const jwtAuthGuard = new JwtAuthGuard(jwtTokenService, redisService, prismaService, reflector);
    const mfaGuard = new MfaGuard(reflector);
    const permissionsGuard = new PermissionsGuard(reflector, rbacAuth);

    const moduleRef = await Test.createTestingModule({
      controllers: [MembersSelfController, MembersAdminController],
      providers: [
        { provide: MembersService, useValue: membersService },
        { provide: MembersAdminService, useValue: membersAdminService },
        { provide: MemberLifecycleService, useValue: {} },
        { provide: TrainerAssignmentsService, useValue: {} },
        { provide: JwtTokenService, useValue: jwtTokenService },
        { provide: RedisService, useValue: redisService },
        { provide: ConfigService, useValue: configService },
        { provide: Reflector, useValue: reflector },
        { provide: RbacAuthorizationService, useValue: rbacAuth },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(jwtAuthGuard)
      .overrideGuard(MfaGuard)
      .useValue(mfaGuard)
      .overrideGuard(PermissionsGuard)
      .useValue(permissionsGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalInterceptors(new CorrelationAndEnvelopeInterceptor());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    tokenOwnerA = jwtTokenService.issueAccessToken({
      userId: ownerA,
      gymId: gymA,
      roles: ['GYM_OWNER'],
      authLevel: 'FULL',
      sid: sidOwnerA,
      ver: 1,
    }).accessToken;
    tokenOwnerAMfaPending = jwtTokenService.issueAccessToken({
      userId: ownerA,
      gymId: gymA,
      roles: ['GYM_OWNER'],
      authLevel: 'MFA_PENDING',
      sid: sidOwnerA,
      ver: 1,
    }).accessToken;
    tokenStaffA = jwtTokenService.issueAccessToken({
      userId: staffA,
      gymId: gymA,
      roles: ['STAFF'],
      authLevel: 'FULL',
      sid: sidStaffA,
      ver: 1,
    }).accessToken;
    tokenTrainerA = jwtTokenService.issueAccessToken({
      userId: trainerA,
      gymId: gymA,
      roles: ['TRAINER'],
      authLevel: 'FULL',
      sid: sidTrainerA,
      ver: 1,
    }).accessToken;
    tokenMemberA = jwtTokenService.issueAccessToken({
      userId: memberSelfA,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      sid: sidMemberA,
      ver: 1,
    }).accessToken;
    tokenOwnerB = jwtTokenService.issueAccessToken({
      userId: ownerB,
      gymId: gymB,
      roles: ['GYM_OWNER'],
      authLevel: 'FULL',
      sid: sidOwnerB,
      ver: 1,
    }).accessToken;
  });

  afterAll(async () => {
    await app?.close();
    if (migratorPrisma) {
      await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
      await migratorPrisma.$disconnect();
    }
    await appPrisma?.$disconnect();
  });

  it('rejects unauthenticated and MFA_PENDING requests', async () => {
    await request(app.getHttpServer()).get('/api/v1/members').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/members')
      .set('Authorization', `Bearer ${tokenOwnerAMfaPending}`)
      .expect(403);
  });

  it('blocks TRAINER and MEMBER from admin directory endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/members')
      .set('Authorization', `Bearer ${tokenTrainerA}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/members')
      .set('Authorization', `Bearer ${tokenMemberA}`)
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenTrainerA}`)
      .send({ fullName: 'Blocked', phone: '+919900001111', status: 'LEAD' })
      .expect(403);
  });

  it('allows GYM_OWNER to create a LEAD without DOB and allocates sequential memberCode', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({
        fullName: 'Aarav Lead',
        phone: '+919876500001',
        status: 'LEAD',
        branchId: branchA1,
      })
      .expect(201);

    createdLeadId = res.body.data.id;
    createdLeadCode = res.body.data.memberCode;
    expect(res.body.data.status).toBe('LEAD');
    expect(createdLeadCode).toMatch(/^TFC-\d+$/);
    expect(res.body.data.branchName).toBe('Main Branch A1');
  });

  it('rejects ACTIVE initial status, under-18 registration, missing DOB for REGISTERED, and duplicate phone', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({
        fullName: 'Invalid Active',
        phone: '+919876500002',
        status: 'ACTIVE',
        dob: '1995-05-10',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({
        fullName: 'Minor User',
        phone: '+919876500002',
        status: 'REGISTERED',
        dob: '2015-01-01',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({
        fullName: 'No Dob',
        phone: '+919876500002',
        status: 'REGISTERED',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({
        fullName: 'Dup Lead',
        phone: '+919876500001',
        status: 'LEAD',
      })
      .expect(409);
  });

  it('allows GYM_OWNER to register an adult member and enforces STAFF read-only boundary', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({
        fullName: 'Priya Registered',
        phone: '+919876500002',
        email: 'priya@example.com',
        status: 'REGISTERED',
        dob: '1996-08-15',
        branchId: branchA1,
      })
      .expect(201);

    createdMemberId = res.body.data.id;
    expect(res.body.data.status).toBe('REGISTERED');
    expect(res.body.data.memberCode).not.toBe(createdLeadCode);

    // STAFF can read directory and detail, but cannot create or edit
    await request(app.getHttpServer())
      .get('/api/v1/members')
      .set('Authorization', `Bearer ${tokenStaffA}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/members/${createdMemberId}`)
      .set('Authorization', `Bearer ${tokenStaffA}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/members')
      .set('Authorization', `Bearer ${tokenStaffA}`)
      .send({ fullName: 'Staff Blocked', phone: '+919876500003', status: 'LEAD' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/members/${createdMemberId}`)
      .set('Authorization', `Bearer ${tokenStaffA}`)
      .send({ fullName: 'Staff Edit Blocked' })
      .expect(403);
  });

  it('supports search, status/branch filters, pagination, and omits sensitive user fields', async () => {
    const bySearch = await request(app.getHttpServer())
      .get(`/api/v1/members?search=${encodeURIComponent(createdLeadCode)}&page=1&limit=1`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .expect(200);

    expect(bySearch.body.data.items).toHaveLength(1);
    expect(bySearch.body.data.items[0].id).toBe(createdLeadId);
    expect(bySearch.body.data.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 1,
      totalPages: 1,
    });
    expect(bySearch.body.data.items[0].passwordHash).toBeUndefined();
    expect(bySearch.body.data.items[0].tokenEpoch).toBeUndefined();

    const byStatus = await request(app.getHttpServer())
      .get(`/api/v1/members?status=REGISTERED&branchId=${branchA1}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .expect(200);

    expect(byStatus.body.data.items).toHaveLength(1);
    expect(byStatus.body.data.items[0].id).toBe(createdMemberId);
  });

  it('enforces cross-tenant IDOR protection and returns registration history on detail', async () => {
    // Gym B owner cannot view or edit Gym A member
    await request(app.getHttpServer())
      .get(`/api/v1/members/${createdLeadId}`)
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/members/${createdLeadId}`)
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .send({ fullName: 'Cross Tenant Attack' })
      .expect(404);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/members/${createdLeadId}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .expect(200);

    expect(detail.body.data.registrationHistory.length).toBeGreaterThanOrEqual(1);
    expect(detail.body.data.registrationHistory[0].action).toBe('MEMBER_LEAD_CREATED');
  });

  it('enforces protected fields, lead-to-onboarding DOB gate, and invalid status transitions', async () => {
    // Protected field memberCode rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/members/${createdLeadId}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ memberCode: 'HACK-001' })
      .expect(400);

    // Lead -> ONBOARDING without DOB rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/members/${createdLeadId}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ status: 'ONBOARDING' })
      .expect(400);

    // Direct transition to ACTIVE rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/members/${createdLeadId}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ status: 'ACTIVE', dob: '1994-03-20' })
      .expect(400);

    // Lead -> ONBOARDING with adult DOB succeeds & preserves memberCode
    const converted = await request(app.getHttpServer())
      .patch(`/api/v1/members/${createdLeadId}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ status: 'ONBOARDING', dob: '1994-03-20', fullName: 'Aarav Onboarded' })
      .expect(200);

    expect(converted.body.data.status).toBe('ONBOARDING');
    expect(converted.body.data.memberCode).toBe(createdLeadCode);

    const logs = await runWithTenantContext(appPrisma as unknown as PrismaService, gymA, (tx) =>
      tx.auditLog.findMany({
        where: { gymId: gymA, targetId: createdLeadId },
        orderBy: { createdAt: 'asc' },
      }),
    );
    expect(logs.map((l) => l.action)).toEqual(['MEMBER_LEAD_CREATED', 'MEMBER_PROFILE_UPDATED']);
  });
});
