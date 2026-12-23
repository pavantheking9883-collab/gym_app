import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { mfaCodeBodySchema, mfaRecoverBodySchema, mfaResetBodySchema } from '@gym/validation';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  AllowRestrictedAuth,
  type AuthenticatedRequest,
  JwtAuthGuard,
} from '../guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../guards/mfa.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../rbac/rbac.decorators';
import { REFRESH_COOKIE_NAME } from '../sessions/session.service';
import { MfaService } from './mfa.service';

interface MfaCodeBody {
  code: string;
}

interface MfaRecoverBody {
  recoveryCode: string;
}

interface MfaResetBody {
  targetUserId: string;
  reason: string;
  freshTotpCode: string;
}

@Controller('auth/mfa')
export class MfaController {
  constructor(
    private readonly mfaService: MfaService,
    private readonly configService: ConfigService,
  ) {}

  private isSecureCookie(): boolean {
    const env = this.configService.get<string>('NODE_ENV', 'development');
    return env === 'production' || env === 'staging';
  }

  private setRefreshCookie(res: Response, value: string, maxAgeMs: number): void {
    const secure = this.isSecureCookie();
    res.cookie(REFRESH_COOKIE_NAME, value, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/api/v1/auth',
      maxAge: maxAgeMs,
    });
  }

  @Post('enroll')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @AllowRestrictedAuth()
  @RequiredAuthLevel('MFA_ENROLLMENT_REQUIRED')
  @HttpCode(HttpStatus.OK)
  enroll(@Req() req: AuthenticatedRequest) {
    return this.mfaService.enroll(req.user!.gymId, req.user!.userId);
  }

  @Post('confirm')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @AllowRestrictedAuth()
  @RequiredAuthLevel('MFA_ENROLLMENT_REQUIRED')
  @HttpCode(HttpStatus.OK)
  async confirmEnrollment(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodValidationPipe<MfaCodeBody>(mfaCodeBodySchema)) body: MfaCodeBody,
  ) {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';

    const result = await this.mfaService.confirmEnrollment(
      req.user!.gymId,
      req.user!.userId,
      req.user!.sid!,
      body.code,
      clientIp,
      userAgent,
    );

    this.setRefreshCookie(res, result.refreshCookieValue, result.refreshMaxAgeMs);

    return {
      userId: result.userId,
      gymId: result.gymId,
      roles: result.roles,
      authLevel: 'FULL' as const,
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
    };
  }

  @Post('verify')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @AllowRestrictedAuth()
  @RequiredAuthLevel('MFA_PENDING')
  @HttpCode(HttpStatus.OK)
  async verifyMfa(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodValidationPipe<MfaCodeBody>(mfaCodeBodySchema)) body: MfaCodeBody,
  ) {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';

    const result = await this.mfaService.verifyMfa(
      req.user!.gymId,
      req.user!.userId,
      req.user!.sid!,
      body.code,
      clientIp,
      userAgent,
    );

    this.setRefreshCookie(res, result.refreshCookieValue, result.refreshMaxAgeMs);

    return {
      userId: result.userId,
      gymId: result.gymId,
      roles: result.roles,
      authLevel: 'FULL' as const,
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
    };
  }

  @Post('recover')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @AllowRestrictedAuth()
  @RequiredAuthLevel('MFA_PENDING')
  @HttpCode(HttpStatus.OK)
  async recoverWithCode(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
    @Body(new ZodValidationPipe<MfaRecoverBody>(mfaRecoverBodySchema)) body: MfaRecoverBody,
  ) {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';

    const result = await this.mfaService.recoverWithCode(
      req.user!.gymId,
      req.user!.userId,
      req.user!.sid!,
      body.recoveryCode,
      clientIp,
      userAgent,
    );

    this.setRefreshCookie(res, result.refreshCookieValue, result.refreshMaxAgeMs);

    return {
      userId: result.userId,
      gymId: result.gymId,
      roles: result.roles,
      authLevel: 'FULL' as const,
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
      remainingRecoveryCodes: result.remainingRecoveryCodes,
    };
  }

  @Post('regenerate-recovery-codes')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @RequiredAuthLevel('FULL')
  @HttpCode(HttpStatus.OK)
  regenerateRecoveryCodes(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<MfaCodeBody>(mfaCodeBodySchema)) body: MfaCodeBody,
  ) {
    return this.mfaService.regenerateRecoveryCodes(req.user!.gymId, req.user!.userId, body.code);
  }

  @Post('reset')
  @UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
  @RequiredAuthLevel('FULL')
  @RequirePermissions('security:mfa_reset_staff')
  @HttpCode(HttpStatus.OK)
  resetNonOwnerMfa(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<MfaResetBody>(mfaResetBodySchema)) body: MfaResetBody,
  ) {
    return this.mfaService.resetNonOwnerMfa({
      gymId: req.user!.gymId,
      actorUserId: req.user!.userId,
      targetUserId: body.targetUserId,
      reason: body.reason,
      freshTotpCode: body.freshTotpCode,
    });
  }
}
