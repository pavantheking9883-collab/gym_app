import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export interface AttendanceQrPayload {
  v: 1;
  gid: string;
  mid: string;
  mc: string;
  exp: number; // unix epoch seconds
  n: string; // random nonce
}

export const ATTENDANCE_QR_TTL_SECONDS = 60;

export function hashQrNonce(nonce: string): string {
  return createHash('sha256').update(nonce, 'utf8').digest('hex');
}

function signPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload, 'utf8').digest('base64url');
}

export function issueAttendanceQrToken(
  params: {
    gymId: string;
    memberId: string;
    memberCode: string;
    ttlSeconds?: number;
    nowMs?: number;
  },
  secret: string,
): { token: string; expiresAt: string; ttlSeconds: number } {
  const ttlSeconds = params.ttlSeconds ?? ATTENDANCE_QR_TTL_SECONDS;
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const exp = nowSec + ttlSeconds;

  const payload: AttendanceQrPayload = {
    v: 1,
    gid: params.gymId,
    mid: params.memberId,
    mc: params.memberCode,
    exp,
    n: randomBytes(16).toString('base64url'),
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(encoded, secret);

  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    ttlSeconds,
  };
}

export function verifyAttendanceQrToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): { ok: true; payload: AttendanceQrPayload } | { ok: false; reason: string } {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { ok: false, reason: 'MALFORMED_QR_TOKEN' };
  }

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return { ok: false, reason: 'MALFORMED_QR_TOKEN' };
  }

  const expectedSig = signPayload(encoded, secret);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { ok: false, reason: 'INVALID_QR_SIGNATURE' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'MALFORMED_QR_PAYLOAD' };
  }

  const candidate = parsed as Partial<AttendanceQrPayload>;
  if (
    candidate.v !== 1 ||
    typeof candidate.gid !== 'string' ||
    typeof candidate.mid !== 'string' ||
    typeof candidate.mc !== 'string' ||
    typeof candidate.exp !== 'number' ||
    typeof candidate.n !== 'string' ||
    candidate.n.length < 16
  ) {
    return { ok: false, reason: 'INVALID_QR_CLAIMS' };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (candidate.exp < nowSec) {
    return { ok: false, reason: 'QR_TOKEN_EXPIRED' };
  }

  return { ok: true, payload: candidate as AttendanceQrPayload };
}
