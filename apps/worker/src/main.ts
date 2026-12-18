import { PrismaClient } from '@gym/database';
import { Worker } from 'bullmq';
import Redis from 'ioredis';
import pino from 'pino';
import { validateWorkerEnv } from './env.js';
import {
  INFRA_SMOKE_QUEUE,
  REDIS_EPOCH_RECONCILE_QUEUE,
  parseTenantJobPayload,
  redisEpochReconcilePayloadSchema,
} from './queue-conventions.js';
import { RedisEpochReconciler, reconcileEpochAtomically } from './redis-epoch-reconciler.js';

async function bootstrapWorker(): Promise<void> {
  const env = validateWorkerEnv(process.env);
  const logger = pino({
    level: env.LOG_LEVEL,
    redact: ['password', 'token', 'secret', '*.password'],
  });

  const connection = new Redis({
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD,
    maxRetriesPerRequest: null,
  });

  const worker = new Worker(
    INFRA_SMOKE_QUEUE,
    async (job) => {
      const payload = parseTenantJobPayload(job.data);
      logger.info(
        { jobId: job.id, gymId: payload.gymId, idempotencyKey: payload.idempotencyKey },
        'Processed infrastructure smoke job',
      );
      return { ok: true, processedAt: new Date().toISOString() };
    },
    {
      connection,
      concurrency: 5,
      lockDuration: 30_000,
    },
  );

  const epochReconcileWorker = new Worker(
    REDIS_EPOCH_RECONCILE_QUEUE,
    async (job) => {
      const payload = redisEpochReconcilePayloadSchema.parse(job.data);
      const { effectiveEpoch, outcome } = await reconcileEpochAtomically(
        connection,
        payload.gymId,
        payload.userId,
        payload.targetEpoch,
        payload.familyIds,
      );

      logger.info(
        {
          jobId: job.id,
          gymId: payload.gymId,
          userId: payload.userId,
          effectiveEpoch,
          outcome,
          idempotencyKey: payload.idempotencyKey,
        },
        'Reconciled Redis token epoch and session revocation markers',
      );
      return { ok: true, effectiveEpoch, outcome };
    },
    {
      connection,
      concurrency: 5,
      lockDuration: 30_000,
    },
  );

  let prisma: PrismaClient | null = null;
  let pollTimer: NodeJS.Timeout | null = null;
  let activePoll: Promise<void> | null = null;

  if (env.DATABASE_URL) {
    prisma = new PrismaClient({
      datasources: { db: { url: env.DATABASE_URL } },
    });
    await prisma.$connect();

    const reconciler = new RedisEpochReconciler(prisma, connection, logger);
    const runPoll = (): void => {
      if (activePoll) return;
      activePoll = reconciler
        .pollAndReconcileAll()
        .then(() => undefined)
        .catch((err: unknown) => {
          logger.error(
            { err: err instanceof Error ? err.message : 'poll_error' },
            'PostgreSQL redis_sync_outbox poll failed',
          );
        })
        .finally(() => {
          activePoll = null;
        });
    };

    // Immediate startup poll to recover any PENDING records after crash/restart
    runPoll();
    pollTimer = setInterval(runPoll, env.WORKER_OUTBOX_POLL_MS);
  } else {
    logger.warn('DATABASE_URL not set; PostgreSQL redis_sync_outbox poller disabled');
  }

  worker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, queue: INFRA_SMOKE_QUEUE, err: err.message },
      'Worker job failed (retained in failed set for DLQ inspection)',
    );
  });

  epochReconcileWorker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, queue: REDIS_EPOCH_RECONCILE_QUEUE, err: err.message },
      'Redis epoch reconciliation job failed (retained in failed set for DLQ inspection)',
    );
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down BullMQ worker gracefully...');
    if (pollTimer) clearInterval(pollTimer);
    if (activePoll) await activePoll;
    await worker.close();
    await epochReconcileWorker.close();
    await connection.quit();
    if (prisma) await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  logger.info(
    { queue: INFRA_SMOKE_QUEUE, outboxPollMs: env.WORKER_OUTBOX_POLL_MS },
    'Gym BullMQ Worker started (M1 + M2-B4 outbox reconciler)',
  );
}

void bootstrapWorker();
