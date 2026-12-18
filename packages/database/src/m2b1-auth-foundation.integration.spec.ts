import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { generateUuidV7, runWithTenantContext } from './tenant-context.js';

describe('M2-B1 Auth Foundation Schema, Constraints, Composite FKs & Grants (Live PostgreSQL)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const userA = generateUuidV7();
  const userB = generateUuidV7();
  const familyA = generateUuidV7();
  const familyB = generateUuidV7();
  const tokenA1 = generateUuidV7();
  const tokenA2 = generateUuidV7();
  const tokenB1 = generateUuidV7();

  beforeAll(async () => {
    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'M2B1 Gym Alpha', slug: `m2b1-alpha-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'M2B1 Gym Beta', slug: `m2b1-beta-${gymB.slice(0, 8)}` },
      ],
    });

    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.user.create({
        data: {
          id: userA,
          gymId: gymA,
          phone: '+919111111101',
          phoneVerifiedAt: new Date(),
          tokenEpoch: 1,
        },
      });
      await tx.refreshToken.create({
        data: {
          id: tokenA1,
          gymId: gymA,
          userId: userA,
          tokenHash: `hash-a1-${tokenA1}`,
          familyId: familyA,
          authLevel: 'FULL',
          ipHash: 'iphash-a1',
          expiresAt: new Date(Date.now() + 86400_000),
        },
      });
    });

    await runWithTenantContext(appPrisma, gymB, async (tx) => {
      await tx.user.create({
        data: { id: userB, gymId: gymB, phone: '+919111111102' },
      });
      await tx.refreshToken.create({
        data: {
          id: tokenB1,
          gymId: gymB,
          userId: userB,
          tokenHash: `hash-b1-${tokenB1}`,
          familyId: familyB,
          authLevel: 'MFA_PENDING',
          expiresAt: new Date(Date.now() + 86400_000),
        },
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('enforces User security CHECK constraints (failed_login_attempts >= 0, token_epoch >= 1)', async () => {
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.user.update({
          where: { id: userA },
          data: { failedLoginAttempts: -1 },
        }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.user.update({
          where: { id: userA },
          data: { tokenEpoch: 0 },
        }),
      ),
    ).rejects.toThrow();
  });

  it('enforces RefreshToken soft-revocation only (denies DELETE for gym_app) and composite self-FK', async () => {
    // gym_app cannot DELETE refresh_tokens
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.refreshToken.delete({ where: { id: tokenA1 } }),
      ),
    ).rejects.toThrow();

    // Self-replacement (replacedByTokenId === id) rejected by CHECK constraint
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.refreshToken.update({
          where: { id: tokenA1 },
          data: { replacedByTokenId: tokenA1 },
        }),
      ),
    ).rejects.toThrow();

    // Cross-gym replacement rejected by composite FK (gym_id, replaced_by_token_id)
    await expect(
      migratorPrisma.refreshToken.update({
        where: { id: tokenA1 },
        data: { replacedByTokenId: tokenB1 },
      }),
    ).rejects.toThrow();

    // Valid same-gym rotation link succeeds
    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.refreshToken.create({
        data: {
          id: tokenA2,
          gymId: gymA,
          userId: userA,
          tokenHash: `hash-a2-${tokenA2}`,
          familyId: familyA,
          authLevel: 'FULL',
          expiresAt: new Date(Date.now() + 86400_000),
        },
      });
      await tx.refreshToken.update({
        where: { id: tokenA1 },
        data: { usedAt: new Date(), replacedByTokenId: tokenA2 },
      });
    });

    // No-tenant-context fails closed
    const unscoped = await appPrisma.refreshToken.findMany();
    expect(unscoped).toEqual([]);
  });

  it('enforces UserMfaSecret CHECK constraints and cross-tenant isolation', async () => {
    const mfaId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.userMfaSecret.create({
        data: {
          id: mfaId,
          gymId: gymA,
          userId: userA,
          encryptedSecret: 'enc-v1-ciphertext',
          keyVersion: 1,
          recoveryCodeHashes: ['hash1', 'hash2'],
        },
      }),
    );

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.userMfaSecret.update({
          where: { id: mfaId },
          data: { keyVersion: 0 },
        }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.userMfaSecret.update({
          where: { id: mfaId },
          data: { failedAttempts: -1 },
        }),
      ),
    ).rejects.toThrow();

    // gymB cannot see gymA's MFA secret
    const mfaInB = await runWithTenantContext(appPrisma, gymB, (tx) => tx.userMfaSecret.findMany());
    expect(mfaInB).toEqual([]);
  });
});
