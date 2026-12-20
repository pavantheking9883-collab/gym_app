import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { generateUuidV7, runWithTenantContext } from './tenant-context.js';

describe('Registration Approval & Email Activation Schema/RLS (Live PostgreSQL)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();

  beforeAll(async () => {
    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'Reg Gym A', slug: `reg-a-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'Reg Gym B', slug: `reg-b-${gymB.slice(0, 8)}` },
      ],
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('enforces ENABLE + FORCE RLS and isolates registration requests and invitations across tenants', async () => {
    const rls = await migratorPrisma.$queryRawUnsafe<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname IN ('registration_requests','account_activation_invitations')
       ORDER BY c.relname`,
    );
    expect(rls).toHaveLength(2);
    for (const row of rls) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }

    const reqId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.registrationRequest.create({
        data: {
          id: reqId,
          gymId: gymA,
          fullName: 'Alice Pending',
          email: 'alice@example.com',
          phone: '+919700000001',
          requestedRole: 'MEMBER',
          status: 'PENDING_APPROVAL',
        },
      }),
    );

    const gymBReads = await runWithTenantContext(appPrisma, gymB, (tx) =>
      tx.registrationRequest.findMany(),
    );
    expect(gymBReads).toHaveLength(0);

    // Duplicate active email in same gym rejected by partial unique index
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.registrationRequest.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            fullName: 'Alice Duplicate',
            email: 'ALICE@example.com',
            phone: '+919700000002',
            requestedRole: 'MEMBER',
            status: 'PENDING_APPROVAL',
          },
        }),
      ),
    ).rejects.toThrow();

    // At most ONE active invitation per registration request
    const userId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          gymId: gymA,
          loginId: 'GYM-AAAA1111',
          phone: '+919700000001',
          isActive: false,
        },
      });
      await tx.accountActivationInvitation.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          registrationRequestId: reqId,
          userId,
          email: 'alice@example.com',
          loginId: 'GYM-AAAA1111',
          tokenHash: '1'.repeat(64),
          expiresAt: new Date(Date.now() + 86400_000),
        },
      });
    });

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.accountActivationInvitation.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            registrationRequestId: reqId,
            userId,
            email: 'alice@example.com',
            loginId: 'GYM-AAAA1111',
            tokenHash: '2'.repeat(64),
            expiresAt: new Date(Date.now() + 86400_000),
          },
        }),
      ),
    ).rejects.toThrow();
  });
});
