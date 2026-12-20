import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ExerciseDetailDto,
  ExerciseLifecycleStatus,
  ExerciseMediaLifecycleStatus,
  ExerciseSummaryDto,
  PaginatedExercisesResponseDto,
} from '@gym/types';
import type { CreateExerciseInput, ListExercisesQuery, UpdateExerciseInput } from '@gym/validation';
import { generateUuidV7, type Prisma, runWithTenantContext } from '@gym/database';
import { PrismaService } from '../../infra/prisma.service';

@Injectable()
export class ExercisesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private toLifecycleStatus(status: string): ExerciseLifecycleStatus {
    if (status === 'ACTIVE') {
      return 'PUBLISHED';
    }
    return status as ExerciseLifecycleStatus;
  }

  private toSummaryDto(row: {
    id: string;
    gymId: string;
    name: string;
    description: string | null;
    mode: string;
    primaryMuscleGroup: string;
    secondaryMuscleGroups: string[];
    equipment: string[];
    difficulty: string;
    status: string;
    createdAt: Date;
    updatedAt: Date;
    media: Array<{ status: string }>;
  }): ExerciseSummaryDto {
    return {
      id: row.id,
      gymId: row.gymId,
      name: row.name,
      description: row.description,
      mode: row.mode as ExerciseSummaryDto['mode'],
      primaryMuscleGroup: row.primaryMuscleGroup,
      secondaryMuscleGroups: row.secondaryMuscleGroups,
      equipment: row.equipment,
      difficulty: row.difficulty as ExerciseSummaryDto['difficulty'],
      status: this.toLifecycleStatus(row.status),
      hasReadyVideo: row.media.some((m) => m.status === 'READY'),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toDetailDto(
    row: {
      id: string;
      gymId: string;
      name: string;
      description: string | null;
      mode: string;
      primaryMuscleGroup: string;
      secondaryMuscleGroups: string[];
      equipment: string[];
      difficulty: string;
      instructions: string[];
      postureGuidance: string | null;
      commonMistakes: string[];
      safetyInstructions: string | null;
      alternativeExercises: string[];
      status: string;
      createdAt: Date;
      updatedAt: Date;
      media: Array<{
        id: string;
        mediaType: string;
        mimeType: string;
        fileSize: bigint;
        status: string;
        createdAt: Date;
      }>;
    },
    readyMediaOnly: boolean,
  ): ExerciseDetailDto {
    const visibleMedia = readyMediaOnly ? row.media.filter((m) => m.status === 'READY') : row.media;

    return {
      ...this.toSummaryDto(row),
      instructions: row.instructions,
      postureGuidance: row.postureGuidance,
      commonMistakes: row.commonMistakes,
      safetyInstructions: row.safetyInstructions,
      alternativeExerciseIds: row.alternativeExercises,
      media: visibleMedia.map((m) => ({
        id: m.id,
        mediaType: m.mediaType,
        mimeType: m.mimeType,
        fileSize: Number(m.fileSize),
        status: m.status as ExerciseMediaLifecycleStatus,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  private async validateAlternativeExercises(
    tx: Prisma.TransactionClient,
    gymId: string,
    exerciseId: string,
    alternativeIds: string[],
  ): Promise<string[]> {
    const uniqueIds = Array.from(new Set(alternativeIds));
    if (uniqueIds.includes(exerciseId)) {
      throw new BadRequestException('An exercise cannot reference itself as an alternative');
    }
    if (uniqueIds.length === 0) {
      return [];
    }

    const found = await tx.exercise.findMany({
      where: {
        gymId,
        id: { in: uniqueIds },
        status: { not: 'ARCHIVED' },
      },
      select: { id: true },
    });
    if (found.length !== uniqueIds.length) {
      throw new BadRequestException(
        'All alternative exercises must exist as non-archived exercises in the same gym',
      );
    }
    return uniqueIds;
  }

  async createExercise(
    gymId: string,
    actorUserId: string,
    input: CreateExerciseInput,
  ): Promise<ExerciseDetailDto> {
    const exerciseId = generateUuidV7();
    const created = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const altIds = await this.validateAlternativeExercises(
        tx,
        gymId,
        exerciseId,
        input.alternativeExerciseIds,
      );

      const row = await tx.exercise.create({
        data: {
          id: exerciseId,
          gymId,
          name: input.name,
          description: input.description ?? null,
          mode: input.mode,
          primaryMuscleGroup: input.primaryMuscleGroup,
          secondaryMuscleGroups: input.secondaryMuscleGroups,
          equipment: input.equipment,
          difficulty: input.difficulty,
          instructions: input.instructions,
          postureGuidance: input.postureGuidance ?? null,
          commonMistakes: input.commonMistakes,
          safetyInstructions: input.safetyInstructions ?? null,
          alternativeExercises: altIds,
          status: 'DRAFT',
          createdBy: actorUserId,
        },
        include: {
          media: {
            select: {
              id: true,
              mediaType: true,
              mimeType: true,
              fileSize: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_EXERCISE_CREATED',
          targetType: 'EXERCISE',
          targetId: exerciseId,
          metadata: { mode: input.mode, status: 'DRAFT' },
        },
      });

      return row;
    });

    return this.toDetailDto(created, false);
  }

  async listExercises(
    gymId: string,
    query: ListExercisesQuery,
    publishedOnly: boolean,
  ): Promise<PaginatedExercisesResponseDto> {
    const effectiveStatus = publishedOnly ? 'PUBLISHED' : query.status;
    const where: Prisma.ExerciseWhereInput = {
      gymId,
      ...(effectiveStatus
        ? { status: effectiveStatus }
        : { status: { in: ['DRAFT', 'PUBLISHED', 'ARCHIVED'] } }),
      ...(query.mode ? { mode: query.mode } : {}),
      ...(query.difficulty ? { difficulty: query.difficulty } : {}),
      ...(query.primaryMuscleGroup
        ? {
            primaryMuscleGroup: {
              contains: query.primaryMuscleGroup,
              mode: 'insensitive',
            },
          }
        : {}),
      ...(query.equipment ? { equipment: { has: query.equipment } } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
              { primaryMuscleGroup: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.pageSize;
    const [items, total] = await runWithTenantContext(this.prisma, gymId, (tx) =>
      Promise.all([
        tx.exercise.findMany({
          where,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip,
          take: query.pageSize,
          select: {
            id: true,
            gymId: true,
            name: true,
            description: true,
            mode: true,
            primaryMuscleGroup: true,
            secondaryMuscleGroups: true,
            equipment: true,
            difficulty: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            media: { select: { status: true } },
          },
        }),
        tx.exercise.count({ where }),
      ]),
    );

    return {
      items: items.map((row) => this.toSummaryDto(row)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getExercise(
    gymId: string,
    exerciseId: string,
    publishedOnly: boolean,
  ): Promise<ExerciseDetailDto> {
    const row = await runWithTenantContext(this.prisma, gymId, (tx) =>
      tx.exercise.findFirst({
        where: {
          gymId,
          id: exerciseId,
          ...(publishedOnly ? { status: 'PUBLISHED' } : { status: { not: 'ACTIVE' } }),
        },
        include: {
          media: {
            select: {
              id: true,
              mediaType: true,
              mimeType: true,
              fileSize: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
    );

    if (!row) {
      throw new NotFoundException('Exercise not found in tenant');
    }

    return this.toDetailDto(row, publishedOnly);
  }

  async updateDraftExercise(
    gymId: string,
    exerciseId: string,
    actorUserId: string,
    input: UpdateExerciseInput,
  ): Promise<ExerciseDetailDto> {
    const updated = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const existing = await tx.exercise.findUnique({
        where: { gymId_id: { gymId, id: exerciseId } },
        select: { id: true, status: true },
      });
      if (!existing) {
        throw new NotFoundException('Exercise not found in tenant');
      }
      if (existing.status !== 'DRAFT') {
        throw new ConflictException(
          'Published or archived exercises are immutable; clone to a new DRAFT to make changes',
        );
      }

      const altIds =
        input.alternativeExerciseIds !== undefined
          ? await this.validateAlternativeExercises(
              tx,
              gymId,
              exerciseId,
              input.alternativeExerciseIds,
            )
          : undefined;

      const row = await tx.exercise.update({
        where: { gymId_id: { gymId, id: exerciseId } },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.mode !== undefined ? { mode: input.mode } : {}),
          ...(input.primaryMuscleGroup !== undefined
            ? { primaryMuscleGroup: input.primaryMuscleGroup }
            : {}),
          ...(input.secondaryMuscleGroups !== undefined
            ? { secondaryMuscleGroups: input.secondaryMuscleGroups }
            : {}),
          ...(input.equipment !== undefined ? { equipment: input.equipment } : {}),
          ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
          ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
          ...(input.postureGuidance !== undefined
            ? { postureGuidance: input.postureGuidance }
            : {}),
          ...(input.commonMistakes !== undefined ? { commonMistakes: input.commonMistakes } : {}),
          ...(input.safetyInstructions !== undefined
            ? { safetyInstructions: input.safetyInstructions }
            : {}),
          ...(altIds !== undefined ? { alternativeExercises: altIds } : {}),
        },
        include: {
          media: {
            select: {
              id: true,
              mediaType: true,
              mimeType: true,
              fileSize: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_EXERCISE_UPDATED',
          targetType: 'EXERCISE',
          targetId: exerciseId,
          metadata: { fields: Object.keys(input) },
        },
      });

      return row;
    });

    return this.toDetailDto(updated, false);
  }

  async cloneExerciseToDraft(
    gymId: string,
    sourceExerciseId: string,
    actorUserId: string,
  ): Promise<ExerciseDetailDto> {
    const newId = generateUuidV7();
    const cloned = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const source = await tx.exercise.findUnique({
        where: { gymId_id: { gymId, id: sourceExerciseId } },
      });
      if (!source) {
        throw new NotFoundException('Source exercise not found in tenant');
      }

      const row = await tx.exercise.create({
        data: {
          id: newId,
          gymId,
          name: source.name,
          description: source.description,
          mode: source.mode,
          primaryMuscleGroup: source.primaryMuscleGroup,
          secondaryMuscleGroups: source.secondaryMuscleGroups,
          equipment: source.equipment,
          difficulty: source.difficulty,
          instructions: source.instructions,
          postureGuidance: source.postureGuidance,
          commonMistakes: source.commonMistakes,
          safetyInstructions: source.safetyInstructions,
          alternativeExercises: source.alternativeExercises.filter((id) => id !== newId),
          status: 'DRAFT',
          createdBy: actorUserId,
        },
        include: {
          media: {
            select: {
              id: true,
              mediaType: true,
              mimeType: true,
              fileSize: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_EXERCISE_CLONED',
          targetType: 'EXERCISE',
          targetId: newId,
          metadata: { sourceExerciseId },
        },
      });

      return row;
    });

    return this.toDetailDto(cloned, false);
  }

  async publishExercise(
    gymId: string,
    exerciseId: string,
    actorUserId: string,
  ): Promise<ExerciseDetailDto> {
    const published = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text AS status
        FROM "public"."exercises"
        WHERE "gym_id" = ${gymId}::uuid AND "id" = ${exerciseId}::uuid
        FOR UPDATE
      `;
      if (rows.length === 0) {
        throw new NotFoundException('Exercise not found in tenant');
      }
      if (rows[0]?.status !== 'DRAFT') {
        throw new ConflictException('Only DRAFT exercises can be published');
      }

      const row = await tx.exercise.update({
        where: { gymId_id: { gymId, id: exerciseId } },
        data: { status: 'PUBLISHED' },
        include: {
          media: {
            select: {
              id: true,
              mediaType: true,
              mimeType: true,
              fileSize: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_EXERCISE_PUBLISHED',
          targetType: 'EXERCISE',
          targetId: exerciseId,
        },
      });

      return row;
    });

    return this.toDetailDto(published, false);
  }

  async archiveExercise(
    gymId: string,
    exerciseId: string,
    actorUserId: string,
  ): Promise<ExerciseDetailDto> {
    const archived = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text AS status
        FROM "public"."exercises"
        WHERE "gym_id" = ${gymId}::uuid AND "id" = ${exerciseId}::uuid
        FOR UPDATE
      `;
      if (rows.length === 0) {
        throw new NotFoundException('Exercise not found in tenant');
      }
      if (rows[0]?.status === 'ARCHIVED') {
        throw new ConflictException('Exercise is already archived');
      }

      const row = await tx.exercise.update({
        where: { gymId_id: { gymId, id: exerciseId } },
        data: { status: 'ARCHIVED' },
        include: {
          media: {
            select: {
              id: true,
              mediaType: true,
              mimeType: true,
              fileSize: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_EXERCISE_ARCHIVED',
          targetType: 'EXERCISE',
          targetId: exerciseId,
        },
      });

      return row;
    });

    return this.toDetailDto(archived, false);
  }
}
