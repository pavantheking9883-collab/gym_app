import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  ownerMfaRecoveryApproveSchema,
  ownerMfaRecoveryCancelSchema,
  ownerMfaRecoveryInitiateSchema,
  ownerMfaRecoveryRedeemSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../guards/mfa.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../rbac/rbac.decorators';
import { REFRESH_COOKIE_NAME } from '../sessions/session.service';
import { OwnerMfaRecoveryService } from './owner-mfa-recovery.service';

interface InitiateBody {
  gymSlug: string;
  identifier: string;
  password: string;
  isAnomalous?: boolean;
}

interface ApproveBody {
  targetGymId: string;
  requestId: string;
  kycReference: string;
  freshTotpCode: string;
  isAnomalous?: boolean;
}

interface RedeemBody {
  gymSlug: string;
  requestId: string;
  approvalToken: string;
}

interface CancelBody {
  requestId: string;
  reason: string;
  targetGymId?: string;
  freshTotpCode?: string;
}

@Controller('auth/mfa/owner-recovery')
export class OwnerMfaRecoveryController {
  constructor(
    private readonly recoveryService: OwnerMfaRecoveryService,
    private readonly configService: ConfigService,
  ) {}

  private isSecureCookie(): boolean {
    const env = this.configService.get<string>('NODE_ENV', 'development');
    return env === 'production' || env === 'staging';
  }

  @Post('initiate')
  @HttpCode(HttpStatus.ACCEPTED)
  initiate(
    @Body(new ZodValidationPipe<InitiateBody>(ownerMfaRecoveryInitiateSchema)) body: InitiateBody,
    @Req() req: Request,
  ) {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    return this.recoveryService.initiate(body, clientIp);
  }

  @Post('approve')
  @UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
  @RequiredAuthLevel('FULL')
  @RequirePermissions('security:mfa_recovery_approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<ApproveBody>(ownerMfaRecoveryApproveSchema)) body: ApproveBody,
  ) {
    return this.recoveryService.approve(req.user!.gymId, req.user!.userId, body);
  }

  @Post('redeem')
  @HttpCode(HttpStatus.OK)
  async redeem(
    @Body(new ZodValidationPipe<RedeemBody>(ownerMfaRecoveryRedeemSchema)) body: RedeemBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';

    const result = await this.recoveryService.redeem(body, clientIp, userAgent);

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
      authLevel: 'MFA_ENROLLMENT_REQUIRED' as const,
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
    };
  }

  @Post('cancel')
  @UseGuards(JwtAuthGuard, MfaGuard)
  @RequiredAuthLevel('FULL')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<CancelBody>(ownerMfaRecoveryCancelSchema)) body: CancelBody,
  ) {
    return this.recoveryService.cancel(req.user!.gymId, req.user!.userId, req.user!.roles, body);
  }
}
