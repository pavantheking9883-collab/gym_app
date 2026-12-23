import {
  Body,
  Controller,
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
  type CancelWorkoutScheduleInput,
  type CreateWorkoutPlanInput,
  type CreateWorkoutScheduleInput,
  type ListWorkoutPlansQuery,
  type ListWorkoutSchedulesQuery,
  type UpdateWorkoutPlanInput,
  type UpdateWorkoutScheduleInput,
  type WorkoutCalendarQuery,
  cancelWorkoutScheduleSchema,
  createWorkoutPlanSchema,
  createWorkoutScheduleSchema,
  listWorkoutPlansQuerySchema,
  listWorkoutSchedulesQuerySchema,
  updateWorkoutPlanSchema,
  updateWorkoutScheduleSchema,
  workoutCalendarQuerySchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequirePermissions } from '../identity/rbac/rbac.decorators';
import { WorkoutSchedulesService } from './workout-schedules.service';

@Controller('workouts')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class WorkoutSchedulesController {
  constructor(
    @Inject(WorkoutSchedulesService) private readonly service: WorkoutSchedulesService,
  ) {}

  private actor(req: AuthenticatedRequest) {
    return {
      gymId: req.user!.gymId,
      userId: req.user!.userId,
      roles: req.user!.roles,
    };
  }

  // ---- Workout Plan Builder ----

  @Get('plans')
  @RequirePermissions('workout:read')
  listPlans(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(listWorkoutPlansQuerySchema)) query: ListWorkoutPlansQuery,
  ) {
    return this.service.listPlans(this.actor(req), query);
  }

  @Post('plans')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('workout:assign')
  createPlan(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(createWorkoutPlanSchema)) body: CreateWorkoutPlanInput,
  ) {
    return this.service.createPlan(req.user!.gymId, req.user!.userId, body);
  }

  @Get('plans/:planId')
  @RequirePermissions('workout:read')
  getPlan(
    @Req() req: AuthenticatedRequest,
    @Param('planId', new ParseUUIDPipe()) planId: string,
  ) {
    return this.service.getPlan(this.actor(req), planId);
  }

  @Patch('plans/:planId')
  @RequirePermissions('workout:assign')
  updatePlan(
    @Req() req: AuthenticatedRequest,
    @Param('planId', new ParseUUIDPipe()) planId: string,
    @Body(new ZodValidationPipe(updateWorkoutPlanSchema)) body: UpdateWorkoutPlanInput,
  ) {
    return this.service.updateDraftPlan(req.user!.gymId, planId, req.user!.userId, body);
  }

  @Post('plans/:planId/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workout:assign')
  publishPlan(
    @Req() req: AuthenticatedRequest,
    @Param('planId', new ParseUUIDPipe()) planId: string,
  ) {
    return this.service.publishPlan(req.user!.gymId, planId, req.user!.userId);
  }

  @Post('plans/:planId/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workout:assign')
  archivePlan(
    @Req() req: AuthenticatedRequest,
    @Param('planId', new ParseUUIDPipe()) planId: string,
  ) {
    return this.service.archivePlan(req.user!.gymId, planId, req.user!.userId);
  }

  // ---- Schedules (Single + Combination + Recurrence) ----

  @Get('schedules')
  @RequirePermissions('workout:read')
  listSchedules(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(listWorkoutSchedulesQuerySchema))
    query: ListWorkoutSchedulesQuery,
  ) {
    return this.service.listSchedules(this.actor(req), query);
  }

  @Post('schedules')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('workout:assign')
  createSchedule(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(createWorkoutScheduleSchema)) body: CreateWorkoutScheduleInput,
  ) {
    return this.service.createSchedule(this.actor(req), body);
  }

  @Get('schedules/:scheduleId')
  @RequirePermissions('workout:read')
  getSchedule(
    @Req() req: AuthenticatedRequest,
    @Param('scheduleId', new ParseUUIDPipe()) scheduleId: string,
  ) {
    return this.service.getSchedule(this.actor(req), scheduleId);
  }

  @Patch('schedules/:scheduleId')
  @RequirePermissions('workout:assign')
  updateSchedule(
    @Req() req: AuthenticatedRequest,
    @Param('scheduleId', new ParseUUIDPipe()) scheduleId: string,
    @Body(new ZodValidationPipe(updateWorkoutScheduleSchema)) body: UpdateWorkoutScheduleInput,
  ) {
    return this.service.updateSchedule(this.actor(req), scheduleId, body);
  }

  @Post('schedules/:scheduleId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workout:assign')
  cancelSchedule(
    @Req() req: AuthenticatedRequest,
    @Param('scheduleId', new ParseUUIDPipe()) scheduleId: string,
    @Body(new ZodValidationPipe(cancelWorkoutScheduleSchema)) body: CancelWorkoutScheduleInput,
  ) {
    return this.service.cancelSchedule(this.actor(req), scheduleId, body);
  }

  // ---- Calendar (Day / Week / Month, Asia/Kolkata) ----

  @Get('calendar')
  @RequirePermissions('workout:read')
  getCalendar(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(workoutCalendarQuerySchema)) query: WorkoutCalendarQuery,
  ) {
    return this.service.getCalendar(this.actor(req), query);
  }

  // ---- Member & Trainer Convenience Routes ----

  @Get('me/schedule')
  @RequirePermissions('workout:read')
  getMySchedule(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(workoutCalendarQuerySchema)) query: WorkoutCalendarQuery,
  ) {
    return this.service.getCalendar(this.actor(req), query);
  }

  @Get('me/upcoming')
  @RequirePermissions('workout:read')
  getMyUpcoming(@Req() req: AuthenticatedRequest) {
    return this.service.getCalendar(this.actor(req), { view: 'month', status: 'SCHEDULED' });
  }

  @Get('me/history')
  @RequirePermissions('workout:read')
  getMyHistory(@Req() req: AuthenticatedRequest) {
    return this.service.getCalendar(this.actor(req), { view: 'month', status: 'COMPLETED' });
  }

  @Get('trainer/schedule')
  @RequirePermissions('workout:assign')
  getTrainerSchedule(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(workoutCalendarQuerySchema)) query: WorkoutCalendarQuery,
  ) {
    return this.service.getCalendar(this.actor(req), query);
  }

  @Get('trainer/members')
  @RequirePermissions('workout:assign')
  getTrainerMembers(@Req() req: AuthenticatedRequest) {
    return this.service.listTrainerMembers(this.actor(req));
  }
}
