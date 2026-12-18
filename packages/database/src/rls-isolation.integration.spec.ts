import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { generateUuidV7, runWithTenantContext } from './tenant-context.js';

/**
 * Real PostgreSQL RLS Tenant Isolation Integration Tests (14+ assertions).
 * Exercises live PostgreSQL with `gym_app` (NOBYPASSRLS) and `gym_migrator` roles.
 */
describe('PostgreSQL RLS Tenant Isolation (M1-D + Remediation C)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const probeA = generateUuidV7();
  const probeB = generateUuidV7();
  const auditA = generateUuidV7();
  const auditB = generateUuidV7();

  beforeAll(async () => {
    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'Gym Alpha', slug: `gym-alpha-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'Gym Beta', slug: `gym-beta-${gymB.slice(0, 8)}` },
      ],
    });

    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.tenantIsolationProbe.create({
        data: { id: probeA, gymId: gymA, label: 'secret-A' },
      });
      await tx.auditLog.create({
        data: { id: auditA, gymId: gymA, action: 'PROBE_INIT_A' },
      });
    });

    await runWithTenantContext(appPrisma, gymB, async (tx) => {
      await tx.tenantIsolationProbe.create({
        data: { id: probeB, gymId: gymB, label: 'secret-B' },
      });
      await tx.auditLog.create({
        data: { id: auditB, gymId: gymB, action: 'PROBE_INIT_B' },
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('11. verifies gym_app cannot bypass RLS and has zero privileges on _prisma_migrations', async () => {
    const roles = await migratorPrisma.$queryRaw<
      Array<{ rolname: string; rolbypassrls: boolean; rolsuper: boolean }>
    >`SELECT rolname, rolbypassrls, rolsuper FROM pg_roles WHERE rolname IN ('gym_app', 'gym_migrator')`;

    const appRole = roles.find((r) => r.rolname === 'gym_app');
    const migratorRole = roles.find((r) => r.rolname === 'gym_migrator');
    expect(appRole?.rolbypassrls).toBe(false);
    expect(appRole?.rolsuper).toBe(false);
    expect(migratorRole).toBeDefined();

    const migrationGrants = await migratorPrisma.$queryRaw<Array<{ privilege_type: string }>>`
      SELECT privilege_type
      FROM information_schema.role_table_grants
      WHERE grantee = 'gym_app'
        AND table_schema = 'public'
        AND table_name = '_prisma_migrations'
    `;
    expect(migrationGrants).toHaveLength(0);
  });

  it('5. fails closed when tenant context is missing', async () => {
    const rows = await appPrisma.tenantIsolationProbe.findMany();
    expect(rows).toHaveLength(0);

    await expect(
      appPrisma.tenantIsolationProbe.create({
        data: { id: generateUuidV7(), gymId: gymA, label: 'no-ctx' },
      }),
    ).rejects.toThrow();
  });

  it('6. rejects invalid UUID tenant context', async () => {
    await expect(
      runWithTenantContext(appPrisma, 'not-a-valid-uuid', (tx) =>
        tx.tenantIsolationProbe.findMany(),
      ),
    ).rejects.toThrow(/Invalid gymId UUID/);
  });

  it('1-4. prevents Gym A from SELECT, INSERT, UPDATE, or DELETE on Gym B data', async () => {
    // 1. Cross-gym SELECT
    const readInA = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.tenantIsolationProbe.findMany(),
    );
    expect(readInA.map((r) => r.id)).toEqual([probeA]);

    // 2. Cross-gym INSERT (Gym A context attempting to insert row owned by Gym B)
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.tenantIsolationProbe.create({
          data: { id: generateUuidV7(), gymId: gymB, label: 'cross-tenant-insert' },
        }),
      ),
    ).rejects.toThrow();

    // 3. Cross-gym UPDATE
    const updated = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.tenantIsolationProbe.updateMany({ where: { id: probeB }, data: { label: 'tampered' } }),
    );
    expect(updated.count).toBe(0);

    // 4. Cross-gym DELETE
    const deleted = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.tenantIsolationProbe.deleteMany({ where: { id: probeB } }),
    );
    expect(deleted.count).toBe(0);
  });

  it('7. cleans up tenant context on transaction rollback', async () => {
    const rollbackId = generateUuidV7();
    await expect(
      runWithTenantContext(appPrisma, gymA, async (tx) => {
        await tx.tenantIsolationProbe.create({
          data: { id: rollbackId, gymId: gymA, label: 'will-rollback' },
        });
        throw new Error('Intentional rollback');
      }),
    ).rejects.toThrow('Intentional rollback');

    // Subsequent un-scoped query must still fail closed
    const afterRollback = await appPrisma.tenantIsolationProbe.findMany();
    expect(afterRollback).toHaveLength(0);

    // Rolled-back row must not exist even inside Gym A context
    const inA = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.tenantIsolationProbe.findMany({ where: { id: rollbackId } }),
    );
    expect(inA).toHaveLength(0);
  });

  it('8-10. handles concurrent transactions, pool reuse, and sequential tenant switching', async () => {
    // 8. Concurrent transactions
    const [resA, resB] = await Promise.all([
      runWithTenantContext(appPrisma, gymA, (tx) => tx.tenantIsolationProbe.findMany()),
      runWithTenantContext(appPrisma, gymB, (tx) => tx.tenantIsolationProbe.findMany()),
    ]);
    expect(resA.map((r) => r.id)).toEqual([probeA]);
    expect(resB.map((r) => r.id)).toEqual([probeB]);

    // 10. Sequential tenant switching
    const switchToB = await runWithTenantContext(appPrisma, gymB, (tx) =>
      tx.tenantIsolationProbe.findMany(),
    );
    const switchToA = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.tenantIsolationProbe.findMany(),
    );
    expect(switchToB.map((r) => r.id)).toEqual([probeB]);
    expect(switchToA.map((r) => r.id)).toEqual([probeA]);

    // 9. Pool reuse without context fails closed
    const afterPoolReuse = await appPrisma.tenantIsolationProbe.findMany();
    expect(afterPoolReuse).toHaveLength(0);
  });

  it('12-14. enforces immutable append-only audit_logs (denies UPDATE and DELETE)', async () => {
    // Tenant-scoped read only sees own gym's audit logs
    const logsA = await runWithTenantContext(appPrisma, gymA, (tx) => tx.auditLog.findMany());
    expect(logsA.map((l) => l.id)).toEqual([auditA]);

    // 12. UPDATE denied for gym_app even on own gym's audit log
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.auditLog.updateMany({ where: { id: auditA }, data: { action: 'TAMPERED' } }),
      ),
    ).rejects.toThrow();

    // 13. DELETE denied for gym_app even on own gym's audit log
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.auditLog.deleteMany({ where: { id: auditA } }),
      ),
    ).rejects.toThrow();
  });
});
