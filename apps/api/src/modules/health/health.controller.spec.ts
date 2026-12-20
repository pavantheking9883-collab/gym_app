import { describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller';
import type { PrismaService } from '../../infra/prisma.service';
import type { RedisService } from '../../infra/redis.service';

describe('HealthController', () => {
  it('returns liveness ok independently of Redis and PostgreSQL', () => {
    const mockRedis = { ping: vi.fn() } as unknown as RedisService;
    const mockPrisma = { ping: vi.fn() } as unknown as PrismaService;
    const controller = new HealthController(mockRedis, mockPrisma);
    const result = controller.getLiveness();
    expect(result.status).toBe('ok');
    expect(result.service).toBe('gym-api');
    expect(mockRedis.ping).not.toHaveBeenCalled();
    expect(mockPrisma.ping).not.toHaveBeenCalled();
  });

  it('returns ok when both Redis and PostgreSQL are up', async () => {
    const mockRedis = {
      ping: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 2 }),
    } as unknown as RedisService;
    const mockPrisma = {
      ping: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 4 }),
    } as unknown as PrismaService;
    const controller = new HealthController(mockRedis, mockPrisma);
    const mockRes = { status: vi.fn() };
    const result = await controller.getReadiness(mockRes as never);

    expect(mockRes.status).not.toHaveBeenCalled();
    expect(result.status).toBe('ok');
    expect(result.checks?.redis?.status).toBe('up');
    expect(result.checks?.database?.status).toBe('up');
  });

  it('returns 503 degraded when Redis is down without exposing credentials', async () => {
    const mockRedis = {
      ping: vi.fn().mockResolvedValue({ status: 'down', latencyMs: 5 }),
    } as unknown as RedisService;
    const mockPrisma = {
      ping: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 3 }),
    } as unknown as PrismaService;
    const controller = new HealthController(mockRedis, mockPrisma);
    const mockRes = { status: vi.fn() };
    const result = await controller.getReadiness(mockRes as never);

    expect(mockRes.status).toHaveBeenCalledWith(503);
    expect(result.status).toBe('degraded');
    expect(JSON.stringify(result)).not.toContain('PASSWORD');
    expect(JSON.stringify(result)).not.toContain('postgresql://');
  });

  it('returns 503 degraded when PostgreSQL is down without exposing connection strings', async () => {
    const mockRedis = {
      ping: vi.fn().mockResolvedValue({ status: 'up', latencyMs: 2 }),
    } as unknown as RedisService;
    const mockPrisma = {
      ping: vi.fn().mockResolvedValue({ status: 'down', latencyMs: 6 }),
    } as unknown as PrismaService;
    const controller = new HealthController(mockRedis, mockPrisma);
    const mockRes = { status: vi.fn() };
    const result = await controller.getReadiness(mockRes as never);

    expect(mockRes.status).toHaveBeenCalledWith(503);
    expect(result.status).toBe('degraded');
    expect(result.checks?.database?.status).toBe('down');
    expect(JSON.stringify(result)).not.toContain('DATABASE_URL');
    expect(JSON.stringify(result)).not.toContain('postgresql://');
  });
});
