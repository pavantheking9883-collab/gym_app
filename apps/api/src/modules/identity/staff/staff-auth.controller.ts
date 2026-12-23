import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  type ChangePasswordInput,
  accountStatusChangeSchema,
  changePasswordSchema,
  staffLoginSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { AccountSecurityService } from '../account-security.service';
import { type AuthenticatedRequest, JwtAuthGuard } from '../guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../guards/mfa.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../rbac/rbac.decorators';
import { REFRESH_COOKIE_NAME } from '../sessions/session.service';
import {
  StaffAuthService,
  type StaffLoginInput,
  type StaffLoginSessionResponse,
} from './staff-auth.service';

interface AccountStatusChangeBody {
  targetUserId: string;
  reason: string;
}

@Controller('auth')
export class StaffAuthController {
  constructor(
    private readonly staffAuthService: StaffAuthService,
    private readonly accountSecurityService: AccountSecurityService,
    private readonly configService: ConfigService,
  ) {}

  private isSecureCookie(): boolean {
    const env = this.configService.get<string>('NODE_ENV', 'development');
    return env === 'production' || env === 'staging';
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe<StaffLoginInput>(staffLoginSchema)) body: StaffLoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Omit<StaffLoginSessionResponse, 'refreshCookieValue' | 'refreshMaxAgeMs'>> {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';

    const result = await this.staffAuthService.login(body, clientIp, userAgent);

    const secure = this.isSecureCookie();
    res.cookie(REFRESH_COOKIE_NAME, result.refreshCookieValue, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/api/v1/auth',
      maxAge: result.refreshMaxAgeMs,
    });

    return {
      userId: result.userId,
      gymId: result.gymId,
      roles: result.roles,
      authLevel: result.authLevel,
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
    };
  }

  @Post('password/change')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @RequiredAuthLevel('FULL')
  @HttpCode(HttpStatus.OK)
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<ChangePasswordInput>(changePasswordSchema))
    body: ChangePasswordInput,
  ) {
    return this.staffAuthService.changePassword({
      gymId: req.user!.gymId,
      userId: req.user!.userId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    });
  }

  @Post('accounts/suspend')
  @UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
  @RequiredAuthLevel('FULL')
  @RequirePermissions('security:account_status_manage')
  @HttpCode(HttpStatus.OK)
  suspendAccount(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<AccountStatusChangeBody>(accountStatusChangeSchema))
    body: AccountStatusChangeBody,
  ) {
    return this.accountSecurityService.suspendAccount({
      gymId: req.user!.gymId,
      actorUserId: req.user!.userId,
      targetUserId: body.targetUserId,
      reason: body.reason,
    });
  }

  @Post('accounts/deactivate')
  @UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
  @RequiredAuthLevel('FULL')
  @RequirePermissions('security:account_status_manage')
  @HttpCode(HttpStatus.OK)
  deactivateAccount(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<AccountStatusChangeBody>(accountStatusChangeSchema))
    body: AccountStatusChangeBody,
  ) {
    return this.accountSecurityService.deactivateAccount({
      gymId: req.user!.gymId,
      actorUserId: req.user!.userId,
      targetUserId: body.targetUserId,
      reason: body.reason,
    });
  }

  @Post('accounts/reactivate')
  @UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
  @RequiredAuthLevel('FULL')
  @RequirePermissions('security:account_status_manage')
  @HttpCode(HttpStatus.OK)
  reactivateAccount(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<AccountStatusChangeBody>(accountStatusChangeSchema))
    body: AccountStatusChangeBody,
  ) {
    return this.accountSecurityService.reactivateAccount({
      gymId: req.user!.gymId,
      actorUserId: req.user!.userId,
      targetUserId: body.targetUserId,
      reason: body.reason,
    });
  }
}
