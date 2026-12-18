import { describe, expect, it } from 'vitest';
import { PasswordHashService } from './password-hash.service';

describe('PasswordHashService (Argon2id)', () => {
  const service = new PasswordHashService();

  it('hashes and verifies secrets in Argon2id PHC format', async () => {
    const hash = await service.hashSecret('StrongPass#2026!');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    await expect(service.verifySecret('StrongPass#2026!', hash)).resolves.toBe(true);
    await expect(service.verifySecret('WrongPass#2026!', hash)).resolves.toBe(false);
  });

  it('returns false for malformed hashes without throwing', async () => {
    await expect(service.verifySecret('anything', 'not-a-phc-hash')).resolves.toBe(false);
  });

  it('executes verifyDummy without throwing', async () => {
    await expect(service.verifyDummy('dummy-password')).resolves.toBeUndefined();
  });
});
