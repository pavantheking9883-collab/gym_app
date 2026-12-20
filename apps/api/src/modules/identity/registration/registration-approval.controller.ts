import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type ActivateAccountInput,
  type ApproveRegistrationInput,
  type ListRegistrationRequestsQuery,
  type RejectRegistrationInput,
  type SubmitPublicRegistrationInput,
  type SuspendRegistrationInput,
  activateAccountSchema,
  approveRegistrationSchema,
  listRegistrationRequestsQuerySchema,
  rejectRegistrationSchema,
  submitPublicRegistrationSchema,
  suspendRegistrationSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../guards/mfa.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RequirePermissions } from '../rbac/rbac.decorators';
import { RegistrationApprovalService } from './registration-approval.service';

@Controller('auth')
export class PublicRegistrationController {
  constructor(
    @Inject(RegistrationApprovalService)
    private readonly registrationService: RegistrationApprovalService,
  ) {}

  @Post('register-request')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async submitRegistration(
    @Body(new ZodValidationPipe(submitPublicRegistrationSchema))
    body: SubmitPublicRegistrationInput,
  ) {
    return this.registrationService.submitPublicRegistration(body);
  }

  @Post('activate-account')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async activateAccount(
    @Query('gymSlug') gymSlug: string,
    @Body(new ZodValidationPipe(activateAccountSchema)) body: ActivateAccountInput,
  ) {
    return this.registrationService.activateAccount(gymSlug ?? '', body);
  }
}

@Controller('registrations')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class RegistrationAdminController {
  constructor(
    @Inject(RegistrationApprovalService)
    private readonly registrationService: RegistrationApprovalService,
  ) {}

  @Get()
  @RequirePermissions('member:read')
  async listRegistrations(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(listRegistrationRequestsQuerySchema))
    query: ListRegistrationRequestsQuery,
  ) {
    return this.registrationService.listRegistrations(req.user!.gymId, query);
  }

  @Get(':id')
  @RequirePermissions('member:read')
  async getRegistration(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.registrationService.getRegistration(req.user!.gymId, id);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('member:write')
  async approveRegistration(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(approveRegistrationSchema)) body: ApproveRegistrationInput,
  ) {
    return this.registrationService.approveRegistration(
      req.user!.gymId,
      id,
      req.user!.userId,
      body,
    );
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('member:write')
  async rejectRegistration(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(rejectRegistrationSchema)) body: RejectRegistrationInput,
  ) {
    return this.registrationService.rejectRegistration(req.user!.gymId, id, req.user!.userId, body);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('member:suspend')
  async suspendRegistration(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(suspendRegistrationSchema)) body: SuspendRegistrationInput,
  ) {
    return this.registrationService.suspendRegistration(
      req.user!.gymId,
      id,
      req.user!.userId,
      body,
    );
  }

  @Post(':id/resend-activation')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('member:write')
  async resendActivation(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.registrationService.resendActivationEmail(req.user!.gymId, id, req.user!.userId);
  }
}
