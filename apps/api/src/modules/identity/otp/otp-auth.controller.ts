import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  otpRequestSchema,
  otpVerifySchema,
  phoneChangeRequestSchema,
  phoneChangeVerifySchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../guards/jwt-auth.guard';
import { REFRESH_COOKIE_NAME } from '../sessions/session.service';
import {
  OtpAuthService,
  OtpRequestAcceptedResponse,
  OtpRequestInput,
  OtpVerifyInput,
  OtpVerifySessionResponse,
} from './otp-auth.service';

@Controller('auth')
export class OtpAuthController {
  constructor(
    private readonly otpAuthService: OtpAuthService,
    private readonly configService: ConfigService,
  ) {}

  private isSecureCookie(): boolean {
    const env = this.configService.get<string>('NODE_ENV', 'development');
    return env === 'production' || env === 'staging';
  }

  @Post('otp/request')
  @HttpCode(HttpStatus.ACCEPTED)
  requestOtp(
    @Body(new ZodValidationPipe<OtpRequestInput>(otpRequestSchema)) body: OtpRequestInput,
    @Req() req: Request,
  ): Promise<OtpRequestAcceptedResponse> {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    return this.otpAuthService.requestOtp(body, clientIp);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(
    @Body(new ZodValidationPipe<OtpVerifyInput>(otpVerifySchema)) body: OtpVerifyInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Omit<OtpVerifySessionResponse, 'refreshCookieValue' | 'refreshMaxAgeMs'>> {
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';

    const result = await this.otpAuthService.verifyOtp(body, clientIp, userAgent);

    const secure = this.isSecureCookie();
    res.cookie(REFRESH_COOKIE_NAME, result.refreshCookieValue, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/api/v1/auth',
      maxAge: result.refreshMaxAgeMs,
    });

    return {
      status: result.status,
      userId: result.userId,
      gymId: result.gymId,
      phoneVerified: result.phoneVerified,
      onboardingRequired: result.onboardingRequired,
      accessToken: result.accessToken,
      expiresInSeconds: result.expiresInSeconds,
      authLevel: result.authLevel,
    };
  }

  @Post('phone-change/request')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.ACCEPTED)
  requestPhoneChange(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<{ newPhone: string }>(phoneChangeRequestSchema))
    body: { newPhone: string },
  ): Promise<OtpRequestAcceptedResponse> {
    const user = req.user!;
    const clientIp = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    return this.otpAuthService.requestAuthenticatedPhoneChange(
      user.gymId,
      user.userId,
      body.newPhone,
      clientIp,
    );
  }

  @Post('phone-change/verify')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async verifyPhoneChange(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<{ newPhone: string; code: string }>(phoneChangeVerifySchema))
    body: { newPhone: string; code: string },
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ phoneUpdated: true }> {
    const user = req.user!;
    const result = await this.otpAuthService.verifyAuthenticatedPhoneChange(
      user.gymId,
      user.userId,
      body.newPhone,
      body.code,
    );
    const secure = this.isSecureCookie();
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/api/v1/auth',
    });
    return result;
  }
}
