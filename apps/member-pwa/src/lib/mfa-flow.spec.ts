import { describe, expect, it, vi } from 'vitest';
import {
  confirmMfaEnrollment,
  recoverPendingMfa,
  requestMfaEnrollment,
  resolveStaffLoginNextStep,
  verifyPendingMfa,
} from './mfa-flow';
import { createDeduplicatedTask } from './session-restore';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Staff MFA Enrollment & Verification Flow', () => {
  it('routes authLevel to FULL, MFA_ENROLLMENT_REQUIRED, or MFA_PENDING', () => {
    expect(resolveStaffLoginNextStep('FULL')).toBe('FULL');
    expect(resolveStaffLoginNextStep('MFA_ENROLLMENT_REQUIRED')).toBe('MFA_ENROLLMENT_REQUIRED');
    expect(resolveStaffLoginNextStep('MFA_PENDING')).toBe('MFA_PENDING');
    expect(resolveStaffLoginNextStep(undefined)).toBe('MFA_PENDING');
  });

  it('completes MFA_ENROLLMENT_REQUIRED via /auth/mfa/enroll and /auth/mfa/confirm without calling /verify', async () => {
    const calls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/api/v1/auth/mfa/enroll')) {
        return jsonResponse({
          data: {
            otpauthUri: 'otpauth://totp/Gym:staff?secret=BASE32SECRET',
            secretBase32: 'BASE32SECRET',
            recoveryCodes: ['REC-1111', 'REC-2222'],
          },
        });
      }
      if (url.endsWith('/api/v1/auth/mfa/confirm')) {
        return jsonResponse({
          data: {
            accessToken: 'full-session-jwt',
            authLevel: 'FULL',
          },
        });
      }
      return jsonResponse({ message: 'Unexpected route' }, 500);
    });

    const enrollRes = await requestMfaEnrollment(
      'http://localhost:4000',
      'restricted-jwt',
      mockFetch,
    );
    expect(enrollRes.ok).toBe(true);
    expect(enrollRes.data?.secretBase32).toBe('BASE32SECRET');
    expect(enrollRes.data?.recoveryCodes).toEqual(['REC-1111', 'REC-2222']);

    const confirmRes = await confirmMfaEnrollment(
      'http://localhost:4000',
      'restricted-jwt',
      ' 123456 ',
      mockFetch,
    );
    expect(confirmRes.ok).toBe(true);
    expect(confirmRes.data?.accessToken).toBe('full-session-jwt');
    expect(calls).toEqual([
      'http://localhost:4000/api/v1/auth/mfa/enroll',
      'http://localhost:4000/api/v1/auth/mfa/confirm',
    ]);
  });

  it('handles invalid and expired TOTP codes safely during enrollment confirmation', async () => {
    const invalidFetch = vi.fn(async () =>
      jsonResponse({ errorCode: 'INVALID_TOTP_CODE', message: 'Invalid TOTP code' }, 401),
    );
    const invalidRes = await confirmMfaEnrollment(
      'http://localhost:4000',
      'restricted-jwt',
      '000000',
      invalidFetch,
    );
    expect(invalidRes.ok).toBe(false);
    expect(invalidRes.status).toBe(401);
    expect(invalidRes.errorCode).toBe('INVALID_TOTP_CODE');
    expect(invalidRes.message).toBe('Invalid TOTP code');

    const expiredFetch = vi.fn(async () =>
      jsonResponse({ errorCode: 'TOKEN_EXPIRED', message: 'Restricted session expired' }, 401),
    );
    const expiredRes = await confirmMfaEnrollment(
      'http://localhost:4000',
      'expired-jwt',
      '123456',
      expiredFetch,
    );
    expect(expiredRes.ok).toBe(false);
    expect(expiredRes.errorCode).toBe('TOKEN_EXPIRED');
  });

  it('preserves MFA_PENDING /auth/mfa/verify and /auth/mfa/recover flows including invalid code handling', async () => {
    const verifyFetch = vi.fn(async () =>
      jsonResponse({ data: { accessToken: 'verified-jwt' } }, 200),
    );
    const okVerify = await verifyPendingMfa(
      'http://localhost:4000',
      'pending-jwt',
      '654321',
      verifyFetch,
    );
    expect(okVerify.ok).toBe(true);
    expect(okVerify.data?.accessToken).toBe('verified-jwt');

    const badVerifyFetch = vi.fn(async () =>
      jsonResponse(
        { errorCode: 'INVALID_TOTP_CODE', message: 'TOTP code invalid or expired' },
        401,
      ),
    );
    const badVerify = await verifyPendingMfa(
      'http://localhost:4000',
      'pending-jwt',
      '999999',
      badVerifyFetch,
    );
    expect(badVerify.ok).toBe(false);
    expect(badVerify.errorCode).toBe('INVALID_TOTP_CODE');

    const recoverFetch = vi.fn(async () =>
      jsonResponse({ data: { accessToken: 'recovered-jwt', remainingRecoveryCodes: 7 } }, 200),
    );
    const okRecover = await recoverPendingMfa(
      'http://localhost:4000',
      'pending-jwt',
      'ABCD-1234',
      recoverFetch,
    );
    expect(okRecover.ok).toBe(true);
    expect(okRecover.data?.accessToken).toBe('recovered-jwt');
    expect(okRecover.data?.remainingRecoveryCodes).toBe(7);
  });

  it('deduplicates concurrent session restoration calls into a single flight', async () => {
    let executions = 0;
    const deduplicatedRestore = createDeduplicatedTask(async () => {
      executions += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { accessToken: 'restored-token' };
    });

    const [a, b, c] = await Promise.all([
      deduplicatedRestore(),
      deduplicatedRestore(),
      deduplicatedRestore(),
    ]);

    expect(executions).toBe(1);
    expect(a.accessToken).toBe('restored-token');
    expect(b.accessToken).toBe('restored-token');
    expect(c.accessToken).toBe('restored-token');
  });
});
