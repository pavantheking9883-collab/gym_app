import {
  KeyObject,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from 'node:crypto';
import { Injectable, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateUuidV7 } from '@gym/database';
import type { AuthLevel, RoleCode } from '@gym/types';

export const JWT_ISSUER = 'gym-platform-api';
export const JWT_AUDIENCE = 'gym-platform-clients';
export const JWT_TTL_SECONDS = 900; // 15 minutes
export const JWT_CLOCK_SKEW_SECONDS = 30;

export interface AccessTokenPayload {
  sub: string;
  gymId: string;
  sid: string;
  jti: string;
  roles: RoleCode[];
  authLevel: AuthLevel;
  ver: number;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

export interface IssueAccessTokenInput {
  userId: string;
  gymId: string;
  sid: string;
  roles: RoleCode[];
  authLevel: AuthLevel;
  ver: number;
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

@Injectable()
export class JwtTokenService implements OnModuleInit {
  private activeKid = 'dev-ed25519-1';
  private privateKey!: KeyObject;
  private readonly publicKeys = new Map<string, KeyObject>();

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    this.initializeKeys();
  }

  private initializeKeys(): void {
    if (this.publicKeys.size > 0 && this.privateKey) {
      return;
    }

    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const configuredKid = this.configService.get<string>('JWT_ACTIVE_KID', 'dev-ed25519-1');
    const configuredPriv = this.configService.get<string>('JWT_PRIVATE_KEY');
    const configuredPubJson = this.configService.get<string>('JWT_PUBLIC_KEYS_JSON');

    if (nodeEnv === 'production') {
      if (!configuredPriv || !configuredPubJson) {
        throw new Error(
          'JWT_PRIVATE_KEY and JWT_PUBLIC_KEYS_JSON must be configured in production',
        );
      }
      this.loadConfiguredKeys(configuredKid, configuredPriv, configuredPubJson);
      return;
    }

    if (configuredPriv && configuredPubJson) {
      this.loadConfiguredKeys(configuredKid, configuredPriv, configuredPubJson);
      return;
    }

    // Non-production ephemeral Ed25519 keypair (never hardcoded, never usable in production)
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    this.activeKid = configuredKid;
    this.privateKey = privateKey;
    this.publicKeys.set(this.activeKid, publicKey);
  }

  private loadConfiguredKeys(kid: string, privPem: string, pubJson: string): void {
    const normalizedPriv = privPem.replace(/\\n/g, '\n');
    const privKey = createPrivateKey({ key: normalizedPriv, format: 'pem' });
    if (privKey.asymmetricKeyType !== 'ed25519') {
      throw new Error('JWT_PRIVATE_KEY must be an Ed25519 key');
    }

    const parsedPub = JSON.parse(pubJson) as Record<string, string>;
    for (const [k, pem] of Object.entries(parsedPub)) {
      const pubKey = createPublicKey({ key: pem.replace(/\\n/g, '\n'), format: 'pem' });
      if (pubKey.asymmetricKeyType !== 'ed25519') {
        throw new Error(`Public key for kid=${k} must be Ed25519`);
      }
      this.publicKeys.set(k, pubKey);
    }

    if (!this.publicKeys.has(kid)) {
      throw new Error(`JWT_PUBLIC_KEYS_JSON must contain active kid=${kid}`);
    }

    this.activeKid = kid;
    this.privateKey = privKey;
  }

  issueAccessToken(input: IssueAccessTokenInput): {
    accessToken: string;
    expiresInSeconds: number;
    jti: string;
  } {
    this.initializeKeys();

    const nowSec = Math.floor(Date.now() / 1000);
    const jti = generateUuidV7();
    const header = { alg: 'EdDSA', typ: 'JWT', kid: this.activeKid };
    const payload: AccessTokenPayload = {
      sub: input.userId,
      gymId: input.gymId,
      sid: input.sid,
      jti,
      roles: input.roles,
      authLevel: input.authLevel,
      ver: input.ver,
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
      iat: nowSec,
      exp: nowSec + JWT_TTL_SECONDS,
    };

    const encodedHeader = toBase64Url(JSON.stringify(header));
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const signature = sign(null, Buffer.from(signingInput, 'utf8'), this.privateKey);

    return {
      accessToken: `${signingInput}.${signature.toString('base64url')}`,
      expiresInSeconds: JWT_TTL_SECONDS,
      jti,
    };
  }

  verifyAccessToken(
    token: string,
    nowSec: number = Math.floor(Date.now() / 1000),
  ): AccessTokenPayload {
    this.initializeKeys();

    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Invalid access token format',
      });
    }

    const [encodedHeader, encodedPayload, encodedSig] = parts as [string, string, string];
    if (!encodedHeader || !encodedPayload || !encodedSig) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Invalid access token format',
      });
    }

    let header: Record<string, unknown>;
    let payload: Record<string, unknown>;
    try {
      header = JSON.parse(fromBase64Url(encodedHeader).toString('utf8')) as Record<string, unknown>;
      payload = JSON.parse(fromBase64Url(encodedPayload).toString('utf8')) as Record<
        string,
        unknown
      >;
    } catch {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Malformed access token',
      });
    }

    // Strict EdDSA-only allowlist (blocks alg:none, HS256, RS256, etc.)
    if (header['alg'] !== 'EdDSA' || header['typ'] !== 'JWT' || typeof header['kid'] !== 'string') {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Unsupported token algorithm or missing key ID',
      });
    }

    const pubKey = this.publicKeys.get(header['kid']);
    if (!pubKey) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Unknown token key ID',
      });
    }

    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const sigBuf = fromBase64Url(encodedSig);
    const validSig = verify(null, Buffer.from(signingInput, 'utf8'), pubKey, sigBuf);
    if (!validSig) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Invalid access token signature',
      });
    }

    if (payload['iss'] !== JWT_ISSUER || payload['aud'] !== JWT_AUDIENCE) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Invalid token issuer or audience',
      });
    }

    const exp = payload['exp'];
    const iat = payload['iat'];
    if (typeof exp !== 'number' || typeof iat !== 'number') {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Missing token timestamps',
      });
    }

    if (iat > nowSec + JWT_CLOCK_SKEW_SECONDS) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Token issued in the future',
      });
    }

    if (nowSec - JWT_CLOCK_SKEW_SECONDS >= exp) {
      throw new UnauthorizedException({
        errorCode: 'TOKEN_EXPIRED',
        message: 'Access token expired',
      });
    }

    if (
      typeof payload['sub'] !== 'string' ||
      typeof payload['gymId'] !== 'string' ||
      typeof payload['sid'] !== 'string' ||
      typeof payload['jti'] !== 'string' ||
      !Array.isArray(payload['roles']) ||
      typeof payload['authLevel'] !== 'string' ||
      typeof payload['ver'] !== 'number'
    ) {
      throw new UnauthorizedException({
        errorCode: 'INVALID_TOKEN',
        message: 'Missing required token claims',
      });
    }

    return payload as unknown as AccessTokenPayload;
  }
}
