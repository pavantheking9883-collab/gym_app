import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, runWithTenantContext } from '@gym/database';
import type { RoleCode, WorkoutPlanStatus } from '@gym/types';

export type WorkoutTenantTx = Parameters<Parameters<typeof runWithTenantContext>[2]>[0];

export interface WorkoutActor {
  gymId: string;
  userId: string;
  roles: RoleCode[];
}

export interface ResolvedWorkoutActorScope {
  gymId: string;
  userId: string;
  roles: RoleCode[];
  isAdminOrOwner: boolean;
  isTrainer: boolean;
  isMember: boolean;
  trainerProfileId: string | null;
  memberProfileId: string | null;
}

/**
 * Centralized WE-2 resource & relationship authorization policy.
 *
 * Separates authentication (JWT/JwtAuthGuard) and permission authorization
 * (PermissionsGuard / RbacAuthorizationService) from:
 *  - Tenant scope (every predicate anchored to `gymId`)
 *  - Resource visibility (e.g. MEMBER sees only PUBLISHED plans)
 *  - Ownership scope (e.g. MEMBER sees only own schedules; TRAINER only own)
 *  - Relationship scope (active `trainer_assignments` verified from DB state)
 */
@Injectable()
export class WorkoutAuthorizationPolicy {
  async resolveActorScope(
    tx: WorkoutTenantTx,
    actor: WorkoutActor,
  ): Promise<ResolvedWorkoutActorScope> {
    const isAdminOrOwner =
      actor.roles.includes('GYM_OWNER') || actor.roles.includes('GYM_ADMIN');
    const isTrainer = !isAdminOrOwner && actor.roles.includes('TRAINER');
    const isMember = !isAdminOrOwner && !isTrainer && actor.roles.includes('MEMBER');

    let trainerProfileId: string | null = null;
    let memberProfileId: string | null = null;

    if (isTrainer) {
      const trainer = await tx.trainerProfile.findFirst({
        where: { gymId: actor.gymId, userId: actor.userId, deletedAt: null },
        select: { id: true },
      });
      trainerProfileId = trainer?.id ?? null;
    }

    if (isMember) {
      const member = await tx.memberProfile.findFirst({
        where: { gymId: actor.gymId, userId: actor.userId, deletedAt: null },
        select: { id: true },
      });
      memberProfileId = member?.id ?? null;
    }

    return {
      gymId: actor.gymId,
      userId: actor.userId,
      roles: actor.roles,
      isAdminOrOwner,
      isTrainer,
      isMember,
      trainerProfileId,
      memberProfileId,
    };
  }

  /**
   * Authoritative plan visibility predicate applied to BOTH list and detail reads.
   * - GYM_OWNER / GYM_ADMIN / active TRAINER: all lifecycle statuses in their gym.
   * - MEMBER (or any non-admin/non-trainer caller): PUBLISHED plans only.
   */
  planVisibilityWhere(
    scope: ResolvedWorkoutActorScope,
    requestedStatus?: WorkoutPlanStatus,
  ): Prisma.WorkoutPlanWhereInput | null {
    const canViewUnpublished =
      scope.isAdminOrOwner || (scope.isTrainer && scope.trainerProfileId !== null);

    if (canViewUnpublished) {
      return {
        gymId: scope.gymId,
        ...(requestedStatus ? { status: requestedStatus } : {}),
      };
    }

    if (scope.isMember && scope.memberProfileId !== null) {
      if (requestedStatus && requestedStatus !== 'PUBLISHED') {
        return null; // Fail closed: never expose DRAFT / ARCHIVED plans
      }
      return {
        gymId: scope.gymId,
        status: 'PUBLISHED',
      };
    }

    // Fail closed for SUPER_ADMIN, deactivated trainer/member profiles, or unknown roles
    return null;
  }

  /**
   * Authoritative schedule read predicate applied to calendar, list, and detail reads.
   * Returns `null` when caller has no authorized read scope (must yield empty / 404).
   */
  scheduleReadWhere(
    scope: ResolvedWorkoutActorScope,
    opts?: {
      scheduleId?: string;
      requestedTrainerId?: string;
      requestedMemberId?: string;
    },
  ): Prisma.WorkoutScheduleWhereInput | null {
    const base: Prisma.WorkoutScheduleWhereInput = {
      gymId: scope.gymId,
      ...(opts?.scheduleId ? { id: opts.scheduleId } : {}),
    };

    if (scope.isAdminOrOwner) {
      if (opts?.requestedTrainerId) base.trainerId = opts.requestedTrainerId;
      if (opts?.requestedMemberId) base.members = { some: { memberId: opts.requestedMemberId } };
      return base;
    }

    if (scope.isTrainer) {
      if (!scope.trainerProfileId) return null;
      if (opts?.requestedTrainerId && opts.requestedTrainerId !== scope.trainerProfileId) {
        return null;
      }
      base.trainerId = scope.trainerProfileId;
      if (opts?.requestedMemberId) {
        base.members = { some: { memberId: opts.requestedMemberId } };
      }
      return base;
    }

    if (scope.isMember) {
      if (!scope.memberProfileId) return null;
      if (opts?.requestedMemberId && opts.requestedMemberId !== scope.memberProfileId) {
        return null;
      }
      base.members = { some: { memberId: scope.memberProfileId } };
      return base;
    }

    // Fail closed for SUPER_ADMIN or any caller lacking gym-scoped relationship
    return null;
  }

  /**
   * Validates the target trainer for schedule creation or reassignment.
   */
  async assertTrainerAuthorized(
    tx: WorkoutTenantTx,
    scope: ResolvedWorkoutActorScope,
    requestedTrainerId?: string,
  ): Promise<string> {
    if (scope.isAdminOrOwner) {
      if (!requestedTrainerId) {
        const firstTrainer = await tx.trainerProfile.findFirst({
          where: { gymId: scope.gymId, deletedAt: null },
          select: { id: true },
        });
        if (!firstTrainer) {
          throw new BadRequestException({
            errorCode: 'TRAINER_REQUIRED',
            message: 'Please select an active trainer for this workout schedule.',
          });
        }
        return firstTrainer.id;
      }

      const target = await tx.trainerProfile.findFirst({
        where: { gymId: scope.gymId, id: requestedTrainerId, deletedAt: null },
        select: { id: true },
      });
      if (!target) {
        throw new NotFoundException({
          errorCode: 'TRAINER_NOT_FOUND',
          message: 'Selected trainer does not exist or is inactive in this gym.',
        });
      }
      return target.id;
    }

    if (!scope.isTrainer || !scope.trainerProfileId) {
      throw new ForbiddenException({
        errorCode: 'TRAINER_PROFILE_REQUIRED',
        message: 'Only active trainers, admins, or owners can manage workout schedules.',
      });
    }

    if (requestedTrainerId && requestedTrainerId !== scope.trainerProfileId) {
      throw new ForbiddenException({
        errorCode: 'TRAINER_SCOPE_VIOLATION',
        message: 'Trainers cannot assign or reassign schedules to another trainer.',
      });
    }

    return scope.trainerProfileId;
  }

  /**
   * Validates EVERY requested member ID against:
   *  1. Same gym (`gymId`)
   *  2. Not soft-deleted (`deletedAt: null`) and not SUSPENDED/INACTIVE
   *  3. Active `trainer_assignments` row when caller is a TRAINER
   * Rejects the entire request atomically if ANY member fails validation.
   */
  async assertMembersAuthorized(
    tx: WorkoutTenantTx,
    scope: ResolvedWorkoutActorScope,
    trainerId: string,
    rawMemberIds: readonly string[],
  ): Promise<string[]> {
    const uniqueIds = Array.from(new Set(rawMemberIds));
    if (uniqueIds.length === 0) {
      throw new BadRequestException({
        errorCode: 'MEMBER_REQUIRED',
        message: 'At least one member must be assigned.',
      });
    }

    const validMembers = await tx.memberProfile.findMany({
      where: {
        gymId: scope.gymId,
        id: { in: uniqueIds },
        deletedAt: null,
        status: { notIn: ['SUSPENDED', 'INACTIVE'] },
      },
      select: { id: true },
    });
    if (validMembers.length !== uniqueIds.length) {
      throw new BadRequestException({
        errorCode: 'INVALID_MEMBER_IDS',
        message: 'One or more selected members are invalid, inactive, or not in this gym.',
      });
    }

    if (!scope.isAdminOrOwner) {
      const assigned = await tx.trainerAssignment.findMany({
        where: {
          gymId: scope.gymId,
          trainerId,
          memberId: { in: uniqueIds },
          isActive: true,
        },
        select: { memberId: true },
      });
      if (assigned.length !== uniqueIds.length) {
        throw new ForbiddenException({
          errorCode: 'MEMBER_NOT_ASSIGNED',
          message: 'Trainers can only schedule or update workouts for actively assigned members.',
        });
      }
    }

    return uniqueIds;
  }

  /**
   * Authoritative mutation guard for existing schedule rows (update / cancel).
   */
  assertCanMutateSchedule(
    scope: ResolvedWorkoutActorScope,
    scheduleTrainerId: string,
  ): void {
    if (scope.isAdminOrOwner) return;
    if (scope.isTrainer && scope.trainerProfileId && scheduleTrainerId === scope.trainerProfileId) {
      return;
    }
    throw new ForbiddenException({
      errorCode: 'TRAINER_SCOPE_VIOLATION',
      message: 'You are not authorized to modify this workout schedule.',
    });
  }
}
