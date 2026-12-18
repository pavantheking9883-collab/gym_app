import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordHashService } from '../crypto/password-hash.service';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW_SKEW = 1;
const RECOVERY_CODE_COUNT = 10;
const DEV_FALLBACK_MFA_KEY = 'dev-only-mfa-encryption-key-change-in-production-32b';

export function encodeBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const clean = input.replace(/=+$/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error('Invalid Base32 character');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

@Injectable()
export class TotpCryptoService implements OnModuleInit {
  constructor(
    private readonly configService: ConfigService,
    private readonly passwordHash: PasswordHashService,
  ) {}

  onModuleInit(): void {
    this.getEncryptionKeyBytes();
  }

  getActiveKeyVersion(): number {
    return this.configService.get<number>('MFA_ENCRYPTION_KEY_VERSION', 1);
  }

  private getEncryptionKeyBytes(): Buffer {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const raw = this.configService.get<string>('MFA_ENCRYPTION_KEY');

    if (nodeEnv === 'production') {
      if (!raw || raw.length < 32) {
        throw new Error('MFA_ENCRYPTION_KEY (>= 32 chars) is required in production');
      }
      return createHash('sha256').update(raw).digest();
    }

    if (raw !== undefined && raw.length < 32) {
      throw new Error('MFA_ENCRYPTION_KEY must be at least 32 characters');
    }

    return createHash('sha256')
      .update(raw ?? DEV_FALLBACK_MFA_KEY)
      .digest();
  }

  generateSecretBase32(): string {
    return encodeBase32(randomBytes(20));
  }

  buildOtpAuthUri(issuer: string, accountLabel: string, secretBase32: string): string {
    const label = encodeURIComponent(`${issuer}:${accountLabel}`);
    const iss = encodeURIComponent(issuer);
    return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${iss}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_STEP_SECONDS}`;
  }

  computeTotpForStep(secretBase32: string, step: number): string {
    const key = decodeBase32(secretBase32);
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const hmac = createHmac('sha1', key).update(counter).digest();
    const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
    const binary =
      (((hmac[offset] ?? 0) & 0x7f) << 24) |
      (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
      (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
      ((hmac[offset + 3] ?? 0) & 0xff);
    return (binary % 10 ** TOTP_DIGITS).toString().padStart(TOTP_DIGITS, '0');
  }

  verifyTotp(
    secretBase32: string,
    submittedCode: string,
    lastVerifiedStep: number | null,
    nowMs: number = Date.now(),
  ): { valid: true; step: number } | { valid: false; replay: boolean } {
    if (!/^\d{6}$/.test(submittedCode)) {
      return { valid: false, replay: false };
    }
    const currentStep = Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
    const submittedBuf = Buffer.from(submittedCode, 'utf8');

    for (let offset = -TOTP_WINDOW_SKEW; offset <= TOTP_WINDOW_SKEW; offset++) {
      const candidateStep = currentStep + offset;
      const expected = this.computeTotpForStep(secretBase32, candidateStep);
      if (timingSafeEqual(submittedBuf, Buffer.from(expected, 'utf8'))) {
        if (lastVerifiedStep !== null && candidateStep <= lastVerifiedStep) {
          return { valid: false, replay: true };
        }
        return { valid: true, step: candidateStep };
      }
    }
    return { valid: false, replay: false };
  }

  encryptSecret(secretBase32: string, gymId: string, userId: string, keyVersion: number): string {
    const key = this.getEncryptionKeyBytes();
    const iv = randomBytes(12);
    const aad = Buffer.from(`${gymId}:${userId}:${keyVersion}`, 'utf8');
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v${keyVersion}:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
  }

  decryptSecret(
    encrypted: string,
    gymId: string,
    userId: string,
    expectedKeyVersion: number,
  ): string {
    const parts = encrypted.split(':');
    if (parts.length !== 4 || parts[0] !== `v${expectedKeyVersion}`) {
      throw new Error('Invalid encrypted MFA secret format or key version');
    }
    const iv = Buffer.from(parts[1]!, 'base64url');
    const tag = Buffer.from(parts[2]!, 'base64url');
    const ciphertext = Buffer.from(parts[3]!, 'base64url');
    const key = this.getEncryptionKeyBytes();
    const aad = Buffer.from(`${gymId}:${userId}:${expectedKeyVersion}`, 'utf8');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString('utf8');
  }

  async generateRecoveryCodes(): Promise<{ plaintextCodes: string[]; hashes: string[] }> {
    const plaintextCodes: string[] = [];
    const hashes: string[] = [];
    for (let i = 0; i < RECOVERY_CODE_COUNT; i++) {
      const raw = randomBytes(6).toString('hex').toUpperCase(); // 12 hex chars
      const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
      plaintextCodes.push(formatted);
      hashes.push(await this.passwordHash.hashSecret(formatted));
    }
    return { plaintextCodes, hashes };
  }
}
