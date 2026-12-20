import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type {
  MemberAccountStatus,
  TrainerAssignedMemberDto,
  TrainerAssignmentDto,
  TrainerSummaryDto,
} from '@gym/types';
import { PrismaService } from '../../infra/prisma.service';

@Injectable()
export class TrainerAssignmentsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listTrainers(gymId: string): Promise<TrainerSummaryDto[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.trainerProfile.findMany({
        where: {
          gymId,
          deletedAt: null,
          user: { isActive: true, suspendedAt: null, deletedAt: null },
        },
        orderBy: { fullName: 'asc' },
        select: {
          id: true,
          fullName: true,
          specializations: true,
          isAcceptingClients: true,
        },
      });
      return rows;
    });
  }

  async assignTrainer(
    gymId: string,
    actorUserId: string,
    memberId: string,
    trainerId: string,
  ): Promise<TrainerAssignmentDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      // Lock the member row to serialize concurrent assignments for the same member
      const lockedMembers = await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>`
        SELECT id, deleted_at
        FROM member_profiles
        WHERE gym_id = ${gymId}::uuid AND id = ${memberId}::uuid
        FOR UPDATE
      `;
      const member = lockedMembers[0];
      if (!member || member.deleted_at !== null) {
        throw new NotFoundException({
          errorCode: 'MEMBER_PROFILE_NOT_FOUND',
          message: 'Member profile not found',
        });
      }

      const trainer = await tx.trainerProfile.findUnique({
        where: { gymId_id: { gymId, id: trainerId } },
        select: {
          id: true,
          fullName: true,
          isAcceptingClients: true,
          deletedAt: true,
          user: {
            select: {
              isActive: true,
              suspendedAt: true,
              deletedAt: true,
            },
          },
        },
      });

      if (
        !trainer ||
        trainer.deletedAt !== null ||
        !trainer.isAcceptingClients ||
        !trainer.user.isActive ||
        trainer.user.suspendedAt !== null ||
        trainer.user.deletedAt !== null
      ) {
        throw new BadRequestException({
          errorCode: 'INVALID_OR_INACTIVE_TRAINER',
          message: 'Selected trainer is not active or not accepting clients in this gym',
        });
      }

      const now = new Date();
      const existingActive = await tx.trainerAssignment.findFirst({
        where: { gymId, memberId, isActive: true },
        select: { id: true, trainerId: true },
      });

      if (existingActive) {
        if (existingActive.trainerId === trainerId) {
          throw new ConflictException({
            errorCode: 'TRAINER_ALREADY_ASSIGNED',
            message: 'Trainer is already actively assigned to this member',
          });
        }

        await tx.trainerAssignment.update({
          where: { id: existingActive.id },
          data: { isActive: false, unassignedAt: now },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId,
            action: 'TRAINER_UNASSIGNED',
            targetType: 'trainer_assignment',
            targetId: existingActive.id,
            metadata: {
              memberId,
              trainerId: existingActive.trainerId,
              previousIsActive: true,
              newIsActive: false,
              reason: 'REASSIGNED',
            },
          },
        });
      }

      const created = await tx.trainerAssignment.create({
        data: {
          id: generateUuidV7(),
          gymId,
          trainerId,
          memberId,
          isActive: true,
          assignedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'TRAINER_ASSIGNED',
          targetType: 'trainer_assignment',
          targetId: created.id,
          metadata: {
            memberId,
            trainerId,
            previousTrainerId: existingActive?.trainerId ?? null,
            newIsActive: true,
          },
        },
      });

      return {
        id: created.id,
        gymId: created.gymId,
        trainerId: created.trainerId,
        trainerName: trainer.fullName,
        memberId: created.memberId,
        isActive: created.isActive,
        assignedAt: created.assignedAt.toISOString(),
        unassignedAt: null,
      };
    });
  }

  async revokeAssignment(
    gymId: string,
    actorUserId: string,
    memberId: string,
    assignmentId: string,
  ): Promise<TrainerAssignmentDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      // Lock the member row to serialize concurrent assignment/revocation operations
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM member_profiles
        WHERE gym_id = ${gymId}::uuid AND id = ${memberId}::uuid
        FOR UPDATE
      `;

      const existing = await tx.trainerAssignment.findFirst({
        where: { id: assignmentId, gymId, memberId },
        select: {
          id: true,
          gymId: true,
          trainerId: true,
          memberId: true,
          isActive: true,
          assignedAt: true,
          trainer: { select: { fullName: true } },
        },
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'TRAINER_ASSIGNMENT_NOT_FOUND',
          message: 'Trainer assignment not found',
        });
      }

      if (!existing.isActive) {
        throw new BadRequestException({
          errorCode: 'TRAINER_ASSIGNMENT_ALREADY_REVOKED',
          message: 'Trainer assignment is already revoked',
        });
      }

      const now = new Date();
      const res = await tx.trainerAssignment.updateMany({
        where: { id: existing.id, gymId, memberId, isActive: true },
        data: { isActive: false, unassignedAt: now },
      });

      if (res.count !== 1) {
        throw new BadRequestException({
          errorCode: 'TRAINER_ASSIGNMENT_ALREADY_REVOKED',
          message: 'Trainer assignment is already revoked',
        });
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'TRAINER_UNASSIGNED',
          targetType: 'trainer_assignment',
          targetId: existing.id,
          metadata: {
            memberId,
            trainerId: existing.trainerId,
            previousIsActive: true,
            newIsActive: false,
          },
        },
      });

      return {
        id: existing.id,
        gymId: existing.gymId,
        trainerId: existing.trainerId,
        trainerName: existing.trainer.fullName,
        memberId: existing.memberId,
        isActive: false,
        assignedAt: existing.assignedAt.toISOString(),
        unassignedAt: now.toISOString(),
      };
    });
  }

  async getMyAssignedMembers(
    gymId: string,
    authenticatedUserId: string,
  ): Promise<TrainerAssignedMemberDto[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const assignments = await tx.trainerAssignment.findMany({
        where: {
          gymId,
          isActive: true,
          trainer: {
            gymId,
            userId: authenticatedUserId,
            deletedAt: null,
            user: {
              isActive: true,
              suspendedAt: null,
              deletedAt: null,
            },
          },
          member: {
            gymId,
            deletedAt: null,
          },
        },
        orderBy: { assignedAt: 'desc' },
        select: {
          id: true,
          assignedAt: true,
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

      return assignments.map((row) => ({
        assignmentId: row.id,
        memberId: row.member.id,
        memberCode: row.member.memberCode,
        fullName: row.member.fullName,
        status: row.member.status as MemberAccountStatus,
        branchName: row.member.branch?.name ?? null,
        assignedAt: row.assignedAt.toISOString(),
      }));
    });
  }
}
