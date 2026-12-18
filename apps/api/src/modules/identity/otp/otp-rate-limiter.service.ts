import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../../infra/redis.service';

export const OTP_RATE_LIMITS = {
  RESEND_COOLDOWN_SEC: 60,
  PHONE_10M_MAX: 3,
  PHONE_10M_WINDOW_SEC: 600,
  PHONE_24H_MAX: 10,
  PHONE_24H_WINDOW_SEC: 86400,
  IP_10M_MAX: 10,
  IP_10M_WINDOW_SEC: 600,
} as const;

export type OtpRateLimitDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason: 'RESEND_COOLDOWN' | 'PHONE_10M_LIMIT' | 'PHONE_24H_LIMIT' | 'IP_10M_LIMIT';
      retryAfterSeconds: number;
    };

/**
 * Atomic Lua rate-limiter for OTP requests:
 * Checks all 4 windows BEFORE incrementing any counter, so a rejected request
 * does not consume quota on other windows.
 */
const RATE_LIMIT_LUA = `
local cooldownKey = KEYS[1]
local phone10mKey = KEYS[2]
local phone24hKey = KEYS[3]
local ip10mKey    = KEYS[4]

local cooldownSec   = tonumber(ARGV[1])
local phone10mMax   = tonumber(ARGV[2])
local phone10mWin   = tonumber(ARGV[3])
local phone24hMax   = tonumber(ARGV[4])
local phone24hWin   = tonumber(ARGV[5])
local ip10mMax      = tonumber(ARGV[6])
local ip10mWin      = tonumber(ARGV[7])

local cooldownTtl = redis.call('TTL', cooldownKey)
if cooldownTtl > 0 then
  return {'DENY', 'RESEND_COOLDOWN', tostring(cooldownTtl)}
end

local p10 = tonumber(redis.call('GET', phone10mKey) or '0')
if p10 >= phone10mMax then
  local t = redis.call('TTL', phone10mKey)
  return {'DENY', 'PHONE_10M_LIMIT', tostring(t > 0 and t or phone10mWin)}
end

local p24 = tonumber(redis.call('GET', phone24hKey) or '0')
if p24 >= phone24hMax then
  local t = redis.call('TTL', phone24hKey)
  return {'DENY', 'PHONE_24H_LIMIT', tostring(t > 0 and t or phone24hWin)}
end

local ip10 = tonumber(redis.call('GET', ip10mKey) or '0')
if ip10 >= ip10mMax then
  local t = redis.call('TTL', ip10mKey)
  return {'DENY', 'IP_10M_LIMIT', tostring(t > 0 and t or ip10mWin)}
end

redis.call('SET', cooldownKey, '1', 'EX', cooldownSec)

local n10 = redis.call('INCR', phone10mKey)
if n10 == 1 then redis.call('EXPIRE', phone10mKey, phone10mWin) end

local n24 = redis.call('INCR', phone24hKey)
if n24 == 1 then redis.call('EXPIRE', phone24hKey, phone24hWin) end

local nip = redis.call('INCR', ip10mKey)
if nip == 1 then redis.call('EXPIRE', ip10mKey, ip10mWin) end

return {'ALLOW', 'OK', '0'}
`;

@Injectable()
export class OtpRateLimiterService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  private getPepper(): string {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const configured = this.configService.get<string>('OTP_HMAC_PEPPER');
    if (nodeEnv === 'production') {
      if (!configured || configured.length < 32) {
        throw new Error('OTP_HMAC_PEPPER (>= 32 chars) is required in production');
      }
      return configured;
    }
    return configured ?? 'dev-only-otp-hmac-pepper-change-in-production-32b';
  }

  private hashIdentifier(prefix: string, value: string): string {
    return createHmac('sha256', this.getPepper()).update(`${prefix}:${value}`).digest('hex');
  }

  async checkAndConsumeRequestLimits(
    gymId: string,
    phoneHash: string,
    clientIp: string,
  ): Promise<OtpRateLimitDecision> {
    const ipHash = this.hashIdentifier('ip', clientIp || 'unknown');
    const cooldownKey = `otp:rl:cd:${gymId}:${phoneHash}`;
    const phone10mKey = `otp:rl:p10m:${gymId}:${phoneHash}`;
    const phone24hKey = `otp:rl:p24h:${gymId}:${phoneHash}`;
    const ip10mKey = `otp:rl:ip10m:${gymId}:${ipHash}`;

    const result = (await this.redisService
      .getClient()
      .eval(
        RATE_LIMIT_LUA,
        4,
        cooldownKey,
        phone10mKey,
        phone24hKey,
        ip10mKey,
        String(OTP_RATE_LIMITS.RESEND_COOLDOWN_SEC),
        String(OTP_RATE_LIMITS.PHONE_10M_MAX),
        String(OTP_RATE_LIMITS.PHONE_10M_WINDOW_SEC),
        String(OTP_RATE_LIMITS.PHONE_24H_MAX),
        String(OTP_RATE_LIMITS.PHONE_24H_WINDOW_SEC),
        String(OTP_RATE_LIMITS.IP_10M_MAX),
        String(OTP_RATE_LIMITS.IP_10M_WINDOW_SEC),
      )) as [string, string, string];

    const [decision, reason, retryAfterStr] = result;
    if (decision === 'ALLOW') {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: reason as Exclude<OtpRateLimitDecision, { allowed: true }>['reason'],
      retryAfterSeconds: Math.max(1, Number.parseInt(retryAfterStr ?? '60', 10)),
    };
  }
}
