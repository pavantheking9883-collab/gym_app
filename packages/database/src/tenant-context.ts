import { randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Generates an RFC 9562 time-ordered UUIDv7 string.
 */
export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = randomBytes(16);
  const timeHex = BigInt(nowMs);

  bytes[0] = Number((timeHex >> 40n) & 0xffn);
  bytes[1] = Number((timeHex >> 32n) & 0xffn);
  bytes[2] = Number((timeHex >> 24n) & 0xffn);
  bytes[3] = Number((timeHex >> 16n) & 0xffn);
  bytes[4] = Number((timeHex >> 8n) & 0xffn);
  bytes[5] = Number(timeHex & 0xffn);

  // Version 7 (0111)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  // Variant 10xx
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Executes a callback inside a PostgreSQL transaction with transaction-scoped
 * `app.current_gym_id` set via `set_config(..., true)` (equivalent to SET LOCAL).
 * Prevents tenant context leakage across pooled connections.
 */
export async function runWithTenantContext<T>(
  prisma: PrismaClient,
  gymId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (!UUID_REGEX.test(gymId)) {
    throw new Error('Invalid gymId UUID for tenant context');
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_gym_id', ${gymId}, true)`;
    return fn(tx);
  });
}
