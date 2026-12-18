import { describe, expect, it } from 'vitest';
import { validateApiEnv } from './env.validation';

describe('validateApiEnv', () => {
  const validEnv = {
    DATABASE_URL: 'postgresql://gym_app:secret@localhost:5432/gym',
    REDIS_PASSWORD: 'secret',
    S3_ACCESS_KEY: 'key',
    S3_SECRET_KEY: 'secret',
  };

  it('accepts valid minimal configuration with defaults', () => {
    const parsed = validateApiEnv(validEnv);
    expect(parsed.API_PORT).toBe(4000);
    expect(parsed.RATE_LIMIT_MAX).toBe(100);
  });

  it('throws descriptive error when required secrets are missing', () => {
    expect(() => validateApiEnv({ API_PORT: '4000' })).toThrow(
      /Invalid API environment configuration/,
    );
  });

  it('requires OTP_HMAC_PEPPER (>= 32 chars) in production and rejects missing or short values', () => {
    expect(() =>
      validateApiEnv({
        ...validEnv,
        NODE_ENV: 'production',
        OTP_PROVIDER_MODE: 'disabled',
      }),
    ).toThrow(/OTP_HMAC_PEPPER/);

    expect(() =>
      validateApiEnv({
        ...validEnv,
        NODE_ENV: 'production',
        OTP_PROVIDER_MODE: 'disabled',
        OTP_HMAC_PEPPER: 'too-short-pepper',
      }),
    ).toThrow(/OTP_HMAC_PEPPER|32/);

    const prod = validateApiEnv({
      ...validEnv,
      NODE_ENV: 'production',
      OTP_PROVIDER_MODE: 'disabled',
      OTP_HMAC_PEPPER: 'prod-otp-hmac-pepper-at-least-32-bytes-long-secret',
      JWT_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----',
      JWT_PUBLIC_KEYS_JSON:
        '{"dev-ed25519-1":"-----BEGIN PUBLIC KEY-----\\nTEST\\n-----END PUBLIC KEY-----"}',
      MFA_ENCRYPTION_KEY: 'prod-mfa-encryption-key-at-least-32-bytes-long-secret',
    });
    expect(prod.NODE_ENV).toBe('production');
    expect(prod.OTP_PROVIDER_MODE).toBe('disabled');
  });
});
