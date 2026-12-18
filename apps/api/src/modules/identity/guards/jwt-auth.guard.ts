import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { runWithTenantContext } from '@gym/database';
import type { AuthenticatedPrincipal } from '@gym/types';
import { PrismaService } from '../../../infra/prisma.service';
import { RedisService } from '../../../infra/redis.service';
import { JwtTokenService } from '../tokens/jwt-token.service';

export const ALLOW_RESTRICTED_AUTH_KEY = 'allowRestrictedAuth';
export const AllowRestrictedAuth = () => SetMetadata(ALLOW_RESTRICTED_AUTH_KEY, true);

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedPrincipal;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtTokenService: JwtTokenService,
    private readonly redisService: RedisService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        errorCode: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication required',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException({
        errorCode: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication required',
      });
    }

    const payload = this.jwtTokenService.verifyAccessToken(token);

    // Reject cross-tenant X-Gym-Id header mismatches
    const headerGymId = req.headers['x-gym-id'];
    if (
      typeof headerGymId === 'string' &&
      headerGymId.length > 0 &&
      headerGymId !== payload.gymId
    ) {
      throw new ForbiddenException({
        errorCode: 'TENANT_MISMATCH',
        message: 'Cross-tenant access denied',
      });
    }

    const allowRestricted = this.reflector.getAllAndOverride<boolean>(ALLOW_RESTRICTED_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!allowRestricted && payload.authLevel !== 'FULL') {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message: 'Full authentication required',
      });
    }

    // DEC-M2-11 Gap 1 Closure:
    // High-privilege roles (GYM_OWNER, SUPER_ADMIN) and restricted pre-MFA tokens
    // ALWAYS verify authoritative PostgreSQL state so a stale Redis token_epoch
    // can never authorize an old JWT even if Redis SET/DEL both failed.
    const requireAuthoritativePg =
      payload.authLevel !== 'FULL' ||
      payload.roles.some((r) => r === 'GYM_OWNER' || r === 'SUPER_ADMIN');

    // Check Redis session revocation marker + token_epoch cache first;
    // on cache miss, Redis outage, or authoritative PG enforcement, verify PostgreSQL.
    let redisHit = false;
    try {
      const client = this.redisService.getClient();
      const [revokedSid, epochRaw] = await Promise.all([
        client.get(`session:revoked:${payload.gymId}:${payload.sid}`),
        client.get(`user:token_epoch:${payload.gymId}:${payload.sub}`),
      ]);

      if (revokedSid !== null) {
        throw new UnauthorizedException({
          errorCode: 'SESSION_REVOKED',
          message: 'Session has been revoked',
        });
      }

      if (epochRaw !== null && !requireAuthoritativePg) {
        redisHit = true;
        const minEpoch = Number.parseInt(epochRaw, 10);
        if (Number.isNaN(minEpoch) || payload.ver < minEpoch) {
          throw new UnauthorizedException({
            errorCode: 'SESSION_REVOKED',
            message: 'Session has been revoked',
          });
        }
      }
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      // Redis unavailable -> fall through to PostgreSQL authoritative check
    }

    // Authoritative PostgreSQL freshness check (or fallback when Redis is unavailable/missed)
    if (!redisHit) {
      const activeUser = await runWithTenantContext(this.prisma, payload.gymId, async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: payload.sub },
          select: {
            isActive: true,
            suspendedAt: true,
            deletedAt: true,
            tokenEpoch: true,
          },
        });
        if (!user || user.deletedAt !== null || !user.isActive || user.suspendedAt !== null) {
          return { ok: false as const, reason: 'ACCOUNT_SUSPENDED' as const };
        }
        if (payload.ver < user.tokenEpoch) {
          return { ok: false as const, reason: 'SESSION_REVOKED' as const };
        }
        const activeSession = await tx.refreshToken.findFirst({
          where: {
            gymId: payload.gymId,
            userId: payload.sub,
            familyId: payload.sid,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        });
        if (!activeSession) {
          return { ok: false as const, reason: 'SESSION_REVOKED' as const };
        }
        return { ok: true as const, tokenEpoch: user.tokenEpoch };
      });

      if (!activeUser.ok) {
        if (activeUser.reason === 'ACCOUNT_SUSPENDED') {
          throw new ForbiddenException({
            errorCode: 'ACCOUNT_SUSPENDED',
            message: 'Account is suspended or inactive',
          });
        }
        throw new UnauthorizedException({
          errorCode: 'SESSION_REVOKED',
          message: 'Session has been revoked',
        });
      }

      // Warm Redis epoch cache best-effort
      await this.redisService
        .getClient()
        .set(
          `user:token_epoch:${payload.gymId}:${payload.sub}`,
          String(activeUser.tokenEpoch),
          'EX',
          900,
        )
        .catch(() => {});
    }

    req.user = {
      userId: payload.sub,
      gymId: payload.gymId,
      roles: payload.roles,
      authLevel: payload.authLevel,
      sid: payload.sid,
      jti: payload.jti,
      ver: payload.ver,
    };

    return true;
  }
}
