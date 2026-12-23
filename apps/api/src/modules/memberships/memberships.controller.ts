import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FreezeRequestStatus, MembershipSubscriptionStatus } from '@gym/types';
import {
  type CreateFreezeRequestInput,
  type CreateMembershipPlanInput,
  type DecideFreezeRequestInput,
  type UpdateMembershipPlanInput,
  createFreezeRequestSchema,
  createMembershipPlanSchema,
  decideFreezeRequestSchema,
  updateMembershipPlanSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequireAnyPermission, RequirePermissions } from '../identity/rbac/rbac.decorators';
import { MembershipsService } from './memberships.service';

@Controller('memberships')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class MembershipsController {
  constructor(
    @Inject(MembershipsService) private readonly membershipsService: MembershipsService,
  ) {}

  @Get('plans')
  @RequireAnyPermission('membership:read', 'membership:read_self')
  listPlans(@Req() req: AuthenticatedRequest, @Query('includeInactive') includeInactive?: string) {
    const canManage = req.user!.roles.some(
      (role) => role === 'GYM_OWNER' || role === 'GYM_ADMIN' || role === 'STAFF',
    );
    return this.membershipsService.listPlans(req.user!.gymId, canManage && includeInactive === 'true');
  }

  @Post('plans')
  @RequirePermissions('membership:write')
  @HttpCode(HttpStatus.CREATED)
  createPlan(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<CreateMembershipPlanInput>(createMembershipPlanSchema))
    body: CreateMembershipPlanInput,
  ) {
    return this.membershipsService.createPlan(req.user!.gymId, req.user!.userId, body);
  }

  @Patch('plans/:planId')
  @RequirePermissions('membership:write')
  updatePlan(
    @Req() req: AuthenticatedRequest,
    @Param('planId') planId: string,
    @Body(new ZodValidationPipe<UpdateMembershipPlanInput>(updateMembershipPlanSchema))
    body: UpdateMembershipPlanInput,
  ) {
    return this.membershipsService.updatePlan(req.user!.gymId, req.user!.userId, planId, body);
  }

  @Get('me')
  @RequirePermissions('membership:read_self')
  getMyMemberships(@Req() req: AuthenticatedRequest) {
    return this.membershipsService.getMyMemberships(req.user!.gymId, req.user!.userId);
  }

  @Get('subscriptions')
  @RequirePermissions('membership:read')
  listSubscriptions(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: MembershipSubscriptionStatus,
    @Query('search') search?: string,
    @Query('expiringWithinDays') expiringWithinDays?: string,
  ) {
    return this.membershipsService.listSubscriptions(req.user!.gymId, {
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
      ...(expiringWithinDays ? { expiringWithinDays: Number(expiringWithinDays) } : {}),
    });
  }

  @Get('subscriptions/:subscriptionId/history')
  @RequirePermissions('membership:read')
  getSubscriptionHistory(
    @Req() req: AuthenticatedRequest,
    @Param('subscriptionId') subscriptionId: string,
  ) {
    return this.membershipsService.getSubscriptionHistory(req.user!.gymId, subscriptionId);
  }

  @Post('freeze-requests')
  @RequirePermissions('membership:freeze_request_self')
  @HttpCode(HttpStatus.CREATED)
  requestFreeze(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<CreateFreezeRequestInput>(createFreezeRequestSchema))
    body: CreateFreezeRequestInput,
  ) {
    return this.membershipsService.requestFreeze(req.user!.gymId, req.user!.userId, body);
  }

  @Get('freeze-requests')
  @RequirePermissions('membership:freeze_approve')
  listFreezeRequests(@Req() req: AuthenticatedRequest, @Query('status') status?: FreezeRequestStatus) {
    return this.membershipsService.listFreezeRequests(req.user!.gymId, status);
  }

  @Post('freeze-requests/:requestId/decide')
  @RequirePermissions('membership:freeze_approve')
  decideFreezeRequest(
    @Req() req: AuthenticatedRequest,
    @Param('requestId') requestId: string,
    @Body(new ZodValidationPipe<DecideFreezeRequestInput>(decideFreezeRequestSchema))
    body: DecideFreezeRequestInput,
  ) {
    return this.membershipsService.decideFreezeRequest(
      req.user!.gymId,
      req.user!.userId,
      requestId,
      body,
    );
  }
}
