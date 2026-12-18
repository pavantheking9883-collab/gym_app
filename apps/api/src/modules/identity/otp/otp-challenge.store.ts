import { createHmac } from 'node:crypto';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OtpTemplatePurpose } from '@gym/types';
import { RedisService } from '../../../infra/redis.service';
import { OtpProviderError } from './otp-provider.interface';

export const OTP_CHALLENGE_STORE_TOKEN = Symbol('OTP_CHALLENGE_STORE');

export const OTP_TTL_SECONDS = 300;
export const OTP_MAX_ATTEMPTS = 3;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;

const DEV_ONLY_FALLBACK_PEPPER = 'dev-only-otp-hmac-pepper-change-in-production-32b';

export interface OtpChallengeRecord {
  challengeId: string;
  gymId: string;
  phoneHash: string;
  purpose: OtpTemplatePurpose;
  hmacHash: string;
  attemptsRemaining: number;
  issuedAtEpochSec: number;
  expiresAtEpochSec: number;
}

export type OtpConsumeOutcome =
  | { status: 'VERIFIED'; challengeId: string }
  | { status: 'INVALID_CODE'; attemptsRemaining: number }
  | { status: 'EXPIRED_OR_MISSING' }
  | { status: 'ATTEMPTS_EXHAUSTED' };

export interface OtpChallengeStore {
  computePhoneHash(gymId: string, phoneE164: string): string;
  computeCodeHmac(
    gymId: string,
    phoneE164: string,
    purpose: OtpTemplatePurpose,
    code: string,
  ): string;
  saveChallenge(record: OtpChallengeRecord): Promise<void>;
  deleteChallenge(gymId: string, phoneHash: string, purpose: OtpTemplatePurpose): Promise<void>;
  consumeChallenge(
    gymId: string,
    phoneE164: string,
    purpose: OtpTemplatePurpose,
    submittedCode: string,
  ): Promise<OtpConsumeOutcome>;
}

/**
 * Atomic Lua script executed inside single-threaded Redis:
 * - Reads challenge JSON and checks attemptsRemaining > 0.
 * - Compares 64-char hex HMAC-SHA256 using a fixed-iteration (64-byte) constant-time loop
 *   (no early-exit short-circuit) so comparison and consumption are atomic with zero race.
 * - Deletes the key on match or attempt exhaustion; preserves remaining TTL on mismatch.
 */
const CONSUME_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then
  return {'MISSING', '0', ''}
end
local data = cjson.decode(raw)
local remaining = tonumber(data.attemptsRemaining or 0)
if remaining <= 0 then
  redis.call('DEL', KEYS[1])
  return {'EXHAUSTED', '0', ''}
end
local stored = tostring(data.hmacHash or '')
local submitted = tostring(ARGV[1] or '')
local same = (#stored == 64) and (#submitted == 64)
if same then
  local diff = 0
  for i = 1, 64 do
    if string.byte(stored, i) ~= string.byte(submitted, i) then
      diff = diff + 1
    end
  end
  same = (diff == 0)
end
if same then
  redis.call('DEL', KEYS[1])
  return {'MATCH', tostring(remaining), tostring(data.challengeId or '')}
end
remaining = remaining - 1
if remaining <= 0 then
  redis.call('DEL', KEYS[1])
  return {'EXHAUSTED', '0', ''}
end
data.attemptsRemaining = remaining
local ttl = redis.call('TTL', KEYS[1])
if ttl > 0 then
  redis.call('SET', KEYS[1], cjson.encode(data), 'EX', ttl)
else
  redis.call('DEL', KEYS[1])
  return {'MISSING', '0', ''}
end
return {'MISMATCH', tostring(remaining), ''}
`;

@Injectable()
export class RedisOtpChallengeStore implements OtpChallengeStore, OnModuleInit {
  private readonly storeName = 'redis-otp-challenge-store';

  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    this.getPepper();
  }

  private getPepper(): string {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const configured = this.configService.get<string>('OTP_HMAC_PEPPER');

    if (nodeEnv === 'production') {
      if (!configured || configured.length < 32) {
        throw new OtpProviderError(
          'CONFIGURATION_ERROR',
          this.storeName,
          'OTP_HMAC_PEPPER (>= 32 chars) must be configured in production',
        );
      }
      return configured;
    }

    if (configured !== undefined) {
      if (configured.length < 32) {
        throw new OtpProviderError(
          'CONFIGURATION_ERROR',
          this.storeName,
          'OTP_HMAC_PEPPER must be at least 32 characters',
        );
      }
      return configured;
    }

    return DEV_ONLY_FALLBACK_PEPPER;
  }

  computePhoneHash(gymId: string, phoneE164: string): string {
    return createHmac('sha256', this.getPepper())
      .update(`phone:${gymId}:${phoneE164}`)
      .digest('hex');
  }

  computeCodeHmac(
    gymId: string,
    phoneE164: string,
    purpose: OtpTemplatePurpose,
    code: string,
  ): string {
    return createHmac('sha256', this.getPepper())
      .update(`otp:${gymId}:${phoneE164}:${purpose}:${code}`)
      .digest('hex');
  }

  private buildKey(gymId: string, phoneHash: string, purpose: OtpTemplatePurpose): string {
    return `otp:challenge:${gymId}:${purpose}:${phoneHash}`;
  }

  async saveChallenge(record: OtpChallengeRecord): Promise<void> {
    const key = this.buildKey(record.gymId, record.phoneHash, record.purpose);
    const ttl = Math.max(1, record.expiresAtEpochSec - record.issuedAtEpochSec);
    // Stores keyed HMAC hash only — never plaintext OTP
    await this.redisService.getClient().set(key, JSON.stringify(record), 'EX', ttl);
  }

  async deleteChallenge(
    gymId: string,
    phoneHash: string,
    purpose: OtpTemplatePurpose,
  ): Promise<void> {
    const key = this.buildKey(gymId, phoneHash, purpose);
    await this.redisService.getClient().del(key);
  }

  async consumeChallenge(
    gymId: string,
    phoneE164: string,
    purpose: OtpTemplatePurpose,
    submittedCode: string,
  ): Promise<OtpConsumeOutcome> {
    const phoneHash = this.computePhoneHash(gymId, phoneE164);
    const key = this.buildKey(gymId, phoneHash, purpose);
    const expectedHmac = this.computeCodeHmac(gymId, phoneE164, purpose, submittedCode);

    const result = (await this.redisService
      .getClient()
      .eval(CONSUME_LUA, 1, key, expectedHmac)) as [string, string, string];

    const [outcome, remainingStr, challengeId] = result;
    const remaining = Number.parseInt(remainingStr ?? '0', 10);

    if (outcome === 'MATCH') {
      return { status: 'VERIFIED', challengeId };
    }
    if (outcome === 'MISMATCH') {
      return { status: 'INVALID_CODE', attemptsRemaining: remaining };
    }
    if (outcome === 'EXHAUSTED') {
      return { status: 'ATTEMPTS_EXHAUSTED' };
    }
    return { status: 'EXPIRED_OR_MISSING' };
  }
}
