import { PrismaClient, generateUuidV7, runWithTenantContext } from '@gym/database';
import Redis from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MAX_RECONCILE_ATTEMPTS,
  RedisEpochReconciler,
  reconcileEpochAtomically,
} from './redis-epoch-reconciler.js';

describe('Worker RedisEpochReconciler (NEW-MED-01, LOW-REC-01, LOW-REC-02 Live PG + Redis)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });
  let redis: Redis;

  const gymId = generateUuidV7();
  const gymBId = generateUuidV7();
  const userId = generateUuidV7();
  const userBId = generateUuidV7();
  const familyId = generateUuidV7();

  beforeAll(async () => {
    await appPrisma.$connect();
    await migratorPrisma.$connect();
    redis = new Redis({
      host: process.env['REDIS_HOST'] ?? '127.0.0.1',
      port: Number(process.env['REDIS_PORT'] ?? 6380),
      password: process.env['REDIS_PASSWORD'] ?? 'gym_redis_dev_password',
    });

    await migratorPrisma.gym.createMany({
      data: [
        {
          id: gymId,
          name: 'Worker Reconcile Gym A',
          slug: `w-rec-a-${gymId.slice(0, 8)}`,
          defaultLocale: 'en',
        },
        {
          id: gymBId,
          name: 'Worker Reconcile Gym B',
          slug: `w-rec-b-${gymBId.slice(0, 8)}`,
          defaultLocale: 'en',
        },
      ],
    });
    await runWithTenantContext(migratorPrisma, gymId, (tx) =>
      tx.user.create({
        data: {
          id: userId,
          gymId,
          phone: '+919500000001',
          email: 'worker-test@gym.test',
          isActive: true,
        },
      }),
    );
    await runWithTenantContext(migratorPrisma, gymBId, (tx) =>
      tx.user.create({
        data: {
          id: userBId,
          gymId: gymBId,
          phone: '+919500000002',
          email: 'worker-test-b@gym.test',
          isActive: true,
        },
      }),
    );
  });

  afterAll(async () => {
    await redis.del(
      `user:token_epoch:${gymId}:${userId}`,
      `user:token_epoch:${gymBId}:${userBId}`,
      `session:revoked:${gymId}:${familyId}`,
    );
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymId, gymBId] } } });
    await redis.quit();
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('automatically polls PENDING outbox rows, skips locked rows across concurrent workers, and marks RECONCILED', async () => {
    const outboxId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymId, (tx) =>
      tx.redisSyncOutbox.create({
        data: {
          id: outboxId,
          gymId,
          userId,
          targetEpoch: 7,
          familyIds: [familyId],
          idempotencyKey: `epoch:${gymId}:${userId}:7`,
          status: 'PENDING',
        },
      }),
    );

    const w1 = new RedisEpochReconciler(appPrisma, redis);
    const w2 = new RedisEpochReconciler(appPrisma, redis);
    const [r1, r2] = await Promise.all([
      w1.reconcileGymPending(gymId, 10, { ignoreBackoff: true }),
      w2.reconcileGymPending(gymId, 10, { ignoreBackoff: true }),
    ]);

    expect(r1.reconciled + r2.reconciled).toBe(1);
    expect(r1.processed + r2.processed).toBe(1);

    const row = await runWithTenantContext(appPrisma, gymId, (tx) =>
      tx.redisSyncOutbox.findUniqueOrThrow({ where: { id: outboxId } }),
    );
    expect(row.status).toBe('RECONCILED');
    expect(row.attempts).toBe(1);
    expect(row.reconciledAt).not.toBeNull();

    expect(await redis.get(`user:token_epoch:${gymId}:${userId}`)).toBe('7');
    expect(await redis.get(`session:revoked:${gymId}:${familyId}`)).toBe('1');
  });

  it('retains PENDING on Redis outage, marks FAILED after MAX_RECONCILE_ATTEMPTS, and recovers on restart', async () => {
    const outboxId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymId, (tx) =>
      tx.redisSyncOutbox.create({
        data: {
          id: outboxId,
          gymId,
          userId,
          targetEpoch: 11,
          familyIds: [],
          idempotencyKey: `epoch:${gymId}:${userId}:11`,
          status: 'PENDING',
        },
      }),
    );

    const brokenRedis = {
      eval: async () => {
        throw new Error('ECONNREFUSED');
      },
    } as unknown as Redis;

    const failingWorker = new RedisEpochReconciler(appPrisma, brokenRedis);
    const fail1 = await failingWorker.reconcileGymPending(gymId, 10, { ignoreBackoff: true });
    expect(fail1.failed).toBe(1);

    const afterFail1 = await runWithTenantContext(appPrisma, gymId, (tx) =>
      tx.redisSyncOutbox.findUniqueOrThrow({ where: { id: outboxId } }),
    );
    expect(afterFail1.status).toBe('PENDING');
    expect(afterFail1.attempts).toBe(1);
    expect(afterFail1.lastError).toContain('ECONNREFUSED');

    // Simulated worker restart with healthy Redis recovers the pending row
    const restartedWorker = new RedisEpochReconciler(appPrisma, redis);
    const rec = await restartedWorker.pollAndReconcileAll({ ignoreBackoff: true });
    expect(rec.reconciled).toBeGreaterThanOrEqual(1);

    const afterRecover = await runWithTenantContext(appPrisma, gymId, (tx) =>
      tx.redisSyncOutbox.findUniqueOrThrow({ where: { id: outboxId } }),
    );
    expect(afterRecover.status).toBe('RECONCILED');
    expect(await redis.get(`user:token_epoch:${gymId}:${userId}`)).toBe('11');

    // Exhausted retries mark row FAILED rather than RECONCILED
    const exhaustedId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymId, (tx) =>
      tx.redisSyncOutbox.create({
        data: {
          id: exhaustedId,
          gymId,
          userId,
          targetEpoch: 12,
          familyIds: [],
          idempotencyKey: `epoch:${gymId}:${userId}:12`,
          status: 'PENDING',
          attempts: MAX_RECONCILE_ATTEMPTS - 1,
        },
      }),
    );
    await failingWorker.reconcileGymPending(gymId, 10, { ignoreBackoff: true });
    const exhaustedRow = await runWithTenantContext(appPrisma, gymId, (tx) =>
      tx.redisSyncOutbox.findUniqueOrThrow({ where: { id: exhaustedId } }),
    );
    expect(exhaustedRow.status).toBe('FAILED');
  });

  it('enforces LOW-REC-01 atomic Lua monotonic epoch, TTL, and malformed-value safety', async () => {
    const epochKey = `user:token_epoch:${gymId}:${userId}`;
    await redis.del(epochKey);

    // 1. Missing key initializes with TTL
    const init = await reconcileEpochAtomically(redis, gymId, userId, 15, []);
    expect(init).toEqual({ effectiveEpoch: 15, outcome: 'INITIALIZED' });
    expect(await redis.ttl(epochKey)).toBeGreaterThan(0);

    // 2. Lower target never overwrites higher existing epoch
    const lower = await reconcileEpochAtomically(redis, gymId, userId, 10, []);
    expect(lower).toEqual({ effectiveEpoch: 15, outcome: 'PRESERVED' });
    expect(await redis.get(epochKey)).toBe('15');

    // 3. Higher target advances epoch
    const higher = await reconcileEpochAtomically(redis, gymId, userId, 20, []);
    expect(higher).toEqual({ effectiveEpoch: 20, outcome: 'ADVANCED' });
    expect(await redis.get(epochKey)).toBe('20');

    // 4. Malformed value fails safely without overwriting or marking RECONCILED
    await redis.set(epochKey, 'corrupt-epoch', 'EX', 60);
    await expect(reconcileEpochAtomically(redis, gymId, userId, 25, [])).rejects.toThrow(
      'MALFORMED_EXISTING_EPOCH',
    );
    expect(await redis.get(epochKey)).toBe('corrupt-epoch');
  });

  it('enforces LOW-REC-02 per-gym polling isolation when one gym fails', async () => {
    const outboxBId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymBId, (tx) =>
      tx.redisSyncOutbox.create({
        data: {
          id: outboxBId,
          gymId: gymBId,
          userId: userBId,
          targetEpoch: 4,
          familyIds: [],
          idempotencyKey: `epoch:${gymBId}:${userBId}:4`,
          status: 'PENDING',
        },
      }),
    );

    const loggedErrors: string[] = [];
    const isolatedReconciler = new RedisEpochReconciler(appPrisma, redis, {
      info: () => {},
      warn: () => {},
      error: (_obj, msg) => loggedErrors.push(msg),
    });

    // Force gymId to throw an unexpected DB/context error while gymBId succeeds
    const origReconcile = isolatedReconciler.reconcileGymPending.bind(isolatedReconciler);
    isolatedReconciler.reconcileGymPending = async (targetGymId, limit, opts) => {
      if (targetGymId === gymId) {
        throw new Error('Simulated gymA transient error');
      }
      return origReconcile(targetGymId, limit, opts);
    };

    const stats = await isolatedReconciler.pollAndReconcileAll({ ignoreBackoff: true });
    expect(stats.gymErrors).toBe(1);
    expect(stats.reconciled).toBeGreaterThanOrEqual(1);
    expect(loggedErrors).toHaveLength(1);

    const rowB = await runWithTenantContext(appPrisma, gymBId, (tx) =>
      tx.redisSyncOutbox.findUniqueOrThrow({ where: { id: outboxBId } }),
    );
    expect(rowB.status).toBe('RECONCILED');
    expect(await redis.get(`user:token_epoch:${gymBId}:${userBId}`)).toBe('4');
  });
});
