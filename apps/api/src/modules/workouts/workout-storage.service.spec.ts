import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSION_MATRIX } from '@gym/types';
import type { MediaStorageProvider } from '../../infra/storage.service';
import type { PrismaService } from '../../infra/prisma.service';
import { WorkoutMediaStorageService } from './workout-storage.service';

const GYM_A = '01950000-0000-7000-8000-000000000010';
const EXERCISE_A = '01950000-0000-7000-8000-000000000020';
const MEDIA_A = '01950000-0000-7000-8000-000000000030';

describe('WE-0 Workout Media Storage & RBAC Security', () => {
  it('assigns workout:write_self exclusively to MEMBER and preserves role boundaries', () => {
    expect(ROLE_PERMISSION_MATRIX.MEMBER).toContain('workout:write_self');
    expect(ROLE_PERMISSION_MATRIX.MEMBER).toContain('workout:read_self');
    expect(ROLE_PERMISSION_MATRIX.MEMBER).not.toContain('workout:assign');

    expect(ROLE_PERMISSION_MATRIX.TRAINER).toContain('workout:read');
    expect(ROLE_PERMISSION_MATRIX.TRAINER).toContain('workout:assign');
    expect(ROLE_PERMISSION_MATRIX.TRAINER).not.toContain('workout:write_self');

    expect(ROLE_PERMISSION_MATRIX.GYM_ADMIN).toContain('workout:read');
    expect(ROLE_PERMISSION_MATRIX.GYM_ADMIN).not.toContain('workout:write_self');
    expect(ROLE_PERMISSION_MATRIX.GYM_OWNER).toContain('workout:assign');
    expect(ROLE_PERMISSION_MATRIX.GYM_OWNER).not.toContain('workout:write_self');
    expect(ROLE_PERMISSION_MATRIX.STAFF).not.toContain('workout:assign');
    expect(ROLE_PERMISSION_MATRIX.STAFF).not.toContain('workout:write_self');
    expect(ROLE_PERMISSION_MATRIX.SUPER_ADMIN).not.toContain('workout:read_self');
    expect(ROLE_PERMISSION_MATRIX.SUPER_ADMIN).not.toContain('workout:write_self');
  });

  it('issues 300s presigned upload URL with server-derived quarantine key for valid video/mp4', async () => {
    const createMedia = vi.fn(async () => ({ id: MEDIA_A }));
    const mockPrisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn(async () => 1),
          exercise: {
            findUnique: vi.fn(async () => ({ id: EXERCISE_A, status: 'DRAFT' })),
          },
          exerciseMedia: {
            create: createMedia,
          },
        }),
      ),
    } as unknown as PrismaService;

    const mockStorage: MediaStorageProvider = {
      createPresignedUploadUrl: vi.fn(async () => 'https://s3.example/presigned-put'),
      createPresignedDownloadUrl: vi.fn(async () => 'https://s3.example/presigned-get'),
      headObject: vi.fn(),
      copyObject: vi.fn(),
      deleteObject: vi.fn(async () => undefined),
    };

    const service = new WorkoutMediaStorageService(mockPrisma, mockStorage);
    const issued = await service.createExerciseVideoUploadUrl({
      gymId: GYM_A,
      exerciseId: EXERCISE_A,
      filename: 'squat-9x16.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 12 * 1024 * 1024,
    });

    expect(issued.expiresInSeconds).toBe(300);
    expect(issued.storageKey).toMatch(
      new RegExp(`^quarantine/${GYM_A}/exercises/${EXERCISE_A}/[0-9a-f-]+\\.mp4$`),
    );
    expect(issued.uploadUrl).toBe('https://s3.example/presigned-put');
    expect(createMedia).toHaveBeenCalledTimes(1);
  });

  it('rejects non-mp4 MIME types, wrong extensions, and oversized (>100MB) video uploads', async () => {
    const mockPrisma = {} as unknown as PrismaService;
    const mockStorage = {} as unknown as MediaStorageProvider;
    const service = new WorkoutMediaStorageService(mockPrisma, mockStorage);

    await expect(
      service.createExerciseVideoUploadUrl({
        gymId: GYM_A,
        exerciseId: EXERCISE_A,
        filename: 'video.mov',
        mimeType: 'video/quicktime',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createExerciseVideoUploadUrl({
        gymId: GYM_A,
        exerciseId: EXERCISE_A,
        filename: 'video.webm',
        mimeType: 'video/mp4',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createExerciseVideoUploadUrl({
        gymId: GYM_A,
        exerciseId: EXERCISE_A,
        filename: 'huge.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 101 * 1024 * 1024,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('clamps download URL TTL to 30-600s, scopes by (gymId, exerciseId, mediaId), and enforces READY/PUBLISHED rules', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({
        id: MEDIA_A,
        storageKey: `media/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
        status: 'READY',
        exercise: { status: 'PUBLISHED' },
      })
      .mockResolvedValueOnce({
        id: MEDIA_A,
        storageKey: `media/other-gym/evil.mp4`,
        status: 'READY',
        exercise: { status: 'PUBLISHED' },
      })
      .mockResolvedValueOnce({
        id: MEDIA_A,
        storageKey: `media/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
        status: 'ARCHIVED',
        exercise: { status: 'PUBLISHED' },
      })
      .mockResolvedValueOnce({
        id: MEDIA_A,
        storageKey: `quarantine/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
        status: 'QUARANTINED',
        exercise: { status: 'PUBLISHED' },
      })
      .mockResolvedValueOnce({
        id: MEDIA_A,
        storageKey: `media/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
        status: 'READY',
        exercise: { status: 'DRAFT' },
      });

    const mockPrisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn(async () => 1),
          exerciseMedia: { findFirst },
        }),
      ),
    } as unknown as PrismaService;

    const mockStorage: MediaStorageProvider = {
      createPresignedUploadUrl: vi.fn(),
      createPresignedDownloadUrl: vi.fn(async () => 'https://s3.example/presigned-get'),
      headObject: vi.fn(),
      copyObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    const service = new WorkoutMediaStorageService(mockPrisma, mockStorage);
    const dl = await service.createExerciseVideoDownloadUrl(GYM_A, EXERCISE_A, MEDIA_A, 9999, {
      readyOnly: true,
      publishedExerciseOnly: true,
    });
    expect(dl.expiresInSeconds).toBe(600);
    expect(dl.downloadUrl).toBe('https://s3.example/presigned-get');
    expect(dl.mediaId).toBe(MEDIA_A);

    await expect(
      service.createExerciseVideoDownloadUrl(GYM_A, EXERCISE_A, MEDIA_A, 180),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createExerciseVideoDownloadUrl(GYM_A, EXERCISE_A, MEDIA_A, 180),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.createExerciseVideoDownloadUrl(GYM_A, EXERCISE_A, MEDIA_A, 180, {
        readyOnly: true,
        publishedExerciseOnly: true,
      }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.createExerciseVideoDownloadUrl(GYM_A, EXERCISE_A, MEDIA_A, 180, {
        readyOnly: true,
        publishedExerciseOnly: true,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('verifies HeadObject, promotes via CopyObject to media/ key, updates DB to READY, and rejects duplicate confirm', async () => {
    const updateMany = vi.fn().mockResolvedValueOnce({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValueOnce({});
    const mockPrisma = {
      $transaction: vi
        .fn()
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            exerciseMedia: {
              findFirst: vi.fn(async () => ({
                id: MEDIA_A,
                storageKey: `quarantine/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
                status: 'QUARANTINED',
                exercise: { status: 'DRAFT' },
              })),
            },
          }),
        )
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            $queryRaw: vi.fn(async () => [{ status: 'DRAFT' }]),
            exerciseMedia: {
              updateMany,
              findFirstOrThrow: vi.fn(async () => ({
                id: MEDIA_A,
                mediaType: 'VIDEO_9_16',
                mimeType: 'video/mp4',
                fileSize: BigInt(4096),
                status: 'READY',
                createdAt: new Date('2026-12-19T00:00:00.000Z'),
              })),
            },
            auditLog: { create: auditCreate },
          }),
        )
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            exerciseMedia: {
              findFirst: vi.fn(async () => ({
                id: MEDIA_A,
                storageKey: `media/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
                status: 'READY',
                exercise: { status: 'DRAFT' },
              })),
            },
          }),
        ),
    } as unknown as PrismaService;

    const mockStorage: MediaStorageProvider = {
      createPresignedUploadUrl: vi.fn(),
      createPresignedDownloadUrl: vi.fn(),
      headObject: vi.fn(async () => ({ contentLength: 4096, contentType: 'video/mp4' })),
      copyObject: vi.fn(async () => undefined),
      deleteObject: vi.fn(async () => undefined),
    };

    const service = new WorkoutMediaStorageService(mockPrisma, mockStorage);
    const promoted = await service.confirmExerciseVideoUpload(GYM_A, EXERCISE_A, MEDIA_A, 'user-1');

    expect(promoted.status).toBe('READY');
    expect(updateMany).toHaveBeenCalledWith({
      where: { gymId: GYM_A, exerciseId: EXERCISE_A, id: MEDIA_A, status: 'QUARANTINED' },
      data: {
        storageKey: `media/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
        status: 'READY',
      },
    });
    expect(auditCreate).toHaveBeenCalledTimes(1);
    expect(mockStorage.deleteObject).toHaveBeenCalledWith(
      `quarantine/${GYM_A}/exercises/${EXERCISE_A}/${MEDIA_A}.mp4`,
    );

    await expect(
      service.confirmExerciseVideoUpload(GYM_A, EXERCISE_A, MEDIA_A, 'user-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('archives QUARANTINED ExerciseMedia and throws safe InternalServerErrorException when presigned upload URL fails', async () => {
    const createMedia = vi.fn(async (args: { data: { id: string } }) => ({ id: args.data.id }));
    const updateManyMedia = vi.fn(async () => ({ count: 1 }));
    const executeRaw = vi.fn(async () => 1);

    const mockPrisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: executeRaw,
          exercise: { findUnique: vi.fn(async () => ({ id: EXERCISE_A, status: 'DRAFT' })) },
          exerciseMedia: {
            create: createMedia,
            updateMany: updateManyMedia,
          },
        }),
      ),
    } as unknown as PrismaService;

    const secretMarker = 'AWS_SECRET_ACCESS_KEY=super-secret-token s3://private-bucket';
    const mockStorage: MediaStorageProvider = {
      createPresignedUploadUrl: vi.fn(async () => {
        throw new Error(`S3 signing failed: ${secretMarker}`);
      }),
      createPresignedDownloadUrl: vi.fn(),
      headObject: vi.fn(),
      copyObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const service = new WorkoutMediaStorageService(mockPrisma, mockStorage);
    let caughtError: unknown;
    try {
      await service.createExerciseVideoUploadUrl({
        gymId: GYM_A,
        exerciseId: EXERCISE_A,
        filename: 'squat.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 1024,
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(InternalServerErrorException);
    expect((caughtError as Error).message).toBe('Unable to initialize exercise video upload');
    expect((caughtError as Error).message).not.toContain(secretMarker);

    expect(createMedia).toHaveBeenCalledTimes(1);
    const createdId = (createMedia.mock.calls[0]?.[0] as { data: { id: string } }).data.id;
    expect(updateManyMedia).toHaveBeenCalledWith({
      where: {
        gymId: GYM_A,
        id: createdId,
        status: 'QUARANTINED',
      },
      data: { status: 'ARCHIVED' },
    });
    expect(executeRaw).toHaveBeenCalledTimes(2);
    expect(loggerSpy).toHaveBeenCalledTimes(1);
    expect(loggerSpy.mock.calls[0]?.[0]).not.toContain(secretMarker);

    loggerSpy.mockRestore();
  });

  it('logs cleanup failure safely and still throws InternalServerErrorException if archive update fails', async () => {
    const mockPrisma = {
      $transaction: vi
        .fn()
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            exercise: { findUnique: vi.fn(async () => ({ id: EXERCISE_A, status: 'DRAFT' })) },
            exerciseMedia: {
              create: vi.fn(async () => ({ id: MEDIA_A })),
            },
          }),
        )
        .mockImplementationOnce(async () => {
          throw new Error('DB_CONNECTION_STRING=postgres://user:pass@host/db');
        }),
    } as unknown as PrismaService;

    const mockStorage: MediaStorageProvider = {
      createPresignedUploadUrl: vi.fn(async () => {
        throw new Error('S3 timeout');
      }),
      createPresignedDownloadUrl: vi.fn(),
      headObject: vi.fn(),
      copyObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    const loggerSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const service = new WorkoutMediaStorageService(mockPrisma, mockStorage);
    await expect(
      service.createExerciseVideoUploadUrl({
        gymId: GYM_A,
        exerciseId: EXERCISE_A,
        filename: 'squat.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow(
      new InternalServerErrorException('Unable to initialize exercise video upload'),
    );

    expect(loggerSpy).toHaveBeenCalledTimes(2);
    for (const call of loggerSpy.mock.calls) {
      expect(String(call[0])).not.toContain('postgres://');
      expect(String(call[0])).not.toContain('S3 timeout');
    }

    loggerSpy.mockRestore();
  });

  it('preserves QUARANTINED ExerciseMedia record and returns upload details when presigning succeeds', async () => {
    const updateManyMedia = vi.fn();
    const mockPrisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn(async () => 1),
          exercise: { findUnique: vi.fn(async () => ({ id: EXERCISE_A, status: 'DRAFT' })) },
          exerciseMedia: {
            create: vi.fn(async () => ({ id: MEDIA_A })),
            updateMany: updateManyMedia,
          },
        }),
      ),
    } as unknown as PrismaService;

    const mockStorage: MediaStorageProvider = {
      createPresignedUploadUrl: vi.fn(async () => 'https://s3.example/presigned-put-ok'),
      createPresignedDownloadUrl: vi.fn(),
      headObject: vi.fn(),
      copyObject: vi.fn(),
      deleteObject: vi.fn(),
    };

    const service = new WorkoutMediaStorageService(mockPrisma, mockStorage);
    const result = await service.createExerciseVideoUploadUrl({
      gymId: GYM_A,
      exerciseId: EXERCISE_A,
      filename: 'squat.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 2048,
    });

    expect(result.uploadUrl).toBe('https://s3.example/presigned-put-ok');
    expect(result.expiresInSeconds).toBe(300);
    expect(result.storageKey).toBe(
      `quarantine/${GYM_A}/exercises/${EXERCISE_A}/${result.mediaId}.mp4`,
    );
    expect(updateManyMedia).not.toHaveBeenCalled();
  });
});
