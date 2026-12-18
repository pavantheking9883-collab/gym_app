import { describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller';
import type { RedisService } from '../../infra/redis.service';

describe('HealthController', () => {
  it('returns liveness ok independently of Redis', () => {
    const mockRedis = { ping: vi.fn() } as unknown as RedisService;
    const controller = new HealthController(mockRedis);
    const result = controller.getLiveness();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('gym-api');
    expect(mockRedis.ping).not.toHaveBeenCalled();
  });

  it('returns 503 degraded when Redis is down without exposing credentials', async () => {
    const mockRedis = {
      ping: vi.fn().mockResolvedValue({ status: 'down', latencyMs: 5 }),
    } as unknown as RedisService;
    const controller = new HealthController(mockRedis);
    const mockRes = { status: vi.fn() };
    const result = await controller.getReadiness(mockRes as never);

    expect(mockRes.status).toHaveBeenCalledWith(503);
    expect(result.status).toBe('degraded');
    expect(JSON.stringify(result)).not.toContain('PASSWORD');
  });
});
