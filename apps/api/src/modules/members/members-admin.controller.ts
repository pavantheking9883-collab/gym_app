import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  type AdminCreateMemberInput,
  type AdminMemberListQuery,
  type AdminUpdateMemberInput,
  type AssignTrainerInput,
  type MemberLifecycleActionInput,
  adminCreateMemberSchema,
  adminMemberListQuerySchema,
  adminUpdateMemberSchema,
  assignTrainerSchema,
  memberLifecycleActionSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequirePermissions } from '../identity/rbac/rbac.decorators';
import { MemberLifecycleService } from './member-lifecycle.service';
import { MembersAdminService } from './members-admin.service';
import { TrainerAssignmentsService } from './trainer-assignments.service';

@Controller('members')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class MembersAdminController {
  constructor(
    @Inject(MembersAdminService) private readonly membersAdminService: MembersAdminService,
    @Inject(MemberLifecycleService)
    private readonly memberLifecycleService: MemberLifecycleService,
    @Inject(TrainerAssignmentsService)
    private readonly trainerAssignmentsService: TrainerAssignmentsService,
  ) {}

  @Get()
  @RequirePermissions('member:read')
  listMembers(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe<AdminMemberListQuery>(adminMemberListQuerySchema))
    query: AdminMemberListQuery,
  ) {
    return this.membersAdminService.listMembers(req.user!.gymId, query);
  }

  @Post()
  @RequirePermissions('member:write')
  @HttpCode(HttpStatus.CREATED)
  createMember(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<AdminCreateMemberInput>(adminCreateMemberSchema))
    body: AdminCreateMemberInput,
  ) {
    return this.membersAdminService.createMember(req.user!.gymId, req.user!.userId, body);
  }

  @Get(':id')
  @RequirePermissions('member:read')
  getMemberDetail(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) memberId: string,
  ) {
    return this.membersAdminService.getMemberDetail(req.user!.gymId, memberId);
  }

  @Patch(':id')
  @RequirePermissions('member:write')
  updateMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) memberId: string,
    @Body(new ZodValidationPipe<AdminUpdateMemberInput>(adminUpdateMemberSchema))
    body: AdminUpdateMemberInput,
  ) {
    return this.membersAdminService.updateMember(req.user!.gymId, req.user!.userId, memberId, body);
  }

  @Post(':id/suspend')
  @RequirePermissions('member:suspend')
  @HttpCode(HttpStatus.OK)
  suspendMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) memberId: string,
    @Body(new ZodValidationPipe<MemberLifecycleActionInput>(memberLifecycleActionSchema))
    body: MemberLifecycleActionInput,
  ) {
    return this.memberLifecycleService.suspendMember(
      req.user!.gymId,
      req.user!.userId,
      memberId,
      body.reason,
    );
  }

  @Post(':id/deactivate')
  @RequirePermissions('member:suspend')
  @HttpCode(HttpStatus.OK)
  deactivateMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) memberId: string,
    @Body(new ZodValidationPipe<MemberLifecycleActionInput>(memberLifecycleActionSchema))
    body: MemberLifecycleActionInput,
  ) {
    return this.memberLifecycleService.deactivateMember(
      req.user!.gymId,
      req.user!.userId,
      memberId,
      body.reason,
    );
  }

  @Post(':id/reactivate')
  @RequirePermissions('member:suspend')
  @HttpCode(HttpStatus.OK)
  reactivateMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) memberId: string,
    @Body(new ZodValidationPipe<MemberLifecycleActionInput>(memberLifecycleActionSchema))
    body: MemberLifecycleActionInput,
  ) {
    return this.memberLifecycleService.reactivateMember(
      req.user!.gymId,
      req.user!.userId,
      memberId,
      body.reason,
    );
  }

  @Post(':id/trainer-assignments')
  @RequirePermissions('trainer:assign')
  @HttpCode(HttpStatus.CREATED)
  assignTrainer(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) memberId: string,
    @Body(new ZodValidationPipe<AssignTrainerInput>(assignTrainerSchema))
    body: AssignTrainerInput,
  ) {
    return this.trainerAssignmentsService.assignTrainer(
      req.user!.gymId,
      req.user!.userId,
      memberId,
      body.trainerId,
    );
  }

  @Delete(':id/trainer-assignments/:assignmentId')
  @RequirePermissions('trainer:assign')
  revokeTrainerAssignment(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) memberId: string,
    @Param('assignmentId', new ParseUUIDPipe()) assignmentId: string,
  ) {
    return this.trainerAssignmentsService.revokeAssignment(
      req.user!.gymId,
      req.user!.userId,
      memberId,
      assignmentId,
    );
  }
}
