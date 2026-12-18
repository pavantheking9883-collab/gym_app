import { type PrismaClient, runWithTenantContext } from '@gym/database';
import type Redis from 'ioredis';

export const MAX_RECONCILE_ATTEMPTS = 5;
export const TOKEN_EPOCH_TTL_SECONDS = 900;
export const SESSION_REVOKED_TTL_SECONDS = 960;

/**
 * Atomic Lua monotonic token-epoch reconciliation:
 * - Missing key -> SET target with EX ttl, return [1, target, 'INITIALIZED']
 * - Malformed existing value -> fail safely without overwriting, return [0, -1, 'MALFORMED_EXISTING_EPOCH']
 * - target > cur -> SET target with EX ttl, return [1, target, 'ADVANCED']
 * - cur >= target -> preserve cur (never decrease), return [1, cur, 'PRESERVED']
 */
export const RECONCILE_EPOCH_LUA = `
local key = KEYS[1]
local target = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
local curRaw = redis.call('GET', key)
if not curRaw then
  redis.call('SET', key, tostring(target), 'EX', ttl)
  return {1, target, 'INITIALIZED'}
end
local cur = tonumber(curRaw)
if not cur or cur < 1 or math.floor(cur) ~= cur then
  return {0, -1, 'MALFORMED_EXISTING_EPOCH'}
end
if target > cur then
  redis.call('SET', key, tostring(target), 'EX', ttl)
  return {1, target, 'ADVANCED'}
end
return {1, cur, 'PRESERVED'}
`;

export type EpochLuaStatus = 'INITIALIZED' | 'ADVANCED' | 'PRESERVED' | 'MALFORMED_EXISTING_EPOCH';

export async function reconcileEpochAtomically(
  redis: Redis,
  gymId: string,
  userId: string,
  targetEpoch: number,
  familyIds: string[],
): Promise<{ effectiveEpoch: number; outcome: EpochLuaStatus }> {
  const epochKey = `user:token_epoch:${gymId}:${userId}`;
  const rawResult = (await redis.eval(
    RECONCILE_EPOCH_LUA,
    1,
    epochKey,
    String(targetEpoch),
    String(TOKEN_EPOCH_TTL_SECONDS),
  )) as [number, number, EpochLuaStatus];

  if (!Array.isArray(rawResult) || rawResult[0] !== 1) {
    const reason = Array.isArray(rawResult) ? String(rawResult[2]) : 'LUA_INVALID_RESPONSE';
    throw new Error(`Atomic epoch reconciliation rejected: ${reason}`);
  }

  if (familyIds.length > 0) {
    const pipeline = redis.pipeline();
    for (const familyId of familyIds) {
      pipeline.set(`session:revoked:${gymId}:${familyId}`, '1', 'EX', SESSION_REVOKED_TTL_SECONDS);
    }
    const results = await pipeline.exec();
    if (!results || results.some(([err]) => err !== null)) {
      throw new Error('Redis session revocation pipeline partial failure');
    }
  }

  return { effectiveEpoch: Number(rawResult[1]), outcome: rawResult[2] };
}

interface ClaimedOutboxRow {
  id: string;
  gym_id: string;
  user_id: string;
  target_epoch: number;
  family_ids: string[];
  attempts: number;
}

export interface ReconcileStats {
  processed: number;
  reconciled: number;
  failed: number;
  gymErrors: number;
}

export class RedisEpochReconciler {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis: Redis,
    private readonly logger?: {
      info: (obj: Record<string, unknown>, msg: string) => void;
      warn: (obj: Record<string, unknown>, msg: string) => void;
      error: (obj: Record<string, unknown>, msg: string) => void;
    },
  ) {}

  async pollAndReconcileAll(options?: { ignoreBackoff?: boolean }): Promise<ReconcileStats> {
    const gyms = await this.prisma.gym.findMany({ select: { id: true } });
    const totals: ReconcileStats = { processed: 0, reconciled: 0, failed: 0, gymErrors: 0 };

    for (const gym of gyms) {
      try {
        const stats = await this.reconcileGymPending(gym.id, 10, options);
        totals.processed += stats.processed;
        totals.reconciled += stats.reconciled;
        totals.failed += stats.failed;
      } catch (err: unknown) {
        totals.gymErrors += 1;
        this.logger?.error(
          {
            gymId: gym.id,
            err: err instanceof Error ? err.message : 'gym_poll_error',
          },
          'Failed to poll/reconcile gym outbox; continuing remaining gyms',
        );
      }
    }

    return totals;
  }

  async reconcileGymPending(
    gymId: string,
    limit = 10,
    options?: { ignoreBackoff?: boolean },
  ): Promise<Omit<ReconcileStats, 'gymErrors'>> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const ignoreBackoff = Boolean(options?.ignoreBackoff);
      const claimed = ignoreBackoff
        ? await tx.$queryRaw<ClaimedOutboxRow[]>`
            SELECT id, gym_id, user_id, target_epoch, family_ids, attempts
            FROM redis_sync_outbox
            WHERE gym_id = ${gymId}::uuid
              AND status = 'PENDING'
              AND attempts < ${MAX_RECONCILE_ATTEMPTS}
            ORDER BY created_at ASC
            LIMIT ${limit}
            FOR UPDATE SKIP LOCKED
          `
        : await tx.$queryRaw<ClaimedOutboxRow[]>`
            SELECT id, gym_id, user_id, target_epoch, family_ids, attempts
            FROM redis_sync_outbox
            WHERE gym_id = ${gymId}::uuid
              AND status = 'PENDING'
              AND attempts < ${MAX_RECONCILE_ATTEMPTS}
              AND (
                attempts = 0
                OR updated_at <= NOW() - (POWER(2, LEAST(attempts, 4)) * INTERVAL '1 second')
              )
            ORDER BY created_at ASC
            LIMIT ${limit}
            FOR UPDATE SKIP LOCKED
          `;

      const stats = { processed: 0, reconciled: 0, failed: 0 };

      for (const row of claimed) {
        stats.processed += 1;
        const nextAttempts = row.attempts + 1;

        try {
          const { effectiveEpoch, outcome } = await reconcileEpochAtomically(
            this.redis,
            row.gym_id,
            row.user_id,
            row.target_epoch,
            row.family_ids,
          );

          await tx.redisSyncOutbox.update({
            where: { id: row.id },
            data: {
              status: 'RECONCILED',
              attempts: nextAttempts,
              reconciledAt: new Date(),
              lastError: null,
            },
          });

          stats.reconciled += 1;
          this.logger?.info(
            {
              outboxId: row.id,
              gymId: row.gym_id,
              userId: row.user_id,
              effectiveEpoch,
              outcome,
            },
            'Reconciled pending Redis token epoch from PostgreSQL outbox',
          );
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'redis_reconcile_failed';
          const exhausted = nextAttempts >= MAX_RECONCILE_ATTEMPTS;

          await tx.redisSyncOutbox.update({
            where: { id: row.id },
            data: {
              status: exhausted ? 'FAILED' : 'PENDING',
              attempts: nextAttempts,
              lastError: message.slice(0, 500),
            },
          });

          stats.failed += 1;
          this.logger?.warn(
            { outboxId: row.id, gymId: row.gym_id, attempts: nextAttempts, exhausted },
            'Failed to reconcile Redis token epoch outbox row',
          );
        }
      }

      return stats;
    });
  }
}
