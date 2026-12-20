import { Controller, Get, Inject, Req, UseGuards } from '@nestjs/common';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequirePermissions } from '../identity/rbac/rbac.decorators';
import { TrainerAssignmentsService } from './trainer-assignments.service';

@Controller('trainers')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class TrainersController {
  constructor(
    @Inject(TrainerAssignmentsService)
    private readonly trainerAssignmentsService: TrainerAssignmentsService,
  ) {}

  @Get()
  @RequirePermissions('trainer:read')
  listTrainers(@Req() req: AuthenticatedRequest) {
    return this.trainerAssignmentsService.listTrainers(req.user!.gymId);
  }

  @Get('me/members')
  @RequirePermissions('member:read_assigned')
  getMyAssignedMembers(@Req() req: AuthenticatedRequest) {
    return this.trainerAssignmentsService.getMyAssignedMembers(req.user!.gymId, req.user!.userId);
  }
}
