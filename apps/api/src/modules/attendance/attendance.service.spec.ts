import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { PrismaService } from '../../infra/prisma.service';
import { AttendanceService } from './attendance.service';

function makeService(env: Record<string, string | undefined>): AttendanceService {
  const config = {
    get: (key: string, defaultValue?: string) => env[key] ?? defaultValue,
  } as unknown as ConfigService;
  return new AttendanceService({} as PrismaService, config);
}

describe('AttendanceService QR secret hardening (MAB-HIGH-04)', () => {
  it('fails startup in production when ATTENDANCE_QR_SECRET is missing', () => {
    const svc = makeService({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'a'.repeat(40) });
    expect(() => svc.onModuleInit()).toThrow(/ATTENDANCE_QR_SECRET/);
  });

  it('fails startup in production when ATTENDANCE_QR_SECRET is too short', () => {
    const svc = makeService({ NODE_ENV: 'production', ATTENDANCE_QR_SECRET: 'short-secret' });
    expect(() => svc.onModuleInit()).toThrow(/32 characters/);
  });

  it('fails startup in production when ATTENDANCE_QR_SECRET contains dev-only marker', () => {
    const svc = makeService({
      NODE_ENV: 'production',
      ATTENDANCE_QR_SECRET: 'dev-only-super-long-placeholder-secret-12345',
    });
    expect(() => svc.onModuleInit()).toThrow(/ATTENDANCE_QR_SECRET/);
  });

  it('succeeds in production with a strong 32+ character ATTENDANCE_QR_SECRET', () => {
    const svc = makeService({
      NODE_ENV: 'production',
      ATTENDANCE_QR_SECRET: 'prod-strong-hmac-secret-9f8e7d6c5b4a3210',
    });
    expect(() => svc.onModuleInit()).not.toThrow();
  });

  it('allows development startup without a production-length QR secret', () => {
    const svc = makeService({ NODE_ENV: 'development' });
    expect(() => svc.onModuleInit()).not.toThrow();
  });
});
