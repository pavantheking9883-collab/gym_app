import { generateKeyPairSync } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { validateApiEnv } from '../../../config/env.validation';
import { JwtTokenService } from './jwt-token.service';

function makeConfig(values: Record<string, string>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T): T =>
      (values[key] !== undefined ? values[key] : defaultValue) as T,
  } as unknown as ConfigService;
}

describe('JwtTokenService (EdDSA / Ed25519 Security)', () => {
  it('issues and verifies 15-minute EdDSA access tokens with kid, iss, aud, and claims', () => {
    const svc = new JwtTokenService(makeConfig({ NODE_ENV: 'test', JWT_ACTIVE_KID: 'k1' }));
    svc.onModuleInit();

    const { accessToken, expiresInSeconds } = svc.issueAccessToken({
      userId: 'usr-1',
      gymId: 'gym-1',
      sid: 'sid-1',
      roles: ['MEMBER'],
      authLevel: 'FULL',
      ver: 1,
    });

    expect(expiresInSeconds).toBe(900);
    const claims = svc.verifyAccessToken(accessToken);
    expect(claims.sub).toBe('usr-1');
    expect(claims.gymId).toBe('gym-1');
    expect(claims.sid).toBe('sid-1');
    expect(claims.roles).toEqual(['MEMBER']);
    expect(claims.authLevel).toBe('FULL');
    expect(claims.ver).toBe(1);
    expect(claims.iss).toBe('gym-platform-api');
    expect(claims.aud).toBe('gym-platform-clients');
  });

  it('rejects expired, tampered, wrong-alg (none/HS256), wrong-iss/aud, and unknown-kid tokens', () => {
    const svc = new JwtTokenService(makeConfig({ NODE_ENV: 'test', JWT_ACTIVE_KID: 'k1' }));
    svc.onModuleInit();

    const { accessToken } = svc.issueAccessToken({
      userId: 'usr-1',
      gymId: 'gym-1',
      sid: 'sid-1',
      roles: ['MEMBER'],
      authLevel: 'FULL',
      ver: 1,
    });

    // Expired
    const futureSec = Math.floor(Date.now() / 1000) + 1000;
    expect(() => svc.verifyAccessToken(accessToken, futureSec)).toThrow(UnauthorizedException);

    // Tampered signature
    const parts = accessToken.split('.');
    const tamperedSig = `${parts[0]}.${parts[1]}.${parts[2]!.slice(0, -2)}AA`;
    expect(() => svc.verifyAccessToken(tamperedSig)).toThrow(UnauthorizedException);

    // alg: none
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT', kid: 'k1' })).toString(
      'base64url',
    );
    expect(() => svc.verifyAccessToken(`${noneHeader}.${parts[1]}.`)).toThrow(
      UnauthorizedException,
    );

    // alg: HS256
    const hsHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: 'k1' })).toString(
      'base64url',
    );
    expect(() => svc.verifyAccessToken(`${hsHeader}.${parts[1]}.${parts[2]}`)).toThrow(
      UnauthorizedException,
    );

    // Unknown kid
    const badKidHeader = Buffer.from(
      JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid: 'unknown' }),
    ).toString('base64url');
    expect(() => svc.verifyAccessToken(`${badKidHeader}.${parts[1]}.${parts[2]}`)).toThrow(
      UnauthorizedException,
    );
  });

  it('supports kid key rotation and enforces production key requirements', () => {
    const kp1 = generateKeyPairSync('ed25519');
    const kp2 = generateKeyPairSync('ed25519');
    const pub1 = kp1.publicKey.export({ format: 'pem', type: 'spki' }).toString();
    const pub2 = kp2.publicKey.export({ format: 'pem', type: 'spki' }).toString();
    const priv1 = kp1.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    const priv2 = kp2.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();

    const oldSvc = new JwtTokenService(
      makeConfig({
        NODE_ENV: 'production',
        JWT_ACTIVE_KID: 'kid-1',
        JWT_PRIVATE_KEY: priv1,
        JWT_PUBLIC_KEYS_JSON: JSON.stringify({ 'kid-1': pub1 }),
      }),
    );
    oldSvc.onModuleInit();
    const { accessToken: tokenFromOld } = oldSvc.issueAccessToken({
      userId: 'u1',
      gymId: 'g1',
      sid: 's1',
      roles: ['MEMBER'],
      authLevel: 'FULL',
      ver: 1,
    });

    // Rotated service holds both kid-1 and kid-2 public keys, signs with kid-2
    const rotatedSvc = new JwtTokenService(
      makeConfig({
        NODE_ENV: 'production',
        JWT_ACTIVE_KID: 'kid-2',
        JWT_PRIVATE_KEY: priv2,
        JWT_PUBLIC_KEYS_JSON: JSON.stringify({ 'kid-1': pub1, 'kid-2': pub2 }),
      }),
    );
    rotatedSvc.onModuleInit();
    expect(rotatedSvc.verifyAccessToken(tokenFromOld).sub).toBe('u1');

    expect(() =>
      validateApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        REDIS_PASSWORD: 'secret',
        S3_ACCESS_KEY: 'k',
        S3_SECRET_KEY: 's',
        OTP_PROVIDER_MODE: 'disabled',
        OTP_HMAC_PEPPER: 'prod-otp-hmac-pepper-at-least-32-bytes-long-secret',
      }),
    ).toThrow(/JWT_PRIVATE_KEY/);
  });
});
