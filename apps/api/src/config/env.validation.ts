import { z } from 'zod';

export const apiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_HOST: z.string().min(1).default('127.0.0.1'),
  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
  REDIS_PASSWORD: z.string().min(1, 'REDIS_PASSWORD is required'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string().min(1).default('gym-private-assets'),
  S3_ACCESS_KEY: z.string().min(1, 'S3_ACCESS_KEY is required'),
  S3_SECRET_KEY: z.string().min(1, 'S3_SECRET_KEY is required'),
  S3_FORCE_PATH_STYLE: z.coerce.boolean().default(true),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  WS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  RATE_LIMIT_TTL_SEC: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  OTP_PROVIDER_MODE: z.enum(['mock', 'disabled']).default('mock'),
  OTP_HMAC_PEPPER: z.string().min(32).optional(),
  JWT_ACTIVE_KID: z.string().min(1).default('dev-ed25519-1'),
  JWT_PRIVATE_KEY: z.string().min(1).optional(),
  JWT_PUBLIC_KEYS_JSON: z.string().min(1).optional(),
  MFA_ENCRYPTION_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  MFA_ENCRYPTION_KEY: z.string().min(32).optional(),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function validateApiEnv(config: Record<string, unknown>): ApiEnv {
  const parsed = apiEnvSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${formatted}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.OTP_PROVIDER_MODE === 'mock') {
    throw new Error(
      'Invalid API environment configuration: OTP_PROVIDER_MODE=mock is prohibited in production',
    );
  }
  if (
    parsed.data.NODE_ENV === 'production' &&
    (!parsed.data.OTP_HMAC_PEPPER || parsed.data.OTP_HMAC_PEPPER.length < 32)
  ) {
    throw new Error(
      'Invalid API environment configuration: OTP_HMAC_PEPPER (>= 32 chars) is required in production',
    );
  }
  if (
    parsed.data.NODE_ENV === 'production' &&
    (!parsed.data.JWT_PRIVATE_KEY || !parsed.data.JWT_PUBLIC_KEYS_JSON)
  ) {
    throw new Error(
      'Invalid API environment configuration: JWT_PRIVATE_KEY and JWT_PUBLIC_KEYS_JSON are required in production',
    );
  }
  if (
    parsed.data.NODE_ENV === 'production' &&
    (!parsed.data.MFA_ENCRYPTION_KEY || parsed.data.MFA_ENCRYPTION_KEY.length < 32)
  ) {
    throw new Error(
      'Invalid API environment configuration: MFA_ENCRYPTION_KEY (>= 32 chars) is required in production',
    );
  }
  return parsed.data;
}
