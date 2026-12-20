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
import { MembersSelfController } from './members-self.controller';
import { MembersService } from './members.service';

describe('M2-C1 Member Code Allocation, Onboarding & Self-Profile (Live PG + Redis)', () => {
  let app: INestApplication;
  let migratorPrisma: PrismaClient;
  let appPrisma: PrismaClient;
  let jwtTokenService: JwtTokenService;
  let memberCodeAllocation: MemberCodeAllocationService;

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const ownerUserA = generateUuidV7();
  const memberUserA1 = generateUuidV7();
  const memberUserA2 = generateUuidV7();
  const memberUserA3 = generateUuidV7();
  const memberUserB1 = generateUuidV7();
  const concurrentUsersA = Array.from({ length: 6 }, () => generateUuidV7());

  const sidA1 = generateUuidV7();
  const sidA2 = generateUuidV7();
  const sidA3 = generateUuidV7();
  const sidB1 = generateUuidV7();
  const concurrentSidsA = concurrentUsersA.map(() => generateUuidV7());

  let tokenA1: string;
  let tokenA2: string;
  let tokenA3: string;
  let tokenB1: string;
  let concurrentTokensA: string[];

  beforeAll(async () => {
    migratorPrisma = new PrismaClient({
      datasources: { db: { url: process.env.DIRECT_MIGRATION_URL } },
    });
    appPrisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    await migratorPrisma.$connect();
    await appPrisma.$connect();

    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'M2-C1 Gym A', slug: `m2c1-gym-a-${gymA.slice(-6)}` },
        { id: gymB, name: 'M2-C1 Gym B', slug: `m2c1-gym-b-${gymB.slice(-6)}` },
      ],
    });

    await runWithTenantContext(
      migratorPrisma,
      gymA,
      (tx) =>
        tx.$executeRaw`
        INSERT INTO "gym_member_code_sequences" ("gym_id", "prefix", "last_sequence")
        VALUES (${gymA}::uuid, 'ABC', 0)
      `,
    );
    await runWithTenantContext(
      migratorPrisma,
      gymB,
      (tx) =>
        tx.$executeRaw`
        INSERT INTO "gym_member_code_sequences" ("gym_id", "prefix", "last_sequence")
        VALUES (${gymB}::uuid, 'BETA', 0)
      `,
    );

    const memberRole = await migratorPrisma.role.findUniqueOrThrow({ where: { code: 'MEMBER' } });
    const ownerRole = await migratorPrisma.role.findUniqueOrThrow({ where: { code: 'GYM_OWNER' } });

    const allUsersA = [
      {
        id: ownerUserA,
        phone: `+9199${Math.floor(10000000 + Math.random() * 89999999)}`,
        roleId: ownerRole.id,
      },
      {
        id: memberUserA1,
        phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`,
        roleId: memberRole.id,
      },
      {
        id: memberUserA2,
        phone: `+9197${Math.floor(10000000 + Math.random() * 89999999)}`,
        roleId: memberRole.id,
      },
      {
        id: memberUserA3,
        phone: `+9196${Math.floor(10000000 + Math.random() * 89999999)}`,
        roleId: memberRole.id,
      },
      ...concurrentUsersA.map((id, idx) => ({
        id,
        phone: `+9195${String(idx)}${Math.floor(1000000 + Math.random() * 8999999)}`,
        roleId: memberRole.id,
      })),
    ];

    const allSidsA = [
      { sid: sidA1, userId: memberUserA1 },
      { sid: sidA2, userId: memberUserA2 },
      { sid: sidA3, userId: memberUserA3 },
      ...concurrentUsersA.map((userId, i) => ({ sid: concurrentSidsA[i]!, userId })),
    ];

    await runWithTenantContext(migratorPrisma, gymA, async (tx) => {
      await tx.user.createMany({
        data: allUsersA.map((u) => ({
          id: u.id,
          gymId: gymA,
          phone: u.phone,
          isActive: true,
          mfaRequired: false,
        })),
      });
      await tx.userRole.createMany({
        data: allUsersA.map((u) => ({
          id: generateUuidV7(),
          gymId: gymA,
          userId: u.id,
          roleId: u.roleId,
        })),
      });
      await tx.refreshToken.createMany({
        data: allSidsA.map((s) => ({
          id: s.sid,
          gymId: gymA,
          userId: s.userId,
          tokenHash: `hash-${s.sid}`,
          familyId: s.sid,
          authLevel: 'FULL',
          expiresAt: new Date(Date.now() + 86_400_000),
        })),
      });
    });

    await runWithTenantContext(migratorPrisma, gymB, async (tx) => {
      await tx.user.create({
        data: {
          id: memberUserB1,
          gymId: gymB,
          phone: `+9194${Math.floor(10000000 + Math.random() * 89999999)}`,
          isActive: true,
          mfaRequired: false,
        },
      });
      await tx.userRole.create({
        data: { id: generateUuidV7(), gymId: gymB, userId: memberUserB1, roleId: memberRole.id },
      });
      await tx.refreshToken.create({
        data: {
          id: sidB1,
          gymId: gymB,
          userId: memberUserB1,
          tokenHash: `hash-${sidB1}`,
          familyId: sidB1,
          authLevel: 'FULL',
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      });
    });

    const configService = new ConfigService({
      NODE_ENV: 'test',
      REDIS_HOST: process.env.REDIS_HOST ?? '127.0.0.1',
      REDIS_PORT: process.env.REDIS_PORT ?? '6379',
      REDIS_PASSWORD: process.env.REDIS_PASSWORD ?? '',
    });
    const redisService = new RedisService(configService);
    const reflector = new Reflector();
    jwtTokenService = new JwtTokenService(configService);
    const prismaService = appPrisma as unknown as PrismaService;
    const rbacAuth = new RbacAuthorizationService(prismaService);
    memberCodeAllocation = new MemberCodeAllocationService(prismaService);
    const membersService = new MembersService(prismaService, memberCodeAllocation);

    const jwtAuthGuard = new JwtAuthGuard(jwtTokenService, redisService, prismaService, reflector);
    const mfaGuard = new MfaGuard(reflector);
    const permissionsGuard = new PermissionsGuard(reflector, rbacAuth);

    const moduleRef = await Test.createTestingModule({
      controllers: [MembersSelfController],
      providers: [
        { provide: MembersService, useValue: membersService },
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

    tokenA1 = jwtTokenService.issueAccessToken({
      userId: memberUserA1,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      sid: sidA1,
      ver: 1,
    }).accessToken;
    tokenA2 = jwtTokenService.issueAccessToken({
      userId: memberUserA2,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      sid: sidA2,
      ver: 1,
    }).accessToken;
    tokenA3 = jwtTokenService.issueAccessToken({
      userId: memberUserA3,
      gymId: gymA,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      sid: sidA3,
      ver: 1,
    }).accessToken;
    tokenB1 = jwtTokenService.issueAccessToken({
      userId: memberUserB1,
      gymId: gymB,
      roles: ['MEMBER'],
      authLevel: 'FULL',
      sid: sidB1,
      ver: 1,
    }).accessToken;
    concurrentTokensA = concurrentUsersA.map(
      (userId, i) =>
        jwtTokenService.issueAccessToken({
          userId,
          gymId: gymA,
          roles: ['MEMBER'],
          authLevel: 'FULL',
          sid: concurrentSidsA[i]!,
          ver: 1,
        }).accessToken,
    );
  });

  afterAll(async () => {
    await app?.close();
    await migratorPrisma?.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await migratorPrisma?.$disconnect();
    await appPrisma?.$disconnect();
  });

  it('completes onboarding with monotonic atomic member codes, preserves immutable codes across prospective prefix changes, and blocks duplicate/invalid onboarding', async () => {
    const server = app.getHttpServer();

    await request(server).get('/api/v1/members/me').expect(401);
    await request(server)
      .get('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenA1}`)
      .expect(404);

    // Under-18 and protected fields rejected
    await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ fullName: 'Minor User', dob: '2014-01-01' })
      .expect(400);

    await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ fullName: 'Spoof Status', dob: '1998-01-01', status: 'ACTIVE' })
      .expect(400);

    await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ fullName: 'Spoof Code', dob: '1998-01-01', memberCode: 'HACK-999999' })
      .expect(400);

    // First registration -> ABC-000001, status ONBOARDING
    const res1 = await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ fullName: 'Member One', dob: '1998-05-10' })
      .expect(201);
    expect(res1.body.data.memberCode).toBe('ABC-000001');
    expect(res1.body.data.status).toBe('ONBOARDING');

    // Duplicate onboarding rejected and does NOT advance sequence
    await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ fullName: 'Member One Again', dob: '1998-05-10' })
      .expect(409);

    // Second registration -> ABC-000002 (monotonic, no gap from rejected duplicate)
    const res2 = await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenA2}`)
      .send({ fullName: 'Member Two', dob: '1997-04-12' })
      .expect(201);
    expect(res2.body.data.memberCode).toBe('ABC-000002');

    // Prospective prefix change to XYZ (DEC-M2-C-03) -> sequence continues at 3, existing codes untouched
    const prefixUpdate = await memberCodeAllocation.updatePrefix({
      gymId: gymA,
      actorUserId: ownerUserA,
      newPrefix: 'XYZ',
      reason: 'Rebranding gym prefix',
    });
    expect(prefixUpdate.previousPrefix).toBe('ABC');
    expect(prefixUpdate.newPrefix).toBe('XYZ');
    expect(prefixUpdate.lastSequence).toBe(2);

    const res3 = await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenA3}`)
      .send({ fullName: 'Member Three', dob: '1996-03-15' })
      .expect(201);
    expect(res3.body.data.memberCode).toBe('XYZ-000003');

    // Verify existing ABC-000001 remained immutable
    const me1 = await request(server)
      .get('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenA1}`)
      .expect(200);
    expect(me1.body.data.memberCode).toBe('ABC-000001');
  });

  it('allocates strictly unique sequential codes under concurrent registrations and supports self-profile PATCH', async () => {
    const server = app.getHttpServer();

    const responses = await Promise.all(
      concurrentTokensA.map((tok, i) =>
        request(server)
          .post('/api/v1/members/onboarding')
          .set('Authorization', `Bearer ${tok}`)
          .send({ fullName: `Concurrent Member ${i}`, dob: '1995-02-20' }),
      ),
    );

    const codes = responses.map((r) => {
      expect(r.status).toBe(201);
      return r.body.data.memberCode as string;
    });
    expect(new Set(codes).size).toBe(6);
    expect(codes.sort()).toEqual([
      'XYZ-000004',
      'XYZ-000005',
      'XYZ-000006',
      'XYZ-000007',
      'XYZ-000008',
      'XYZ-000009',
    ]);

    // Self-profile PATCH updates permitted fields and rejects protected/underage fields
    await request(server)
      .patch('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ status: 'ACTIVE' })
      .expect(400);

    await request(server)
      .patch('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ dob: '2015-01-01' })
      .expect(400);

    const patchRes = await request(server)
      .patch('/api/v1/members/me')
      .set('Authorization', `Bearer ${tokenA1}`)
      .send({ fullName: 'Member One Updated', heightCm: 178.5 })
      .expect(200);
    expect(patchRes.body.data.fullName).toBe('Member One Updated');
    expect(patchRes.body.data.memberCode).toBe('ABC-000001');
  });

  it('enforces PostgreSQL RLS isolation across gyms on both member_profiles and gym_member_code_sequences', async () => {
    const server = app.getHttpServer();

    // Gym B has its own independent sequence starting at BETA-000001
    const resB = await request(server)
      .post('/api/v1/members/onboarding')
      .set('Authorization', `Bearer ${tokenB1}`)
      .send({ fullName: 'Beta Member', dob: '1994-09-09' })
      .expect(201);
    expect(resB.body.data.memberCode).toBe('BETA-000001');

    // Gym A cannot read or update Gym B's sequence row or member profile
    const crossSeqUpdate = await runWithTenantContext(
      appPrisma,
      gymA,
      (tx) =>
        tx.$executeRaw`
        UPDATE "gym_member_code_sequences" SET "prefix" = 'HACK' WHERE "gym_id" = ${gymB}::uuid
      `,
    );
    expect(crossSeqUpdate).toBe(0);

    await expect(appPrisma.memberProfile.findMany()).resolves.toEqual([]);

    const roleRows = await migratorPrisma.$queryRaw<Array<{ rolbypassrls: boolean }>>`
      SELECT rolbypassrls FROM pg_roles WHERE rolname = 'gym_app'
    `;
    expect(roleRows[0]?.rolbypassrls).toBe(false);
  });
});
