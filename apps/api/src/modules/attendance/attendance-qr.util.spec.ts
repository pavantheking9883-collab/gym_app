import { describe, expect, it } from 'vitest';
import {
  hashQrNonce,
  issueAttendanceQrToken,
  verifyAttendanceQrToken,
} from './attendance-qr.util';

describe('attendance-qr.util', () => {
  const secret = 'test-attendance-qr-hmac-secret-123456';
  const baseParams = {
    gymId: '01900000-0000-7000-8000-000000000010',
    memberId: '01900000-0000-7000-8000-000000000020',
    memberCode: 'TFC-0042',
    ttlSeconds: 60,
    nowMs: 1_700_000_000_000,
  };

  it('issues and verifies a valid short-lived signed QR token', () => {
    const issued = issueAttendanceQrToken(baseParams, secret);
    const verified = verifyAttendanceQrToken(issued.token, secret, baseParams.nowMs + 30_000);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.gid).toBe(baseParams.gymId);
      expect(verified.payload.mid).toBe(baseParams.memberId);
      expect(verified.payload.mc).toBe(baseParams.memberCode);
    }
  });

  it('rejects an expired QR token', () => {
    const issued = issueAttendanceQrToken(baseParams, secret);
    const verified = verifyAttendanceQrToken(issued.token, secret, baseParams.nowMs + 61_000);
    expect(verified).toEqual({ ok: false, reason: 'QR_TOKEN_EXPIRED' });
  });

  it('rejects a tampered QR token payload', () => {
    const issued = issueAttendanceQrToken(baseParams, secret);
    const [, sig] = issued.token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        v: 1,
        gid: baseParams.gymId,
        mid: '01900000-0000-7000-8000-999999999999',
        mc: 'TFC-9999',
        exp: Math.floor(baseParams.nowMs / 1000) + 60,
        n: 'forged-nonce-1234567890',
      }),
      'utf8',
    ).toString('base64url');

    const verified = verifyAttendanceQrToken(`${forgedPayload}.${sig}`, secret, baseParams.nowMs);
    expect(verified).toEqual({ ok: false, reason: 'INVALID_QR_SIGNATURE' });
  });

  it('rejects a token signed with a different secret', () => {
    const issued = issueAttendanceQrToken(baseParams, secret);
    const verified = verifyAttendanceQrToken(issued.token, 'wrong-secret-abcdef123456', baseParams.nowMs);
    expect(verified).toEqual({ ok: false, reason: 'INVALID_QR_SIGNATURE' });
  });

  it('hashes QR nonces deterministically using SHA-256 hex', () => {
    const h1 = hashQrNonce('sample-nonce-abc');
    const h2 = hashQrNonce('sample-nonce-abc');
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });
});
