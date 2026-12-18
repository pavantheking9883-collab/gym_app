import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { validateApiEnv } from '../../../config/env.validation';
import { MockOtpProvider } from './mock-otp.provider';
import { OtpProviderError } from './otp-provider.interface';
import { RedisOtpChallengeStore } from './otp-challenge.store';
import type { RedisService } from '../../../infra/redis.service';

function makeConfig(values: Record<string, string>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T): T =>
      (values[key] !== undefined ? values[key] : defaultValue) as T,
  } as unknown as ConfigService;
}

describe('MockOtpProvider & OTP Foundation Contracts', () => {
  it('accepts OTP delivery in development without storing plaintext OTP code', async () => {
    const provider = new MockOtpProvider(
      makeConfig({ NODE_ENV: 'development', OTP_PROVIDER_MODE: 'mock' }),
    );
    provider.onModuleInit();

    const result = await provider.sendOtp({
      requestId: 'req-1',
      challengeId: 'chg-1',
      gymId: '01900000-0000-7000-8000-000000000001',
      phoneE164: '+919876543210',
      templatePurpose: 'MEMBER_LOGIN',
      templateRef: 'OTP_MEMBER_LOGIN_EN',
      code: '482910',
      ttlSeconds: 300,
      locale: 'en',
    });

    expect(result.accepted).toBe(true);
    expect(result.providerName).toBe('mock-otp-provider');
    const serialized = JSON.stringify(provider.getRecordedDeliveries());
    expect(serialized).not.toContain('482910');
  });

  it('rejects MockOtpProvider initialization and execution in production', async () => {
    const prodMock = new MockOtpProvider(
      makeConfig({ NODE_ENV: 'production', OTP_PROVIDER_MODE: 'mock' }),
    );
    expect(() => prodMock.onModuleInit()).toThrow(OtpProviderError);

    await expect(
      prodMock.sendOtp({
        requestId: 'req-prod',
        challengeId: 'chg-prod',
        gymId: '01900000-0000-7000-8000-000000000001',
        phoneE164: '+919876543210',
        templatePurpose: 'MEMBER_LOGIN',
        templateRef: 'OTP_MEMBER_LOGIN_EN',
        code: '123456',
        ttlSeconds: 300,
        locale: 'en',
      }),
    ).rejects.toMatchObject({ category: 'CONFIGURATION_ERROR' });

    expect(() =>
      validateApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        REDIS_PASSWORD: 'secret',
        S3_ACCESS_KEY: 'key',
        S3_SECRET_KEY: 'secret',
        OTP_PROVIDER_MODE: 'mock',
      }),
    ).toThrow(/prohibited in production/);
  });

  it('maps simulated provider failures and timeouts to OtpProviderError categories', async () => {
    const provider = new MockOtpProvider(
      makeConfig({ NODE_ENV: 'test', OTP_PROVIDER_MODE: 'mock' }),
    );
    provider.setSimulatedFailure('PROVIDER_UNAVAILABLE');

    await expect(
      provider.sendOtp({
        requestId: 'req-err',
        challengeId: 'chg-err',
        gymId: '01900000-0000-7000-8000-000000000001',
        phoneE164: '+919876543210',
        templatePurpose: 'MEMBER_LOGIN',
        templateRef: 'OTP_MEMBER_LOGIN_EN',
        code: '654321',
        ttlSeconds: 300,
        locale: 'en',
      }),
    ).rejects.toMatchObject({ category: 'PROVIDER_UNAVAILABLE' });

    provider.setSimulatedFailure(null);
    provider.setSimulatedDelayMs(50);

    await expect(
      provider.sendOtp({
        requestId: 'req-to',
        challengeId: 'chg-to',
        gymId: '01900000-0000-7000-8000-000000000001',
        phoneE164: '+919876543210',
        templatePurpose: 'MEMBER_LOGIN',
        templateRef: 'OTP_MEMBER_LOGIN_EN',
        code: '654321',
        ttlSeconds: 300,
        locale: 'en',
        timeoutMs: 10,
      }),
    ).rejects.toMatchObject({ category: 'PROVIDER_TIMEOUT' });
  });

  it('computes keyed HMAC-SHA256 OTP hashes without storing plaintext', () => {
    const store = new RedisOtpChallengeStore(
      {} as RedisService,
      makeConfig({ OTP_HMAC_PEPPER: 'test-pepper-at-least-32-characters-long' }),
    );
    store.onModuleInit();
    const hmac = store.computeCodeHmac(
      '01900000-0000-7000-8000-000000000001',
      '+919876543210',
      'MEMBER_LOGIN',
      '482910',
    );
    expect(hmac).toHaveLength(64);
    expect(hmac).not.toContain('482910');
  });

  it('fails closed in RedisOtpChallengeStore when production OTP_HMAC_PEPPER is missing or weak', () => {
    const missingPepperStore = new RedisOtpChallengeStore(
      {} as RedisService,
      makeConfig({ NODE_ENV: 'production' }),
    );
    expect(() => missingPepperStore.onModuleInit()).toThrow(OtpProviderError);
    expect(() =>
      missingPepperStore.computeCodeHmac(
        '01900000-0000-7000-8000-000000000001',
        '+919876543210',
        'MEMBER_LOGIN',
        '482910',
      ),
    ).toThrow(OtpProviderError);

    const shortPepperStore = new RedisOtpChallengeStore(
      {} as RedisService,
      makeConfig({ NODE_ENV: 'production', OTP_HMAC_PEPPER: 'short' }),
    );
    expect(() => shortPepperStore.onModuleInit()).toThrow(OtpProviderError);
  });
});
