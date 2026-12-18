import { describe, expect, it } from 'vitest';
import { DEFAULT_JOB_OPTIONS, parseTenantJobPayload } from './queue-conventions.js';

describe('@gym/worker queue conventions', () => {
  it('enforces valid UUID gymId and idempotencyKey on tenant jobs', () => {
    const valid = parseTenantJobPayload({
      gymId: '01950000-0000-7000-8000-000000000001',
      idempotencyKey: 'smoke-1',
    });
    expect(valid.gymId).toBe('01950000-0000-7000-8000-000000000001');

    expect(() => parseTenantJobPayload({ gymId: 'not-a-uuid', idempotencyKey: 'x' })).toThrow();
    expect(() => parseTenantJobPayload({ idempotencyKey: 'x' })).toThrow();
  });

  it('retains failed jobs for dead-letter observability', () => {
    expect(DEFAULT_JOB_OPTIONS.removeOnFail).toBe(false);
    expect(DEFAULT_JOB_OPTIONS.attempts).toBe(5);
  });
});
