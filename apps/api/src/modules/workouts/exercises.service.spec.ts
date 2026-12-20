import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PERMISSIONS_KEY } from '../identity/rbac/rbac.decorators';
import type { PrismaService } from '../../infra/prisma.service';
import { ExercisesController } from './exercises.controller';
import { ExercisesService } from './exercises.service';

const GYM_A = '01950000-0000-7000-8000-000000000010';
const EXERCISE_A = '01950000-0000-7000-8000-000000000020';
const USER_A = '01950000-0000-7000-8000-000000000030';

describe('WE-1 ExercisesService & ExercisesController Security', () => {
  it('rejects in-place updates on PUBLISHED exercises and clones to a new DRAFT with a new ID', async () => {
    const createMock = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      ...data,
      secondaryMuscleGroups: data.secondaryMuscleGroups ?? [],
      equipment: data.equipment ?? [],
      instructions: data.instructions ?? [],
      commonMistakes: data.commonMistakes ?? [],
      alternativeExercises: data.alternativeExercises ?? [],
      createdAt: new Date('2026-12-19T00:00:00.000Z'),
      updatedAt: new Date('2026-12-19T00:00:00.000Z'),
      media: [],
    }));
    const auditCreate = vi.fn(async () => ({}));

    const mockPrisma = {
      $transaction: vi
        .fn()
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            exercise: {
              findUnique: vi.fn(async () => ({ id: EXERCISE_A, status: 'PUBLISHED' })),
            },
          }),
        )
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            exercise: {
              findUnique: vi.fn(async () => ({
                id: EXERCISE_A,
                gymId: GYM_A,
                name: 'Goblet Squat',
                description: 'Squat with dumbbell',
                mode: 'STRENGTH',
                primaryMuscleGroup: 'Quads',
                secondaryMuscleGroups: ['Glutes'],
                equipment: ['Dumbbell'],
                difficulty: 'BEGINNER',
                instructions: ['Hold dumbbell', 'Squat down'],
                postureGuidance: 'Chest up',
                commonMistakes: ['Knees caving in'],
                safetyInstructions: 'Keep heels flat',
                alternativeExercises: [],
                status: 'PUBLISHED',
              })),
              create: createMock,
            },
            auditLog: { create: auditCreate },
          }),
        ),
    } as unknown as PrismaService;

    const service = new ExercisesService(mockPrisma);

    await expect(
      service.updateDraftExercise(GYM_A, EXERCISE_A, USER_A, { name: 'Tampered' }),
    ).rejects.toThrow(ConflictException);

    const cloned = await service.cloneExerciseToDraft(GYM_A, EXERCISE_A, USER_A);
    expect(cloned.id).not.toBe(EXERCISE_A);
    expect(cloned.status).toBe('DRAFT');
    expect(cloned.name).toBe('Goblet Squat');
    expect(auditCreate).toHaveBeenCalledTimes(1);
  });

  it('enforces exact @RequirePermissions metadata on ExercisesController endpoints', () => {
    const getPerms = (method: keyof ExercisesController) =>
      Reflect.getMetadata(PERMISSIONS_KEY, ExercisesController.prototype[method]);

    expect(getPerms('createExercise')).toEqual(['workout:assign']);
    expect(getPerms('updateDraftExercise')).toEqual(['workout:assign']);
    expect(getPerms('cloneExercise')).toEqual(['workout:assign']);
    expect(getPerms('publishExercise')).toEqual(['workout:assign']);
    expect(getPerms('archiveExercise')).toEqual(['workout:assign']);
    expect(getPerms('createVideoUploadUrl')).toEqual(['workout:assign']);
    expect(getPerms('confirmVideoUpload')).toEqual(['workout:assign']);

    expect(getPerms('listExercises')).toEqual(['workout:read']);
    expect(getPerms('getExercise')).toEqual(['workout:read']);
    expect(getPerms('getExerciseVideoUrl')).toEqual(['workout:read']);

    expect(getPerms('listPublishedExercisesForMember')).toEqual(['workout:read_self']);
    expect(getPerms('getPublishedExerciseForMember')).toEqual(['workout:read_self']);
    expect(getPerms('getPublishedExerciseVideoUrlForMember')).toEqual(['workout:read_self']);
  });
});
