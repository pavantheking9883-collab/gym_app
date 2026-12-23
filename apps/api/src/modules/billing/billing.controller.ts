import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { ManualUpiSubmissionStatus } from '@gym/types';
import {
  type CreateMembershipOrderInput,
  type DecideRefundInput,
  type RequestRefundInput,
  type SubmitManualUpiInput,
  type UpsertGymUpiConfigInput,
  type VerifyManualUpiInput,
  createMembershipOrderSchema,
  decideRefundSchema,
  requestRefundSchema,
  submitManualUpiSchema,
  upsertGymUpiConfigSchema,
  verifyManualUpiSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequireAnyPermission, RequirePermissions } from '../identity/rbac/rbac.decorators';
import { BillingService } from './billing.service';

@Controller('billing')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class BillingController {
  constructor(@Inject(BillingService) private readonly billingService: BillingService) {}

  @Get('upi-config')
  @RequireAnyPermission('payment:read_self', 'payment:verify', 'gym:upi_config_write')
  getActiveUpiConfig(@Req() req: AuthenticatedRequest) {
    return this.billingService.getActiveUpiConfig(req.user!.gymId);
  }

  @Put('upi-config')
  @RequirePermissions('gym:upi_config_write')
  upsertUpiConfig(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<UpsertGymUpiConfigInput>(upsertGymUpiConfigSchema))
    body: UpsertGymUpiConfigInput,
  ) {
    return this.billingService.upsertUpiConfig(req.user!.gymId, req.user!.userId, body);
  }

  @Get('me')
  @RequirePermissions('payment:read_self')
  getMyPayments(@Req() req: AuthenticatedRequest) {
    return this.billingService.getMyPayments(req.user!.gymId, req.user!.userId);
  }

  @Post('orders')
  @RequirePermissions('payment:submit_self')
  @HttpCode(HttpStatus.CREATED)
  createOrder(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<CreateMembershipOrderInput>(createMembershipOrderSchema))
    body: CreateMembershipOrderInput,
  ) {
    return this.billingService.createMembershipOrder(req.user!.gymId, req.user!.userId, body);
  }

  @Post('manual-upi/submissions')
  @RequirePermissions('payment:submit_self')
  @HttpCode(HttpStatus.CREATED)
  submitManualUpi(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<SubmitManualUpiInput>(submitManualUpiSchema))
    body: SubmitManualUpiInput,
  ) {
    return this.billingService.submitManualUpi(req.user!.gymId, req.user!.userId, body);
  }

  @Get('manual-upi/submissions')
  @RequirePermissions('payment:verify')
  listSubmissions(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: ManualUpiSubmissionStatus,
  ) {
    return this.billingService.listSubmissions(req.user!.gymId, status);
  }

  @Post('manual-upi/submissions/:submissionId/verify')
  @RequirePermissions('payment:verify')
  @HttpCode(HttpStatus.OK)
  verifySubmission(
    @Req() req: AuthenticatedRequest,
    @Param('submissionId') submissionId: string,
    @Body(new ZodValidationPipe<VerifyManualUpiInput>(verifyManualUpiSchema))
    body: VerifyManualUpiInput,
  ) {
    return this.billingService.verifyManualUpi(
      req.user!.gymId,
      req.user!.userId,
      submissionId,
      body,
    );
  }

  @Post('refunds')
  @RequirePermissions('refund:request_self')
  @HttpCode(HttpStatus.CREATED)
  requestRefund(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<RequestRefundInput>(requestRefundSchema))
    body: RequestRefundInput,
  ) {
    return this.billingService.requestRefund(req.user!.gymId, req.user!.userId, body);
  }

  @Post('refunds/:refundId/decide')
  @RequirePermissions('refund:approve')
  @HttpCode(HttpStatus.OK)
  decideRefund(
    @Req() req: AuthenticatedRequest,
    @Param('refundId') refundId: string,
    @Body(new ZodValidationPipe<DecideRefundInput>(decideRefundSchema))
    body: DecideRefundInput,
  ) {
    return this.billingService.decideRefund(req.user!.gymId, req.user!.userId, refundId, body);
  }

  @Get('reports/revenue')
  @RequirePermissions('report:read_financial')
  getRevenueReport(
    @Req() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.billingService.getRevenueReport(req.user!.gymId, from, to);
  }
}
