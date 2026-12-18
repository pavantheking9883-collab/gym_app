import type { JobsOptions } from 'bullmq';
import { z } from 'zod';

export const INFRA_SMOKE_QUEUE = 'infra-smoke';
export const REDIS_EPOCH_RECONCILE_QUEUE = 'redis-epoch-reconcile';

/**
 * Every tenant-specific background job MUST carry a validated UUID gymId
 * and an idempotencyKey so workers can establish transaction-scoped RLS context.
 */
export const tenantJobPayloadSchema = z.object({
  gymId: z.string().uuid(),
  idempotencyKey: z.string().min(1).max(128),
  correlationId: z.string().min(1).optional(),
});

export const redisEpochReconcilePayloadSchema = tenantJobPayloadSchema.extend({
  userId: z.string().uuid(),
  targetEpoch: z.number().int().min(1),
  familyIds: z.array(z.string().uuid()).default([]),
});

export type RedisEpochReconcilePayload = z.infer<typeof redisEpochReconcilePayloadSchema>;

export type TenantJobPayload = z.infer<typeof tenantJobPayloadSchema>;

export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
  removeOnComplete: {
    age: 3600,
    count: 1000,
  },
  // Keep failed jobs visible for dead-letter inspection & alerting
  removeOnFail: false,
};

export function parseTenantJobPayload(raw: unknown): TenantJobPayload {
  return tenantJobPayloadSchema.parse(raw);
}
