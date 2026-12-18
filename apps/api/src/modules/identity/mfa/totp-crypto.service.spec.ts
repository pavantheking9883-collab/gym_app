import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { PasswordHashService } from '../crypto/password-hash.service';
import { TotpCryptoService } from './totp-crypto.service';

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

describe('TotpCryptoService', () => {
  const config = makeConfig({
    NODE_ENV: 'test',
    MFA_ENCRYPTION_KEY: 'test-mfa-encryption-key-minimum-32-chars!!',
    MFA_ENCRYPTION_KEY_VERSION: 1,
  });
  const passwordHash = new PasswordHashService();
  const service = new TotpCryptoService(config, passwordHash);

  it('encrypts and decrypts TOTP secret with gymId+userId+keyVersion AAD binding', () => {
    const secret = service.generateSecretBase32();
    expect(secret.length).toBeGreaterThanOrEqual(32);

    const encrypted = service.encryptSecret(secret, 'gym-1', 'user-1', 1);
    expect(service.decryptSecret(encrypted, 'gym-1', 'user-1', 1)).toBe(secret);

    // Cross-user or cross-gym AAD mismatch must fail closed
    expect(() => service.decryptSecret(encrypted, 'gym-2', 'user-1', 1)).toThrow();
    expect(() => service.decryptSecret(encrypted, 'gym-1', 'user-2', 1)).toThrow();
    expect(() => service.decryptSecret(encrypted, 'gym-1', 'user-1', 2)).toThrow();
  });

  it('verifies RFC 6238 TOTP codes and rejects replay within the same or earlier step', () => {
    const secret = service.generateSecretBase32();
    const nowMs = 1_700_000_000_000;
    const step = Math.floor(nowMs / 1000 / 30);
    const code = service.computeTotpForStep(secret, step);

    const ok = service.verifyTotp(secret, code, null, nowMs);
    expect(ok).toEqual({ valid: true, step });

    const replayed = service.verifyTotp(secret, code, step, nowMs);
    expect(replayed).toEqual({ valid: false, replay: true });

    const wrong = service.verifyTotp(secret, '000000', null, nowMs);
    expect(wrong.valid).toBe(false);
  });

  it('generates exactly 10 unique CSPRNG recovery codes and Argon2id hashes', async () => {
    const { plaintextCodes, hashes } = await service.generateRecoveryCodes();
    expect(plaintextCodes).toHaveLength(10);
    expect(hashes).toHaveLength(10);
    expect(new Set(plaintextCodes).size).toBe(10);
    for (let i = 0; i < 10; i += 1) {
      expect(hashes[i]).toMatch(/^\$argon2id\$/);
      await expect(passwordHash.verifySecret(plaintextCodes[i]!, hashes[i]!)).resolves.toBe(true);
    }
  });
});
