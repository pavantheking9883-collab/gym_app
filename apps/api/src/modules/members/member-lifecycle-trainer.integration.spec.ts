import { ValidationPipe, VersioningType, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaClient, generateUuidV7, runWithTenantContext } from '@gym/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CorrelationAndEnvelopeInterceptor } from '../../common/interceptors/correlation-envelope.interceptor';
import type { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';
import { AccountSecurityService } from '../identity/account-security.service';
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
import { TrainersController } from './trainers.controller';

describe('M2-C4 Member Lifecycle & Trainer Assignment (Live PG + Redis)', () => {
  let app: INestApplication;
  let migratorPrisma: PrismaClient;
  let appPrisma: PrismaClient;
  let jwtTokenService: JwtTokenService;
  let accountSecurity: AccountSecurityService;

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();

  const ownerA = generateUuidV7();
  const adminA = generateUuidV7();
  const staffA = generateUuidV7();
  const trainerUserA1 = generateUuidV7();
  const trainerUserA2 = generateUuidV7();
  const trainerUserAInactive = generateUuidV7();
  const memberUserA1 = generateUuidV7();
  const memberUserA2 = generateUuidV7();
  const memberUserLeadA = generateUuidV7();
  const ownerB = generateUuidV7();
  const trainerUserB1 = generateUuidV7();

  const trainerProfileA1 = generateUuidV7();
  const trainerProfileA2 = generateUuidV7();
  const trainerProfileAInactive = generateUuidV7();
  const trainerProfileB1 = generateUuidV7();

  const memberProfileA1 = generateUuidV7();
  const memberProfileA2 = generateUuidV7();
  const memberProfileLeadA = generateUuidV7();

  const sidOwnerA = generateUuidV7();
  const sidAdminA = generateUuidV7();
  const sidStaffA = generateUuidV7();
  const sidTrainerA1 = generateUuidV7();
  const sidTrainerA2 = generateUuidV7();
  const sidMemberA1 = generateUuidV7();
  const sidOwnerB = generateUuidV7();

  let tokenOwnerA: string;
  let tokenAdminA: string;
  let tokenStaffA: string;
  let tokenTrainerA1: string;
  let tokenTrainerA2: string;
  let tokenMemberA1: string;
  let tokenOwnerB: string;

  beforeAll(async () => {
    const migratorUrl = process.env.DIRECT_MIGRATION_URL!;
    const appUrl = process.env.DATABASE_URL!;

    migratorPrisma = new PrismaClient({ datasources: { db: { url: migratorUrl } } });
    appPrisma = new PrismaClient({ datasources: { db: { url: appUrl } } });
    await migratorPrisma.$connect();
    await appPrisma.$connect();

    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'M2-C4 Gym A', slug: `m2c4-gym-a-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'M2-C4 Gym B', slug: `m2c4-gym-b-${gymB.slice(0, 8)}` },
      ],
    });

    const roles = await migratorPrisma.role.findMany({
      where: { code: { in: ['GYM_OWNER', 'GYM_ADMIN', 'STAFF', 'TRAINER', 'MEMBER'] } },
      select: { id: true, code: true },
    });
    const roleMap = new Map(roles.map((r) => [r.code, r.id]));

    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.gymMemberCodeSequence.create({
        data: { gymId: gymA, prefix: 'TFC', lastSequence: 10 },
      });

      const gymAUsers = [
        { id: ownerA, phone: '+919911001001', role: 'GYM_OWNER', sid: sidOwnerA, active: true },
        { id: adminA, phone: '+919911001002', role: 'GYM_ADMIN', sid: sidAdminA, active: true },
        { id: staffA, phone: '+919911001003', role: 'STAFF', sid: sidStaffA, active: true },
        {
          id: trainerUserA1,
          phone: '+919911001004',
          role: 'TRAINER',
          sid: sidTrainerA1,
          active: true,
        },
        {
          id: trainerUserA2,
          phone: '+919911001005',
          role: 'TRAINER',
          sid: sidTrainerA2,
          active: true,
        },
        {
          id: trainerUserAInactive,
          phone: '+919911001006',
          role: 'TRAINER',
          sid: generateUuidV7(),
          active: true,
        },
        {
          id: memberUserA1,
          phone: '+919911001007',
          role: 'MEMBER',
          sid: sidMemberA1,
          active: true,
        },
        {
          id: memberUserA2,
          phone: '+919911001008',
          role: 'MEMBER',
          sid: generateUuidV7(),
          active: true,
        },
        {
          id: memberUserLeadA,
          phone: '+919911001009',
          role: 'MEMBER',
          sid: generateUuidV7(),
          active: true,
        },
      ] as const;

      for (const u of gymAUsers) {
        await tx.user.create({
          data: {
            id: u.id,
            gymId: gymA,
            phone: u.phone,
            isActive: u.active,
            mfaRequired: u.role !== 'MEMBER',
            mfaEnabled: u.role !== 'MEMBER',
          },
        });
        await tx.userRole.create({
          data: { id: generateUuidV7(), gymId: gymA, userId: u.id, roleId: roleMap.get(u.role)! },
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

      await tx.trainerProfile.createMany({
        data: [
          {
            id: trainerProfileA1,
            gymId: gymA,
            userId: trainerUserA1,
            fullName: 'Coach Arjun',
            specializations: ['Strength'],
            isAcceptingClients: true,
          },
          {
            id: trainerProfileA2,
            gymId: gymA,
            userId: trainerUserA2,
            fullName: 'Coach Meera',
            specializations: ['Mobility'],
            isAcceptingClients: true,
          },
          {
            id: trainerProfileAInactive,
            gymId: gymA,
            userId: trainerUserAInactive,
            fullName: 'Coach Inactive',
            specializations: ['Cardio'],
            isAcceptingClients: false,
          },
        ],
      });

      await tx.memberProfile.createMany({
        data: [
          {
            id: memberProfileA1,
            gymId: gymA,
            userId: memberUserA1,
            memberCode: 'TFC-0001',
            fullName: 'Active Member One',
            status: 'ACTIVE',
            dob: new Date(Date.UTC(1995, 4, 15)),
          },
          {
            id: memberProfileA2,
            gymId: gymA,
            userId: memberUserA2,
            memberCode: 'TFC-0002',
            fullName: 'Onboarding Member Two',
            status: 'ONBOARDING',
            dob: new Date(Date.UTC(1994, 2, 10)),
          },
          {
            id: memberProfileLeadA,
            gymId: gymA,
            userId: memberUserLeadA,
            memberCode: 'TFC-0003',
            fullName: 'Lead Member Three',
            status: 'LEAD',
          },
        ],
      });
    });

    await runWithTenantContext(migratorPrisma, gymB, async (tx) => {
      await tx.gymMemberCodeSequence.create({
        data: { gymId: gymB, prefix: 'GYMB', lastSequence: 1 },
      });
      await tx.user.createMany({
        data: [
          {
            id: ownerB,
            gymId: gymB,
            phone: '+919911002001',
            isActive: true,
            mfaRequired: true,
            mfaEnabled: true,
          },
          {
            id: trainerUserB1,
            gymId: gymB,
            phone: '+919911002002',
            isActive: true,
            mfaRequired: true,
            mfaEnabled: true,
          },
        ],
      });
      await tx.userRole.createMany({
        data: [
          { id: generateUuidV7(), gymId: gymB, userId: ownerB, roleId: roleMap.get('GYM_OWNER')! },
          {
            id: generateUuidV7(),
            gymId: gymB,
            userId: trainerUserB1,
            roleId: roleMap.get('TRAINER')!,
          },
        ],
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
      await tx.trainerProfile.create({
        data: {
          id: trainerProfileB1,
          gymId: gymB,
          userId: trainerUserB1,
          fullName: 'Gym B Trainer',
          specializations: ['HIIT'],
          isAcceptingClients: true,
        },
      });
    });

    const configService = new ConfigService({
      ...process.env,
      JWT_ISSUER: process.env.JWT_ISSUER ?? 'gym-platform-test',
      JWT_AUDIENCE: process.env.JWT_AUDIENCE ?? 'gym-platform-api-test',
      JWT_ACTIVE_KID: process.env.JWT_ACTIVE_KID ?? 'test-kid-1',
    });
    const redisService = new RedisService(configService);
    jwtTokenService = new JwtTokenService(configService);
    const prismaService = appPrisma as unknown as PrismaService;
    const reflector = new Reflector();
    const rbacAuth = new RbacAuthorizationService(prismaService);
    accountSecurity = new AccountSecurityService(prismaService, redisService);
    const memberCodeAllocation = new MemberCodeAllocationService(prismaService);
    const membersService = new MembersService(prismaService, memberCodeAllocation);
    const membersAdminService = new MembersAdminService(
      prismaService,
      memberCodeAllocation,
      membersService,
    );
    const memberLifecycleService = new MemberLifecycleService(prismaService, accountSecurity);
    const trainerAssignmentsService = new TrainerAssignmentsService(prismaService);

    const jwtAuthGuard = new JwtAuthGuard(jwtTokenService, redisService, prismaService, reflector);
    const mfaGuard = new MfaGuard(reflector);
    const permissionsGuard = new PermissionsGuard(reflector, rbacAuth);

    const moduleRef = await Test.createTestingModule({
      controllers: [MembersSelfController, MembersAdminController, TrainersController],
      providers: [
        { provide: MembersService, useValue: membersService },
        { provide: MembersAdminService, useValue: membersAdminService },
        { provide: MemberLifecycleService, useValue: memberLifecycleService },
        { provide: TrainerAssignmentsService, useValue: trainerAssignmentsService },
        { provide: AccountSecurityService, useValue: accountSecurity },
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
    tokenAdminA = jwtTokenService.issueAccessToken({
      userId: adminA,
      gymId: gymA,
      roles: ['GYM_ADMIN'],
      authLevel: 'FULL',
      sid: sidAdminA,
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
    tokenTrainerA1 = jwtTokenService.issueAccessToken({
      userId: trainerUserA1,
      gymId: gymA,
      roles: ['TRAINER'],
      authLevel: 'FULL',
      sid: sidTrainerA1,
      ver: 1,
    }).accessToken;
    tokenTrainerA2 = jwtTokenService.issueAccessToken({
      userId: trainerUserA2,
      gymId: gymA,
      roles: ['TRAINER'],
      authLevel: 'FULL',
      sid: sidTrainerA2,
      ver: 1,
    }).accessToken;
    tokenMemberA1 = jwtTokenService.issueAccessToken({
      userId: memberUserA1,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      sid: sidMemberA1,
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

  it('enforces RBAC and cross-tenant IDOR on lifecycle endpoints', async () => {
    for (const badToken of [tokenAdminA, tokenStaffA, tokenTrainerA1, tokenMemberA1]) {
      await request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/suspend`)
        .set('Authorization', `Bearer ${badToken}`)
        .send({ reason: 'Unauthorized attempt' })
        .expect(403);
    }

    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/suspend`)
      .set('Authorization', `Bearer ${tokenOwnerB}`)
      .send({ reason: 'Cross tenant attempt' })
      .expect(404);
  });

  it('suspends, invalidates sessions/tokens, rejects repeated suspend, and reactivates back to ACTIVE', async () => {
    // Member can access /members/me before suspension
    await request(app.getHttpServer())
      .get('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenMemberA1}`)
      .expect(200);

    const suspendRes = await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/suspend`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Policy violation review' })
      .expect(200);

    expect(suspendRes.body.data.status).toBe('SUSPENDED');

    // Old member JWT is rejected immediately due to tokenEpoch/session revocation
    await request(app.getHttpServer())
      .get('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenMemberA1}`)
      .expect(401);

    // Refresh token is revoked in PG
    const rt = await runWithTenantContext(appPrisma as unknown as PrismaService, gymA, (tx) =>
      tx.refreshToken.findUnique({ where: { id: sidMemberA1 }, select: { revokedAt: true } }),
    );
    expect(rt?.revokedAt).not.toBeNull();

    // Repeated suspend rejected
    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/suspend`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Repeated suspend' })
      .expect(400);

    // Reactivate restores ACTIVE (since previousStatus was ACTIVE) and does not restore old JWT
    const reactivateRes = await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/reactivate`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Review cleared' })
      .expect(200);

    expect(reactivateRes.body.data.status).toBe('ACTIVE');

    // Old token (ver=1) remains invalid because tokenEpoch was incremented to 2
    await request(app.getHttpServer())
      .get('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenMemberA1}`)
      .expect(401);
  });

  it('deactivates ONBOARDING member, rejects repeated deactivate, and reactivates to ONBOARDING (never ACTIVE)', async () => {
    const deactRes = await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA2}/deactivate`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Member requested pause' })
      .expect(200);

    expect(deactRes.body.data.status).toBe('INACTIVE');

    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA2}/deactivate`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Repeated deactivate' })
      .expect(400);

    // Lead cannot be suspended or deactivated
    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileLeadA}/suspend`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Invalid lead suspend' })
      .expect(400);

    const reactRes = await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA2}/reactivate`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Member returned' })
      .expect(200);

    expect(reactRes.body.data.status).toBe('ONBOARDING');
  });

  it('handles concurrent lifecycle requests without inconsistent state', async () => {
    const results = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/suspend`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ reason: 'Concurrent test A' }),
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/suspend`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ reason: 'Concurrent test B' }),
    ]);

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 400]);

    // Reactivate back to ACTIVE for subsequent tests
    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/reactivate`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Restore after concurrent test' })
      .expect(200);
  });

  it('reconciles pending redis_sync_outbox entries idempotently', async () => {
    const outboxId = generateUuidV7();
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.redisSyncOutbox.create({
        data: {
          id: outboxId,
          gymId: gymA,
          userId: memberUserA1,
          targetEpoch: 5,
          familyIds: [sidMemberA1],
          idempotencyKey: `test-reconcile-${outboxId}`,
          status: 'PENDING',
          attempts: 0,
        },
      }),
    );

    const ok1 = await accountSecurity.reconcilePendingOutbox(gymA, outboxId);
    const ok2 = await accountSecurity.reconcilePendingOutbox(gymA, outboxId);
    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
  });

  it('enforces trainer assignment rules, concurrency, reassignment history, revocation, and strict trainer isolation', async () => {
    // Unauthorized roles cannot assign
    for (const badToken of [tokenStaffA, tokenTrainerA1]) {
      await request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/trainer-assignments`)
        .set('Authorization', `Bearer ${badToken}`)
        .send({ trainerId: trainerProfileA1 })
        .expect(403);
    }

    // Inactive trainer and cross-gym trainer rejected
    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/trainer-assignments`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ trainerId: trainerProfileAInactive })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/trainer-assignments`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ trainerId: trainerProfileB1 })
      .expect(400);

    // Valid assignment by GYM_ADMIN
    const assign1 = await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/trainer-assignments`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ trainerId: trainerProfileA1 })
      .expect(201);

    const assignmentId1 = assign1.body.data.id;
    expect(assign1.body.data.isActive).toBe(true);

    // Duplicate assignment to same trainer rejected (409)
    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/trainer-assignments`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .send({ trainerId: trainerProfileA1 })
      .expect(409);

    // Trainer A1 sees member A1; Trainer A2 sees empty list
    const t1Members = await request(app.getHttpServer())
      .get('/api/v1/trainers/me/members')
      .set('Authorization', `Bearer ${tokenTrainerA1}`)
      .expect(200);
    expect(t1Members.body.data).toHaveLength(1);
    expect(t1Members.body.data[0].memberId).toBe(memberProfileA1);

    const t2Members = await request(app.getHttpServer())
      .get('/api/v1/trainers/me/members')
      .set('Authorization', `Bearer ${tokenTrainerA2}`)
      .expect(200);
    expect(t2Members.body.data).toHaveLength(0);

    // Reassignment to Trainer A2 deactivates A1 assignment, preserves history, and updates isolation
    const assign2 = await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/trainer-assignments`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ trainerId: trainerProfileA2 })
      .expect(201);

    const assignmentId2 = assign2.body.data.id;
    expect(assignmentId2).not.toBe(assignmentId1);

    const t1AfterReassign = await request(app.getHttpServer())
      .get('/api/v1/trainers/me/members')
      .set('Authorization', `Bearer ${tokenTrainerA1}`)
      .expect(200);
    expect(t1AfterReassign.body.data).toHaveLength(0);

    const t2AfterReassign = await request(app.getHttpServer())
      .get('/api/v1/trainers/me/members')
      .set('Authorization', `Bearer ${tokenTrainerA2}`)
      .expect(200);
    expect(t2AfterReassign.body.data).toHaveLength(1);

    // Revocation preserves history and removes trainer access immediately
    await request(app.getHttpServer())
      .delete(`/api/v1/members/${memberProfileA1}/trainer-assignments/${assignmentId2}`)
      .set('Authorization', `Bearer ${tokenAdminA}`)
      .expect(200);

    const t2AfterRevoke = await request(app.getHttpServer())
      .get('/api/v1/trainers/me/members')
      .set('Authorization', `Bearer ${tokenTrainerA2}`)
      .expect(200);
    expect(t2AfterRevoke.body.data).toHaveLength(0);

    // Detail view preserves both historical assignments
    const detail = await request(app.getHttpServer())
      .get(`/api/v1/members/${memberProfileA1}`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .expect(200);
    expect(detail.body.data.trainerAssignments).toHaveLength(2);
    expect(
      detail.body.data.trainerAssignments.every((a: { isActive: boolean }) => !a.isActive),
    ).toBe(true);

    // Concurrent assignment attempts for member A2: only 1 active assignment exists
    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA2}/trainer-assignments`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ trainerId: trainerProfileA1 }),
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA2}/trainer-assignments`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ trainerId: trainerProfileA2 }),
    ]);

    const activeCount = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      (tx) =>
        tx.trainerAssignment.count({
          where: { gymId: gymA, memberId: memberProfileA2, isActive: true },
        }),
    );
    expect(activeCount).toBe(1);
  });

  it('keeps User and MemberProfile consistent under concurrent suspend+deactivate and suspend+reactivate', async () => {
    // Concurrent suspend + deactivate on ACTIVE memberProfileA1
    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/suspend`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ reason: 'Concurrent suspend' }),
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/deactivate`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ reason: 'Concurrent deactivate' }),
    ]);

    const stateAfter1 = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      async (tx) => {
        const m = await tx.memberProfile.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberProfileA1 } },
          select: { status: true },
        });
        const u = await tx.user.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberUserA1 } },
          select: { isActive: true, suspendedAt: true },
        });
        return { m, u };
      },
    );

    if (stateAfter1.m?.status === 'SUSPENDED') {
      expect(stateAfter1.u?.suspendedAt).not.toBeNull();
    } else if (stateAfter1.m?.status === 'INACTIVE') {
      expect(stateAfter1.u?.isActive).toBe(false);
    } else {
      throw new Error(`Unexpected status: ${stateAfter1.m?.status}`);
    }

    // Restore to ACTIVE, then test concurrent suspend + reactivate
    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/reactivate`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Restore before suspend+reactivate race' })
      .expect(200);

    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/suspend`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ reason: 'Race suspend' }),
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/reactivate`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ reason: 'Race reactivate' }),
    ]);

    const stateAfter2 = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      async (tx) => {
        const m = await tx.memberProfile.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberProfileA1 } },
          select: { status: true },
        });
        const u = await tx.user.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberUserA1 } },
          select: { isActive: true, suspendedAt: true },
        });
        return { m, u };
      },
    );

    if (stateAfter2.m?.status === 'SUSPENDED') {
      expect(stateAfter2.u?.suspendedAt).not.toBeNull();
    } else {
      expect(stateAfter2.m?.status).toBe('ACTIVE');
      expect(stateAfter2.u?.suspendedAt).toBeNull();
      expect(stateAfter2.u?.isActive).toBe(true);
    }

    if (stateAfter2.m?.status === 'SUSPENDED') {
      await request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA1}/reactivate`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ reason: 'Cleanup after race' })
        .expect(200);
    }
  });

  it('rolls back User, tokenEpoch, and AUTH_ACCOUNT audit events if MemberProfile update or audit insertion fails', async () => {
    const before = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      async (tx) => {
        const u = await tx.user.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberUserA1 } },
          select: { tokenEpoch: true, suspendedAt: true },
        });
        const m = await tx.memberProfile.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberProfileA1 } },
          select: { status: true },
        });
        const authLogs = await tx.auditLog.count({
          where: { gymId: gymA, targetId: memberUserA1, action: 'AUTH_ACCOUNT_SUSPENDED' },
        });
        return { u, m, authLogs };
      },
    );

    const lifecycleSvc = app.get(MemberLifecycleService);
    const spy = vi
      .spyOn(
        lifecycleSvc as unknown as { applyMemberStatusUpdateInTx: () => Promise<never> },
        'applyMemberStatusUpdateInTx',
      )
      .mockRejectedValueOnce(new Error('Simulated failure during MemberProfile/audit update'));

    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/suspend`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Rollback verification' })
      .expect(500);

    spy.mockRestore();

    const after = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      async (tx) => {
        const u = await tx.user.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberUserA1 } },
          select: { tokenEpoch: true, suspendedAt: true },
        });
        const m = await tx.memberProfile.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberProfileA1 } },
          select: { status: true },
        });
        const authLogs = await tx.auditLog.count({
          where: { gymId: gymA, targetId: memberUserA1, action: 'AUTH_ACCOUNT_SUSPENDED' },
        });
        return { u, m, authLogs };
      },
    );

    expect(after.u?.tokenEpoch).toBe(before.u?.tokenEpoch);
    expect(after.u?.suspendedAt).toBeNull();
    expect(after.m?.status).toBe(before.m?.status);
    expect(after.authLogs).toBe(before.authLogs);
  });

  it('prevents duplicate TRAINER_UNASSIGNED events under concurrent revoke and revoke+reassign', async () => {
    const activeA2 = await runWithTenantContext(appPrisma as unknown as PrismaService, gymA, (tx) =>
      tx.trainerAssignment.findFirst({
        where: { gymId: gymA, memberId: memberProfileA2, isActive: true },
        select: { id: true, trainerId: true },
      }),
    );
    expect(activeA2).not.toBeNull();

    // Concurrent duplicate revoke on the same assignmentId
    const dupRevokeRes = await Promise.all([
      request(app.getHttpServer())
        .delete(`/api/v1/members/${memberProfileA2}/trainer-assignments/${activeA2!.id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`),
      request(app.getHttpServer())
        .delete(`/api/v1/members/${memberProfileA2}/trainer-assignments/${activeA2!.id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`),
    ]);
    expect(dupRevokeRes.map((r) => r.status).sort()).toEqual([200, 400]);

    const unassignedLogsForId = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      (tx) =>
        tx.auditLog.count({
          where: {
            gymId: gymA,
            targetType: 'trainer_assignment',
            targetId: activeA2!.id,
            action: 'TRAINER_UNASSIGNED',
          },
        }),
    );
    expect(unassignedLogsForId).toBe(1);

    // Assign fresh trainer to memberProfileA2, then race revoke vs reassign
    const freshAssign = await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA2}/trainer-assignments`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ trainerId: trainerProfileA1 })
      .expect(201);
    const freshId = freshAssign.body.data.id as string;

    await Promise.all([
      request(app.getHttpServer())
        .delete(`/api/v1/members/${memberProfileA2}/trainer-assignments/${freshId}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`),
      request(app.getHttpServer())
        .post(`/api/v1/members/${memberProfileA2}/trainer-assignments`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({ trainerId: trainerProfileA2 }),
    ]);

    const [activeAfterRace, unassignedLogsFresh] = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      async (tx) => [
        await tx.trainerAssignment.count({
          where: { gymId: gymA, memberId: memberProfileA2, isActive: true },
        }),
        await tx.auditLog.count({
          where: {
            gymId: gymA,
            targetType: 'trainer_assignment',
            targetId: freshId,
            action: 'TRAINER_UNASSIGNED',
          },
        }),
      ],
    );
    expect(activeAfterRace).toBe(1);
    expect(unassignedLogsFresh).toBe(1);
  });

  it('commits consistent User+MemberProfile+outbox on Redis failure during suspend and reconciles cleanly', async () => {
    const redisSvc = app.get(RedisService);
    const client = redisSvc.getClient();
    const pipelineSpy = vi.spyOn(client, 'pipeline').mockImplementationOnce(() => {
      throw new Error('Simulated Redis pipeline outage');
    });
    const delSpy = vi.spyOn(client, 'del').mockRejectedValueOnce(new Error('Simulated DEL outage'));

    await request(app.getHttpServer())
      .post(`/api/v1/members/${memberProfileA1}/suspend`)
      .set('Authorization', `Bearer ${tokenOwnerA}`)
      .send({ reason: 'Redis outage test' })
      .expect(503);

    pipelineSpy.mockRestore();
    delSpy.mockRestore();

    const state = await runWithTenantContext(
      appPrisma as unknown as PrismaService,
      gymA,
      async (tx) => {
        const m = await tx.memberProfile.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberProfileA1 } },
          select: { status: true },
        });
        const u = await tx.user.findUnique({
          where: { gymId_id: { gymId: gymA, id: memberUserA1 } },
          select: { suspendedAt: true, tokenEpoch: true },
        });
        const outbox = await tx.redisSyncOutbox.findFirst({
          where: { gymId: gymA, userId: memberUserA1, status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
          select: { id: true, status: true },
        });
        return { m, u, outbox };
      },
    );

    expect(state.m?.status).toBe('SUSPENDED');
    expect(state.u?.suspendedAt).not.toBeNull();
    expect(state.outbox).not.toBeNull();

    const reconciled = await accountSecurity.reconcilePendingOutbox(gymA, state.outbox!.id);
    expect(reconciled).toBe(true);
  });
});
