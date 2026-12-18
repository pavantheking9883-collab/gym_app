import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RedisService } from '../../../infra/redis.service';
import { OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS, RedisOtpChallengeStore } from './otp-challenge.store';

function makeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T): T =>
      (values[key] !== undefined ? values[key] : defaultValue) as T,
    getOrThrow: <T>(key: string): T => {
      if (values[key] === undefined) throw new Error(`Missing config: ${key}`);
      return values[key] as T;
    },
  } as unknown as ConfigService;
}

describe('RedisOtpChallengeStore (Live Redis Integration)', () => {
  let redisService: RedisService;
  let store: RedisOtpChallengeStore;
  const gymId = randomUUID();
  const pepper = 'live-redis-test-otp-hmac-pepper-32-bytes-minimum';

  beforeAll(async () => {
    const config = makeConfig({
      NODE_ENV: 'test',
      REDIS_HOST: process.env['REDIS_HOST'] ?? '127.0.0.1',
      REDIS_PORT: Number(process.env['REDIS_PORT'] ?? '6380'),
      REDIS_PASSWORD: process.env['REDIS_PASSWORD'] ?? '',
      OTP_HMAC_PEPPER: pepper,
    });
    redisService = new RedisService(config);
    store = new RedisOtpChallengeStore(redisService, config);
    store.onModuleInit();
    await redisService.getClient().ping();
  });

  afterAll(async () => {
    await redisService.onModuleDestroy();
  });

  it('saves challenge without plaintext OTP, enforces 300s TTL, and consumes atomically once', async () => {
    const phone = '+919900000001';
    const otp = '739204';
    const challengeId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const phoneHash = store.computePhoneHash(gymId, phone);
    const hmacHash = store.computeCodeHmac(gymId, phone, 'MEMBER_LOGIN', otp);

    await store.saveChallenge({
      challengeId,
      gymId,
      phoneHash,
      purpose: 'MEMBER_LOGIN',
      hmacHash,
      attemptsRemaining: OTP_MAX_ATTEMPTS,
      issuedAtEpochSec: now,
      expiresAtEpochSec: now + OTP_TTL_SECONDS,
    });

    const redisKey = `otp:challenge:${gymId}:MEMBER_LOGIN:${phoneHash}`;
    const rawStored = await redisService.getClient().get(redisKey);
    expect(rawStored).not.toBeNull();
    expect(rawStored).not.toContain(otp);

    const ttl = await redisService.getClient().ttl(redisKey);
    expect(ttl).toBeGreaterThan(290);
    expect(ttl).toBeLessThanOrEqual(300);

    const first = await store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', otp);
    expect(first).toEqual({ status: 'VERIFIED', challengeId });

    // Challenge deleted after successful consumption; replay fails
    const rawAfter = await redisService.getClient().get(redisKey);
    expect(rawAfter).toBeNull();

    const replay = await store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', otp);
    expect(replay).toEqual({ status: 'EXPIRED_OR_MISSING' });
  });

  it('decrements attempts on wrong OTP, preserves TTL, and exhausts on 3rd failure', async () => {
    const phone = '+919900000002';
    const otp = '518293';
    const challengeId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const phoneHash = store.computePhoneHash(gymId, phone);

    await store.saveChallenge({
      challengeId,
      gymId,
      phoneHash,
      purpose: 'MEMBER_LOGIN',
      hmacHash: store.computeCodeHmac(gymId, phone, 'MEMBER_LOGIN', otp),
      attemptsRemaining: OTP_MAX_ATTEMPTS,
      issuedAtEpochSec: now,
      expiresAtEpochSec: now + OTP_TTL_SECONDS,
    });

    const redisKey = `otp:challenge:${gymId}:MEMBER_LOGIN:${phoneHash}`;

    const bad1 = await store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', '000001');
    expect(bad1).toEqual({ status: 'INVALID_CODE', attemptsRemaining: 2 });

    const ttlAfterBad1 = await redisService.getClient().ttl(redisKey);
    expect(ttlAfterBad1).toBeGreaterThan(280);

    const bad2 = await store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', '000002');
    expect(bad2).toEqual({ status: 'INVALID_CODE', attemptsRemaining: 1 });

    const bad3 = await store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', '000003');
    expect(bad3).toEqual({ status: 'ATTEMPTS_EXHAUSTED' });

    // Correct OTP after exhaustion must fail
    const afterExhaustion = await store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', otp);
    expect(afterExhaustion).toEqual({ status: 'EXPIRED_OR_MISSING' });
  });

  it('expires challenge after TTL elapses', async () => {
    const phone = '+919900000003';
    const otp = '640192';
    const now = Math.floor(Date.now() / 1000);

    await store.saveChallenge({
      challengeId: randomUUID(),
      gymId,
      phoneHash: store.computePhoneHash(gymId, phone),
      purpose: 'MEMBER_LOGIN',
      hmacHash: store.computeCodeHmac(gymId, phone, 'MEMBER_LOGIN', otp),
      attemptsRemaining: OTP_MAX_ATTEMPTS,
      issuedAtEpochSec: now,
      expiresAtEpochSec: now + 1,
    });

    await new Promise((resolve) => setTimeout(resolve, 1250));
    const expired = await store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', otp);
    expect(expired).toEqual({ status: 'EXPIRED_OR_MISSING' });
  });

  it('allows strictly one winner under concurrent consumption attempts', async () => {
    const phone = '+919900000004';
    const otp = '927415';
    const challengeId = randomUUID();
    const now = Math.floor(Date.now() / 1000);

    await store.saveChallenge({
      challengeId,
      gymId,
      phoneHash: store.computePhoneHash(gymId, phone),
      purpose: 'MEMBER_LOGIN',
      hmacHash: store.computeCodeHmac(gymId, phone, 'MEMBER_LOGIN', otp),
      attemptsRemaining: OTP_MAX_ATTEMPTS,
      issuedAtEpochSec: now,
      expiresAtEpochSec: now + OTP_TTL_SECONDS,
    });

    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => store.consumeChallenge(gymId, phone, 'MEMBER_LOGIN', otp)),
    );

    const verified = outcomes.filter((o) => o.status === 'VERIFIED');
    const missing = outcomes.filter((o) => o.status === 'EXPIRED_OR_MISSING');
    expect(verified).toHaveLength(1);
    expect(missing).toHaveLength(4);
  });

  it('fails closed when Redis is unreachable', async () => {
    const downClient = new Redis({
      host: '127.0.0.1',
      port: 65432,
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    const downRedisService = { getClient: () => downClient } as unknown as RedisService;
    const downStore = new RedisOtpChallengeStore(
      downRedisService,
      makeConfig({ NODE_ENV: 'test', OTP_HMAC_PEPPER: pepper }),
    );

    await expect(
      downStore.consumeChallenge(gymId, '+919900000005', 'MEMBER_LOGIN', '123456'),
    ).rejects.toThrow();

    downClient.disconnect();
  });
});
