import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, generateUuidV7, runWithTenantContext } from '@gym/database';
import type {
  RoleCode,
  TrainerAssignedMemberDto,
  WorkoutCalendarResponseDto,
  WorkoutPlanDetailDto,
  WorkoutPlanSummaryDto,
  WorkoutRecurrenceFrequency,
  WorkoutScheduleDto,
} from '@gym/types';
import type {
  CancelWorkoutScheduleInput,
  CreateWorkoutPlanInput,
  CreateWorkoutScheduleInput,
  ListWorkoutPlansQuery,
  ListWorkoutSchedulesQuery,
  UpdateWorkoutPlanInput,
  UpdateWorkoutScheduleInput,
  WorkoutCalendarQuery,
} from '@gym/validation';
import { PrismaService } from '../../infra/prisma.service';
import {
  type WorkoutActor,
  WorkoutAuthorizationPolicy,
} from './workout-authorization.policy';

export type ScheduleActor = WorkoutActor;

export function getTodayKolkataIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function parseIsoUtcMidnight(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
}

function formatUtcIsoDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeCalendarDateRange(
  view: 'day' | 'week' | 'month',
  anchorDateIso: string,
): { startDate: string; endDate: string } {
  const anchor = parseIsoUtcMidnight(anchorDateIso);
  if (view === 'day') {
    return { startDate: anchorDateIso, endDate: anchorDateIso };
  }
  if (view === 'week') {
    // Monday = 0 .. Sunday = 6
    const jsDay = anchor.getUTCDay();
    const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
    const start = new Date(anchor);
    start.setUTCDate(start.getUTCDate() + diffToMonday);
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 6);
    return { startDate: formatUtcIsoDate(start), endDate: formatUtcIsoDate(end) };
  }
  const start = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const end = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0));
  return { startDate: formatUtcIsoDate(start), endDate: formatUtcIsoDate(end) };
}

export function expandRecurrenceDates(params: {
  startDate: string;
  frequency: WorkoutRecurrenceFrequency;
  weekdays: number[];
  endDate?: string | null;
  count?: number | null;
}): string[] {
  const { startDate, frequency, weekdays, endDate, count } = params;
  if (frequency === 'NONE') return [startDate];

  const maxOccurrences = Math.min(count ?? 12, 60);
  const startDt = parseIsoUtcMidnight(startDate);
  const endDt = endDate ? parseIsoUtcMidnight(endDate) : null;
  if (endDt && endDt.getTime() < startDt.getTime()) {
    throw new BadRequestException({
      errorCode: 'INVALID_RECURRENCE_RANGE',
      message: 'Recurrence end date must be on or after start date.',
    });
  }

  const dates: string[] = [];
  const cursor = new Date(startDt);

  if (frequency === 'DAILY') {
    while (dates.length < maxOccurrences) {
      if (endDt && cursor.getTime() > endDt.getTime()) break;
      dates.push(formatUtcIsoDate(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return dates;
  }

  if (frequency === 'WEEKLY') {
    const allowedDays =
      weekdays.length > 0 ? new Set(weekdays) : new Set([startDt.getUTCDay()]);
    let safetyDays = 0;
    while (dates.length < maxOccurrences && safetyDays < 366) {
      if (endDt && cursor.getTime() > endDt.getTime()) break;
      if (allowedDays.has(cursor.getUTCDay())) {
        dates.push(formatUtcIsoDate(cursor));
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      safetyDays += 1;
    }
    return dates.length > 0 ? dates : [startDate];
  }

  // MONTHLY
  const targetDay = startDt.getUTCDate();
  for (let i = 0; i < maxOccurrences; i += 1) {
    const y = startDt.getUTCFullYear();
    const m = startDt.getUTCMonth() + i;
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const candidate = new Date(Date.UTC(y, m, Math.min(targetDay, lastDay)));
    if (endDt && candidate.getTime() > endDt.getTime()) break;
    dates.push(formatUtcIsoDate(candidate));
  }
  return dates;
}

@Injectable()
export class WorkoutSchedulesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkoutAuthorizationPolicy) private readonly authPolicy: WorkoutAuthorizationPolicy,
  ) {}

  private mapSchedule(row: {
    id: string;
    gymId: string;
    title: string;
    description: string | null;
    scheduleType: 'SINGLE' | 'COMBINATION';
    mode: 'STRENGTH' | 'RECOVERY';
    trainerId: string;
    primaryPlanId: string | null;
    scheduledDate: Date;
    startTime: string;
    durationMinutes: number;
    timezone: string;
    recurrenceGroupId: string | null;
    recurrenceFrequency: WorkoutRecurrenceFrequency;
    recurrenceWeekdays: number[];
    recurrenceEndDate: Date | null;
    recurrenceCount: number | null;
    status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
    cancellationReason: string | null;
    cancelledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    trainer: { fullName: string };
    components: Array<{
      id: string;
      workoutPlanId: string;
      ordering: number;
      durationMinutes: number;
      planVersion: number;
      workoutPlan: { name: string; mode: 'STRENGTH' | 'RECOVERY' };
    }>;
    members: Array<{
      id: string;
      memberId: string;
      status: 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
      workoutSessionId: string | null;
      completedAt: Date | null;
      member: { memberCode: string; fullName: string };
    }>;
  }): WorkoutScheduleDto {
    return {
      id: row.id,
      gymId: row.gymId,
      title: row.title,
      description: row.description,
      scheduleType: row.scheduleType,
      mode: row.mode,
      trainerId: row.trainerId,
      trainerName: row.trainer.fullName,
      primaryPlanId: row.primaryPlanId,
      scheduledDate: formatUtcIsoDate(row.scheduledDate),
      startTime: row.startTime,
      durationMinutes: row.durationMinutes,
      timezone: row.timezone,
      recurrenceGroupId: row.recurrenceGroupId,
      recurrenceFrequency: row.recurrenceFrequency,
      recurrenceWeekdays: row.recurrenceWeekdays,
      recurrenceEndDate: row.recurrenceEndDate ? formatUtcIsoDate(row.recurrenceEndDate) : null,
      recurrenceCount: row.recurrenceCount,
      status: row.status,
      cancellationReason: row.cancellationReason,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      components: row.components
        .slice()
        .sort((a, b) => a.ordering - b.ordering)
        .map((c) => ({
          id: c.id,
          workoutPlanId: c.workoutPlanId,
          ordering: c.ordering,
          durationMinutes: c.durationMinutes,
          planVersion: c.planVersion,
          planName: c.workoutPlan.name,
          mode: c.workoutPlan.mode,
        })),
      members: row.members.map((m) => ({
        id: m.id,
        memberId: m.memberId,
        memberCode: m.member.memberCode,
        fullName: m.member.fullName,
        status: m.status,
        workoutSessionId: m.workoutSessionId,
        completedAt: m.completedAt ? m.completedAt.toISOString() : null,
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private scheduleInclude() {
    return {
      trainer: { select: { fullName: true } },
      components: {
        include: { workoutPlan: { select: { name: true, mode: true } } },
        orderBy: { ordering: 'asc' as const },
      },
      members: {
        include: { member: { select: { memberCode: true, fullName: true } } },
      },
    };
  }

  // =========================================================================
  // Workout Plan Builder (reuses WE-0 workout_plans, days & exercises)
  // =========================================================================

  async createPlan(
    gymId: string,
    actorUserId: string,
    input: CreateWorkoutPlanInput,
  ): Promise<WorkoutPlanDetailDto> {
    const exerciseIds = Array.from(
      new Set(input.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))),
    );

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const validExercises = await tx.exercise.findMany({
        where: { gymId, id: { in: exerciseIds }, status: 'PUBLISHED' },
        select: { id: true, name: true, primaryMuscleGroup: true },
      });
      if (validExercises.length !== exerciseIds.length) {
        throw new BadRequestException({
          errorCode: 'EXERCISE_NOT_PUBLISHED',
          message: 'All exercises in a workout plan must be PUBLISHED exercises in this gym.',
        });
      }

      const planId = generateUuidV7();
      await tx.workoutPlan.create({
        data: {
          id: planId,
          gymId,
          name: input.name,
          description: input.description ?? null,
          mode: input.mode,
          goal: input.goal ?? null,
          difficulty: input.difficulty,
          duration: input.duration,
          status: 'DRAFT',
          version: 1,
          createdBy: actorUserId,
        },
      });

      for (const day of input.days) {
        const dayId = generateUuidV7();
        await tx.workoutPlanDay.create({
          data: {
            id: dayId,
            gymId,
            workoutPlanId: planId,
            dayNumber: day.dayNumber,
            title: day.title,
            ordering: day.ordering,
          },
        });
        for (const ex of day.exercises) {
          await tx.workoutPlanExercise.create({
            data: {
              id: generateUuidV7(),
              gymId,
              workoutPlanDayId: dayId,
              exerciseId: ex.exerciseId,
              ordering: ex.ordering,
              sets: ex.sets,
              targetReps: ex.targetReps,
              targetWeight: ex.targetWeight ?? null,
              restSeconds: ex.restSeconds,
              instructions: ex.instructions ?? null,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_PLAN_CREATED',
          targetType: 'workout_plan',
          targetId: planId,
          metadata: { name: input.name, mode: input.mode, dayCount: input.days.length },
        },
      });

      return this.getPlanInsideTx(tx, gymId, planId);
    });
  }

  private async getPlanInsideTx(
    tx: Parameters<Parameters<typeof runWithTenantContext>[2]>[0],
    gymId: string,
    planId: string,
  ): Promise<WorkoutPlanDetailDto> {
    const plan = await tx.workoutPlan.findFirst({
      where: { gymId, id: planId },
      include: {
        days: {
          orderBy: { ordering: 'asc' },
          include: {
            exercises: {
              orderBy: { ordering: 'asc' },
              include: { exercise: { select: { name: true, primaryMuscleGroup: true } } },
            },
          },
        },
      },
    });
    if (!plan) {
      throw new NotFoundException({ errorCode: 'PLAN_NOT_FOUND', message: 'Workout plan not found' });
    }
    const exerciseCount = plan.days.reduce((sum, d) => sum + d.exercises.length, 0);
    return {
      id: plan.id,
      gymId: plan.gymId,
      name: plan.name,
      description: plan.description,
      mode: plan.mode,
      goal: plan.goal,
      difficulty: plan.difficulty,
      duration: plan.duration,
      status: plan.status,
      version: plan.version,
      dayCount: plan.days.length,
      exerciseCount,
      createdBy: plan.createdBy,
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
      days: plan.days.map((d) => ({
        id: d.id,
        dayNumber: d.dayNumber,
        title: d.title,
        ordering: d.ordering,
        exercises: d.exercises.map((e) => ({
          id: e.id,
          exerciseId: e.exerciseId,
          exerciseName: e.exercise.name,
          primaryMuscleGroup: e.exercise.primaryMuscleGroup,
          ordering: e.ordering,
          sets: e.sets,
          targetReps: e.targetReps,
          targetWeight: e.targetWeight ? Number(e.targetWeight) : null,
          restSeconds: e.restSeconds,
          instructions: e.instructions,
        })),
      })),
    };
  }

  async listPlans(
    actor: ScheduleActor,
    query: ListWorkoutPlansQuery,
  ): Promise<{ items: WorkoutPlanSummaryDto[]; total: number; page: number; pageSize: number }> {
    return runWithTenantContext(this.prisma, actor.gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      const visibilityWhere = this.authPolicy.planVisibilityWhere(scope, query.status);
      if (!visibilityWhere) {
        return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
      }

      const where: Prisma.WorkoutPlanWhereInput = {
        ...visibilityWhere,
        ...(query.mode ? { mode: query.mode } : {}),
        ...(query.search
          ? { name: { contains: query.search, mode: 'insensitive' as const } }
          : {}),
      };
      const [total, rows] = await Promise.all([
        tx.workoutPlan.count({ where }),
        tx.workoutPlan.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          include: {
            days: { include: { _count: { select: { exercises: true } } } },
          },
        }),
      ]);

      return {
        items: rows.map((p) => ({
          id: p.id,
          gymId: p.gymId,
          name: p.name,
          description: p.description,
          mode: p.mode,
          goal: p.goal,
          difficulty: p.difficulty,
          duration: p.duration,
          status: p.status,
          version: p.version,
          dayCount: p.days.length,
          exerciseCount: p.days.reduce((s, d) => s + d._count.exercises, 0),
          createdBy: p.createdBy,
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getPlan(actor: ScheduleActor, planId: string): Promise<WorkoutPlanDetailDto> {
    return runWithTenantContext(this.prisma, actor.gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      const visibilityWhere = this.authPolicy.planVisibilityWhere(scope);
      if (!visibilityWhere) {
        throw new NotFoundException({
          errorCode: 'PLAN_NOT_FOUND',
          message: 'Workout plan not found',
        });
      }
      const allowed = await tx.workoutPlan.findFirst({
        where: { ...visibilityWhere, id: planId },
        select: { id: true },
      });
      if (!allowed) {
        throw new NotFoundException({
          errorCode: 'PLAN_NOT_FOUND',
          message: 'Workout plan not found',
        });
      }
      return this.getPlanInsideTx(tx, actor.gymId, planId);
    });
  }

  async updateDraftPlan(
    gymId: string,
    planId: string,
    actorUserId: string,
    input: UpdateWorkoutPlanInput,
  ): Promise<WorkoutPlanDetailDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const existing = await tx.workoutPlan.findFirst({ where: { gymId, id: planId } });
      if (!existing) {
        throw new NotFoundException({ errorCode: 'PLAN_NOT_FOUND', message: 'Workout plan not found' });
      }
      if (existing.status !== 'DRAFT') {
        throw new ConflictException({
          errorCode: 'PLAN_IMMUTABLE',
          message: 'Only DRAFT workout plans can be modified.',
        });
      }

      await tx.workoutPlan.update({
        where: { id: planId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.mode !== undefined ? { mode: input.mode } : {}),
          ...(input.goal !== undefined ? { goal: input.goal } : {}),
          ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
          ...(input.duration !== undefined ? { duration: input.duration } : {}),
        },
      });

      if (input.days) {
        const exerciseIds = Array.from(
          new Set(input.days.flatMap((d) => d.exercises.map((e) => e.exerciseId))),
        );
        const validExercises = await tx.exercise.findMany({
          where: { gymId, id: { in: exerciseIds }, status: 'PUBLISHED' },
          select: { id: true },
        });
        if (validExercises.length !== exerciseIds.length) {
          throw new BadRequestException({
            errorCode: 'EXERCISE_NOT_PUBLISHED',
            message: 'All exercises must be PUBLISHED exercises in this gym.',
          });
        }
        await tx.workoutPlanDay.deleteMany({ where: { gymId, workoutPlanId: planId } });
        for (const day of input.days) {
          const dayId = generateUuidV7();
          await tx.workoutPlanDay.create({
            data: {
              id: dayId,
              gymId,
              workoutPlanId: planId,
              dayNumber: day.dayNumber,
              title: day.title,
              ordering: day.ordering,
            },
          });
          for (const ex of day.exercises) {
            await tx.workoutPlanExercise.create({
              data: {
                id: generateUuidV7(),
                gymId,
                workoutPlanDayId: dayId,
                exerciseId: ex.exerciseId,
                ordering: ex.ordering,
                sets: ex.sets,
                targetReps: ex.targetReps,
                targetWeight: ex.targetWeight ?? null,
                restSeconds: ex.restSeconds,
                instructions: ex.instructions ?? null,
              },
            });
          }
        }
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_PLAN_UPDATED',
          targetType: 'workout_plan',
          targetId: planId,
        },
      });

      return this.getPlanInsideTx(tx, gymId, planId);
    });
  }

  async publishPlan(
    gymId: string,
    planId: string,
    actorUserId: string,
  ): Promise<WorkoutPlanDetailDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const plan = await tx.workoutPlan.findFirst({
        where: { gymId, id: planId },
        include: { days: { include: { _count: { select: { exercises: true } } } } },
      });
      if (!plan) {
        throw new NotFoundException({ errorCode: 'PLAN_NOT_FOUND', message: 'Workout plan not found' });
      }
      if (plan.status !== 'DRAFT') {
        throw new ConflictException({
          errorCode: 'INVALID_PLAN_TRANSITION',
          message: 'Only DRAFT plans can be published.',
        });
      }
      const totalExercises = plan.days.reduce((s, d) => s + d._count.exercises, 0);
      if (plan.days.length === 0 || totalExercises === 0) {
        throw new BadRequestException({
          errorCode: 'PLAN_EMPTY',
          message: 'Workout plan must have at least one day and one published exercise before publishing.',
        });
      }

      await tx.workoutPlan.update({
        where: { id: planId },
        data: { status: 'PUBLISHED' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_PLAN_PUBLISHED',
          targetType: 'workout_plan',
          targetId: planId,
          metadata: { version: plan.version },
        },
      });

      return this.getPlanInsideTx(tx, gymId, planId);
    });
  }

  async archivePlan(
    gymId: string,
    planId: string,
    actorUserId: string,
  ): Promise<WorkoutPlanDetailDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const plan = await tx.workoutPlan.findFirst({ where: { gymId, id: planId } });
      if (!plan) {
        throw new NotFoundException({ errorCode: 'PLAN_NOT_FOUND', message: 'Workout plan not found' });
      }
      if (plan.status !== 'PUBLISHED') {
        throw new ConflictException({
          errorCode: 'INVALID_PLAN_TRANSITION',
          message: 'Only PUBLISHED plans can be archived.',
        });
      }
      await tx.workoutPlan.update({
        where: { id: planId },
        data: { status: 'ARCHIVED' },
      });
      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_PLAN_ARCHIVED',
          targetType: 'workout_plan',
          targetId: planId,
        },
      });
      return this.getPlanInsideTx(tx, gymId, planId);
    });
  }

  // =========================================================================
  // Workout Schedules (Single + Combination + Recurrence + Calendar)
  // =========================================================================

  async createSchedule(
    actor: ScheduleActor,
    input: CreateWorkoutScheduleInput,
  ): Promise<{ created: WorkoutScheduleDto[]; recurrenceGroupId: string | null }> {
    const { gymId, userId } = actor;

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      const trainerId = await this.authPolicy.assertTrainerAuthorized(tx, scope, input.trainerId);
      const uniqueMemberIds = await this.authPolicy.assertMembersAuthorized(
        tx,
        scope,
        trainerId,
        input.memberIds,
      );

      // Validate every component plan is PUBLISHED in this gym & snapshot its content
      const orderedComponents = [...input.components].sort((a, b) => a.ordering - b.ordering);
      const componentPlanIds = orderedComponents.map((c) => c.workoutPlanId);
      const plans = await tx.workoutPlan.findMany({
        where: { gymId, id: { in: componentPlanIds }, status: 'PUBLISHED' },
        include: {
          days: {
            orderBy: { ordering: 'asc' },
            include: {
              exercises: {
                orderBy: { ordering: 'asc' },
                include: {
                  exercise: { select: { id: true, name: true, primaryMuscleGroup: true } },
                },
              },
            },
          },
        },
      });
      if (plans.length !== componentPlanIds.length) {
        throw new BadRequestException({
          errorCode: 'PLAN_NOT_PUBLISHED',
          message: 'Every scheduled workout plan component must be PUBLISHED in this gym.',
        });
      }

      const planMap = new Map(plans.map((p) => [p.id, p]));
      const componentSnapshots = orderedComponents.map((c) => {
        const p = planMap.get(c.workoutPlanId)!;
        return {
          workoutPlanId: p.id,
          planName: p.name,
          planVersion: p.version,
          mode: p.mode,
          ordering: c.ordering,
          durationMinutes: c.durationMinutes,
          days: p.days.map((d) => ({
            dayNumber: d.dayNumber,
            title: d.title,
            exercises: d.exercises.map((e) => ({
              exerciseId: e.exerciseId,
              name: e.exercise.name,
              primaryMuscleGroup: e.exercise.primaryMuscleGroup,
              sets: e.sets,
              targetReps: e.targetReps,
              targetWeight: e.targetWeight ? Number(e.targetWeight) : null,
              restSeconds: e.restSeconds,
            })),
          })),
        };
      });

      const dates = expandRecurrenceDates({
        startDate: input.scheduledDate,
        frequency: input.recurrenceFrequency,
        weekdays: input.recurrenceWeekdays,
        endDate: input.recurrenceEndDate ?? null,
        count: input.recurrenceCount ?? null,
      });
      const recurrenceGroupId = dates.length > 1 ? generateUuidV7() : null;
      const totalDuration =
        input.scheduleType === 'COMBINATION'
          ? orderedComponents.reduce((sum, c) => sum + c.durationMinutes, 0)
          : input.durationMinutes;

      const created: WorkoutScheduleDto[] = [];
      for (const dateIso of dates) {
        const scheduleId = generateUuidV7();
        await tx.workoutSchedule.create({
          data: {
            id: scheduleId,
            gymId,
            title: input.title,
            description: input.description ?? null,
            scheduleType: input.scheduleType,
            mode: input.mode,
            trainerId,
            primaryPlanId: orderedComponents[0]?.workoutPlanId ?? null,
            scheduledDate: parseIsoUtcMidnight(dateIso),
            startTime: input.startTime,
            durationMinutes: totalDuration,
            timezone: 'Asia/Kolkata',
            recurrenceGroupId,
            recurrenceFrequency: input.recurrenceFrequency,
            recurrenceWeekdays: input.recurrenceWeekdays,
            recurrenceEndDate: input.recurrenceEndDate
              ? parseIsoUtcMidnight(input.recurrenceEndDate)
              : null,
            recurrenceCount: input.recurrenceCount ?? null,
            status: 'SCHEDULED',
            planSnapshot: { components: componentSnapshots } as Prisma.InputJsonValue,
            createdByUserId: userId,
          },
        });

        for (const snap of componentSnapshots) {
          await tx.workoutScheduleComponent.create({
            data: {
              id: generateUuidV7(),
              gymId,
              scheduleId,
              workoutPlanId: snap.workoutPlanId,
              ordering: snap.ordering,
              durationMinutes: snap.durationMinutes,
              planVersion: snap.planVersion,
              planSnapshot: snap as Prisma.InputJsonValue,
            },
          });
        }

        for (const memberId of uniqueMemberIds) {
          await tx.workoutScheduleMember.create({
            data: {
              id: generateUuidV7(),
              gymId,
              scheduleId,
              memberId,
              status: 'SCHEDULED',
            },
          });
        }

        await tx.workoutScheduleHistory.create({
          data: {
            id: generateUuidV7(),
            gymId,
            scheduleId,
            actorUserId: userId,
            action: 'SCHEDULE_CREATED',
            nextValues: {
              title: input.title,
              scheduledDate: dateIso,
              startTime: input.startTime,
              scheduleType: input.scheduleType,
              memberCount: uniqueMemberIds.length,
            },
          },
        });

        const full = await tx.workoutSchedule.findFirstOrThrow({
          where: { gymId, id: scheduleId },
          include: this.scheduleInclude(),
        });
        created.push(this.mapSchedule(full));
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'WORKOUT_SCHEDULE_CREATED',
          targetType: 'workout_schedule',
          targetId: created[0]?.id ?? null,
          metadata: {
            scheduleType: input.scheduleType,
            occurrenceCount: created.length,
            recurrenceGroupId,
          },
        },
      });

      return { created, recurrenceGroupId };
    });
  }

  async getCalendar(
    actor: ScheduleActor,
    query: WorkoutCalendarQuery,
  ): Promise<WorkoutCalendarResponseDto> {
    const anchorDate = query.date ?? getTodayKolkataIso();
    const { startDate, endDate } = computeCalendarDateRange(query.view, anchorDate);

    return runWithTenantContext(this.prisma, actor.gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      const authWhere = this.authPolicy.scheduleReadWhere(scope, {
        requestedTrainerId: query.trainerId,
        requestedMemberId: query.memberId,
      });
      if (!authWhere) {
        return {
          view: query.view,
          anchorDate,
          startDate,
          endDate,
          timezone: 'Asia/Kolkata',
          items: [],
          countsByDate: {},
        };
      }

      const where: Prisma.WorkoutScheduleWhereInput = {
        ...authWhere,
        scheduledDate: {
          gte: parseIsoUtcMidnight(startDate),
          lte: parseIsoUtcMidnight(endDate),
        },
        ...(query.scheduleType ? { scheduleType: query.scheduleType } : {}),
        ...(query.mode ? { mode: query.mode } : {}),
        ...(query.status ? { status: query.status } : {}),
      };

      const rows = await tx.workoutSchedule.findMany({
        where,
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
        include: this.scheduleInclude(),
      });

      const items = rows.map((r) => this.mapSchedule(r));
      const countsByDate: Record<string, number> = {};
      for (const item of items) {
        countsByDate[item.scheduledDate] = (countsByDate[item.scheduledDate] ?? 0) + 1;
      }

      return {
        view: query.view,
        anchorDate,
        startDate,
        endDate,
        timezone: 'Asia/Kolkata',
        items,
        countsByDate,
      };
    });
  }

  async listSchedules(actor: ScheduleActor, query: ListWorkoutSchedulesQuery) {
    const startDate = query.from ?? getTodayKolkataIso();
    const endDate = query.to ?? startDate;
    const cal = await this.getCalendar(actor, {
      view: 'month',
      date: startDate,
      trainerId: query.trainerId,
      memberId: query.memberId,
      scheduleType: query.scheduleType,
      mode: query.mode,
      status: query.status,
    });
    const filtered = cal.items.filter(
      (i) => i.scheduledDate >= startDate && i.scheduledDate <= endDate,
    );
    const offset = (query.page - 1) * query.pageSize;
    return {
      items: filtered.slice(offset, offset + query.pageSize),
      total: filtered.length,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getSchedule(actor: ScheduleActor, scheduleId: string): Promise<WorkoutScheduleDto> {
    return runWithTenantContext(this.prisma, actor.gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      const authWhere = this.authPolicy.scheduleReadWhere(scope, { scheduleId });
      if (!authWhere) {
        throw new NotFoundException({
          errorCode: 'SCHEDULE_NOT_FOUND',
          message: 'Workout schedule not found.',
        });
      }
      const row = await tx.workoutSchedule.findFirst({
        where: authWhere,
        include: this.scheduleInclude(),
      });
      if (!row) {
        throw new NotFoundException({
          errorCode: 'SCHEDULE_NOT_FOUND',
          message: 'Workout schedule not found.',
        });
      }
      return this.mapSchedule(row);
    });
  }

  async updateSchedule(
    actor: ScheduleActor,
    scheduleId: string,
    input: UpdateWorkoutScheduleInput,
  ): Promise<WorkoutScheduleDto> {
    const { gymId, userId } = actor;

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      const existing = await tx.workoutSchedule.findFirst({
        where: { gymId, id: scheduleId },
        select: {
          id: true,
          trainerId: true,
          status: true,
          title: true,
          scheduledDate: true,
          startTime: true,
          durationMinutes: true,
        },
      });
      if (!existing) {
        throw new NotFoundException({
          errorCode: 'SCHEDULE_NOT_FOUND',
          message: 'Workout schedule not found.',
        });
      }
      this.authPolicy.assertCanMutateSchedule(scope, existing.trainerId);
      if (existing.status !== 'SCHEDULED') {
        throw new ConflictException({
          errorCode: 'SCHEDULE_NOT_EDITABLE',
          message: 'Completed or cancelled schedules cannot be modified.',
        });
      }

      // Validate target trainer (prevents soft-deleted/cross-gym reassignment & trainer self-escalation)
      const effectiveTrainerId =
        input.trainerId !== undefined
          ? await this.authPolicy.assertTrainerAuthorized(tx, scope, input.trainerId)
          : existing.trainerId;

      // Validate EVERY requested member BEFORE deleting or modifying any membership rows
      const validatedMemberIds =
        input.memberIds !== undefined
          ? await this.authPolicy.assertMembersAuthorized(
              tx,
              scope,
              effectiveTrainerId,
              input.memberIds,
            )
          : null;

      await tx.workoutSchedule.update({
        where: { id: scheduleId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.trainerId !== undefined ? { trainerId: effectiveTrainerId } : {}),
          ...(input.scheduledDate !== undefined
            ? { scheduledDate: parseIsoUtcMidnight(input.scheduledDate) }
            : {}),
          ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
          ...(input.durationMinutes !== undefined
            ? { durationMinutes: input.durationMinutes }
            : {}),
        },
      });

      if (validatedMemberIds !== null) {
        await tx.workoutScheduleMember.deleteMany({ where: { gymId, scheduleId } });
        for (const memberId of validatedMemberIds) {
          await tx.workoutScheduleMember.create({
            data: { id: generateUuidV7(), gymId, scheduleId, memberId, status: 'SCHEDULED' },
          });
        }
      }

      await tx.workoutScheduleHistory.create({
        data: {
          id: generateUuidV7(),
          gymId,
          scheduleId,
          actorUserId: userId,
          action: 'SCHEDULE_UPDATED',
          previousValues: {
            title: existing.title,
            scheduledDate: formatUtcIsoDate(existing.scheduledDate),
            startTime: existing.startTime,
            durationMinutes: existing.durationMinutes,
          },
          nextValues: input as Prisma.InputJsonValue,
          reason: input.reason ?? null,
        },
      });

      const updated = await tx.workoutSchedule.findFirstOrThrow({
        where: { gymId, id: scheduleId },
        include: this.scheduleInclude(),
      });
      return this.mapSchedule(updated);
    });
  }

  async cancelSchedule(
    actor: ScheduleActor,
    scheduleId: string,
    input: CancelWorkoutScheduleInput,
  ): Promise<WorkoutScheduleDto> {
    const { gymId, userId } = actor;

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      const existing = await tx.workoutSchedule.findFirst({
        where: { gymId, id: scheduleId },
        select: { id: true, trainerId: true, status: true },
      });
      if (!existing) {
        throw new NotFoundException({
          errorCode: 'SCHEDULE_NOT_FOUND',
          message: 'Workout schedule not found.',
        });
      }
      this.authPolicy.assertCanMutateSchedule(scope, existing.trainerId);
      if (existing.status === 'COMPLETED') {
        throw new ConflictException({
          errorCode: 'SCHEDULE_ALREADY_COMPLETED',
          message: 'Completed workout schedules cannot be cancelled.',
        });
      }

      await tx.workoutSchedule.update({
        where: { id: scheduleId },
        data: {
          status: 'CANCELLED',
          cancellationReason: input.reason,
          cancelledAt: new Date(),
          cancelledByUserId: userId,
        },
      });
      await tx.workoutScheduleMember.updateMany({
        where: { gymId, scheduleId, status: 'SCHEDULED' },
        data: { status: 'CANCELLED' },
      });
      await tx.workoutScheduleHistory.create({
        data: {
          id: generateUuidV7(),
          gymId,
          scheduleId,
          actorUserId: userId,
          action: 'SCHEDULE_CANCELLED',
          reason: input.reason,
        },
      });
      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'WORKOUT_SCHEDULE_CANCELLED',
          targetType: 'workout_schedule',
          targetId: scheduleId,
          metadata: { reason: input.reason },
        },
      });

      const updated = await tx.workoutSchedule.findFirstOrThrow({
        where: { gymId, id: scheduleId },
        include: this.scheduleInclude(),
      });
      return this.mapSchedule(updated);
    });
  }

  async listTrainerMembers(actor: ScheduleActor): Promise<TrainerAssignedMemberDto[]> {
    return runWithTenantContext(this.prisma, actor.gymId, async (tx) => {
      const scope = await this.authPolicy.resolveActorScope(tx, actor);
      if (scope.isAdminOrOwner) {
        const members = await tx.memberProfile.findMany({
          where: { gymId: actor.gymId, deletedAt: null },
          orderBy: { fullName: 'asc' },
          select: {
            id: true,
            memberCode: true,
            fullName: true,
            status: true,
            createdAt: true,
            branch: { select: { name: true } },
          },
        });
        return members.map((m) => ({
          assignmentId: m.id,
          memberId: m.id,
          memberCode: m.memberCode,
          fullName: m.fullName,
          status: m.status,
          branchName: m.branch?.name ?? null,
          assignedAt: m.createdAt.toISOString(),
        }));
      }

      const trainer = await tx.trainerProfile.findFirst({
        where: { gymId: actor.gymId, userId: actor.userId, deletedAt: null },
        select: { id: true },
      });
      if (!trainer) return [];
      const rows = await tx.trainerAssignment.findMany({
        where: { gymId: actor.gymId, trainerId: trainer.id, isActive: true },
        include: {
          member: {
            select: {
              id: true,
              memberCode: true,
              fullName: true,
              status: true,
              branch: { select: { name: true } },
            },
          },
        },
      });
      return rows.map((r) => ({
        assignmentId: r.id,
        memberId: r.member.id,
        memberCode: r.member.memberCode,
        fullName: r.member.fullName,
        status: r.member.status,
        branchName: r.member.branch?.name ?? null,
        assignedAt: r.assignedAt.toISOString(),
      }));
    });
  }
}
