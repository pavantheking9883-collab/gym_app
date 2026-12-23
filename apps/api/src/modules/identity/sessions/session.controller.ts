import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { SessionSummary } from '@gym/types';
import {
  AllowRestrictedAuth,
  type AuthenticatedRequest,
  JwtAuthGuard,
} from '../guards/jwt-auth.guard';
import { REFRESH_COOKIE_NAME, SessionService } from './session.service';

export function extractCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

@Controller('auth')
export class SessionController {
  private readonly allowedOrigins: Set<string>;

  constructor(
    private readonly sessionService: SessionService,
    private readonly configService: ConfigService,
  ) {
    const raw = this.configService.get<string>('CORS_ALLOWED_ORIGINS', 'http://localhost:3000');
    this.allowedOrigins = new Set(
      raw
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    );
  }

  private isSecureCookie(): boolean {
    const env = this.configService.get<string>('NODE_ENV', 'development');
    return env === 'production' || env === 'staging';
  }

  private assertCsrfAndOrigin(req: Request): void {
    const header = req.headers['x-requested-with'];
    if (!header || (typeof header === 'string' && header.trim().length === 0)) {
      throw new ForbiddenException({
        errorCode: 'CSRF_HEADER_REQUIRED',
        message: 'Missing required X-Requested-With header',
      });
    }

    const originHeader = req.headers['origin'];
    if (typeof originHeader === 'string' && originHeader.length > 0) {
      if (!this.allowedOrigins.has(originHeader)) {
        throw new ForbiddenException({
          errorCode: 'UNTRUSTED_ORIGIN',
          message: 'Untrusted request origin',
        });
      }
      return;
    }

    const refererHeader = req.headers['referer'];
    if (typeof refererHeader === 'string' && refererHeader.length > 0) {
      try {
        const refererOrigin = new URL(refererHeader).origin;
        if (!this.allowedOrigins.has(refererOrigin)) {
          throw new ForbiddenException({
            errorCode: 'UNTRUSTED_ORIGIN',
            message: 'Untrusted request referer origin',
          });
        }
      } catch (err) {
        if (err instanceof ForbiddenException) throw err;
        throw new ForbiddenException({
          errorCode: 'UNTRUSTED_ORIGIN',
          message: 'Malformed request referer',
        });
      }
    }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; expiresInSeconds: number; authLevel: string }> {
    this.assertCsrfAndOrigin(req);
    const rawCookie = extractCookieValue(req.headers['cookie'], REFRESH_COOKIE_NAME);
    if (!rawCookie) {
      throw new UnauthorizedException({
        errorCode: 'REFRESH_TOKEN_MISSING',
        message: 'Refresh token cookie is required',
      });
    }

    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';

    const rotated = await this.sessionService.rotateRefreshToken(rawCookie, clientIp, userAgent);

    const secure = this.isSecureCookie();
    res.cookie(REFRESH_COOKIE_NAME, rotated.refreshCookieValue, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/api/v1/auth',
      maxAge: rotated.refreshMaxAgeMs,
    });

    return {
      accessToken: rotated.accessToken,
      expiresInSeconds: rotated.expiresInSeconds,
      authLevel: rotated.authLevel,
    };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @AllowRestrictedAuth()
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ loggedOut: true }> {
    this.assertCsrfAndOrigin(req);
    const user = req.user!;
    if (user.sid) {
      await this.sessionService.revokeSession(user.gymId, user.userId, user.sid).catch(() => {});
    }
    const secure = this.isSecureCookie();
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/api/v1/auth',
    });
    return { loggedOut: true };
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ loggedOutAll: true }> {
    this.assertCsrfAndOrigin(req);
    const user = req.user!;
    await this.sessionService.logoutAll(user.gymId, user.userId);
    const secure = this.isSecureCookie();
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/api/v1/auth',
    });
    return { loggedOutAll: true };
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  listSessions(@Req() req: AuthenticatedRequest): Promise<SessionSummary[]> {
    const user = req.user!;
    return this.sessionService.listSessions(user.gymId, user.userId, user.sid);
  }

  @Delete('sessions/:id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async revokeSession(
    @Req() req: AuthenticatedRequest,
    @Param('id') sessionId: string,
  ): Promise<{ revoked: true }> {
    const user = req.user!;
    await this.sessionService.revokeSession(user.gymId, user.userId, sessionId);
    return { revoked: true };
  }
}
