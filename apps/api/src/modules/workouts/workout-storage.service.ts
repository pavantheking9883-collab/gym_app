import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ExerciseMediaDto } from '@gym/types';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import {
  MEDIA_STORAGE_PROVIDER_TOKEN,
  type MediaStorageProvider,
} from '../../infra/storage.service';
import { PrismaService } from '../../infra/prisma.service';

export interface IssueExerciseVideoUploadParams {
  gymId: string;
  exerciseId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface IssuedExerciseVideoUpload {
  mediaId: string;
  storageKey: string;
  uploadUrl: string;
  expiresInSeconds: 300;
}

const MAX_WORKOUT_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB

@Injectable()
export class WorkoutMediaStorageService {
  private readonly logger = new Logger(WorkoutMediaStorageService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MEDIA_STORAGE_PROVIDER_TOKEN) private readonly storage: MediaStorageProvider,
  ) {}

  async createExerciseVideoUploadUrl(
    params: IssueExerciseVideoUploadParams,
  ): Promise<IssuedExerciseVideoUpload> {
    if (params.mimeType !== 'video/mp4') {
      throw new BadRequestException('Workout exercise videos must use video/mp4');
    }
    if (!params.filename.toLowerCase().endsWith('.mp4')) {
      throw new BadRequestException('Workout exercise videos must use the .mp4 extension');
    }
    if (params.sizeBytes <= 0 || params.sizeBytes > MAX_WORKOUT_VIDEO_BYTES) {
      throw new BadRequestException('Workout exercise video size must be between 1 byte and 100MB');
    }

    const mediaId = generateUuidV7();
    // Server-derived quarantine key; client-supplied keys are never trusted
    const storageKey = `quarantine/${params.gymId}/exercises/${params.exerciseId}/${mediaId}.mp4`;

    await runWithTenantContext(this.prisma, params.gymId, async (tx) => {
      const exercise = await tx.exercise.findUnique({
        where: { gymId_id: { gymId: params.gymId, id: params.exerciseId } },
        select: { id: true, status: true },
      });
      if (!exercise) {
        throw new NotFoundException('Exercise not found in tenant');
      }
      if (exercise.status !== 'DRAFT') {
        throw new ConflictException('Exercise media can only be uploaded for DRAFT exercises');
      }

      await tx.exerciseMedia.create({
        data: {
          id: mediaId,
          gymId: params.gymId,
          exerciseId: params.exerciseId,
          storageKey,
          mediaType: 'VIDEO_9_16',
          mimeType: 'video/mp4',
          fileSize: BigInt(params.sizeBytes),
          status: 'QUARANTINED',
        },
      });
    });

    let uploadUrl: string;
    try {
      uploadUrl = await this.storage.createPresignedUploadUrl({
        gymId: params.gymId,
        objectKey: storageKey,
        filename: `${mediaId}.mp4`,
        mimeType: 'video/mp4',
        sizeBytes: params.sizeBytes,
      });
    } catch (error) {
      this.logger.error(
        `Presigned upload URL generation failed for exercise=${params.exerciseId} media=${mediaId} gym=${params.gymId}: ${error instanceof Error ? error.name : 'UnknownError'}`,
      );

      try {
        await runWithTenantContext(this.prisma, params.gymId, async (tx) => {
          await tx.exerciseMedia.updateMany({
            where: {
              gymId: params.gymId,
              id: mediaId,
              status: 'QUARANTINED',
            },
            data: { status: 'ARCHIVED' },
          });
        });
      } catch (cleanupError) {
        this.logger.error(
          `Failed to archive quarantined ExerciseMedia after presign failure for media=${mediaId} gym=${params.gymId}: ${cleanupError instanceof Error ? cleanupError.name : 'UnknownError'}`,
        );
      }

      throw new InternalServerErrorException('Unable to initialize exercise video upload');
    }

    return {
      mediaId,
      storageKey,
      uploadUrl,
      expiresInSeconds: 300,
    };
  }

  async confirmExerciseVideoUpload(
    gymId: string,
    exerciseId: string,
    mediaId: string,
    actorUserId: string,
  ): Promise<ExerciseMediaDto> {
    const initial = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const media = await tx.exerciseMedia.findFirst({
        where: { gymId, exerciseId, id: mediaId },
        select: {
          id: true,
          storageKey: true,
          status: true,
          exercise: { select: { status: true } },
        },
      });
      if (!media) {
        throw new NotFoundException('Exercise media not found in tenant');
      }
      if (media.exercise.status !== 'DRAFT') {
        throw new ConflictException('Exercise media can only be confirmed for DRAFT exercises');
      }
      if (media.status !== 'QUARANTINED') {
        throw new ConflictException('Exercise media is already confirmed or archived');
      }
      return { storageKey: media.storageKey };
    });

    let metadata: { contentLength: number; contentType: string | null };
    try {
      metadata = await this.storage.headObject(initial.storageKey);
    } catch (error) {
      this.logger.error(
        `HeadObject verification failed for exercise=${exerciseId} media=${mediaId} gym=${gymId}: ${error instanceof Error ? error.name : 'UnknownError'}`,
      );
      throw new BadRequestException('Uploaded exercise video object could not be verified');
    }

    if (metadata.contentLength <= 0 || metadata.contentLength > MAX_WORKOUT_VIDEO_BYTES) {
      throw new BadRequestException('Uploaded exercise video size is outside allowed bounds');
    }
    if (metadata.contentType !== 'video/mp4') {
      throw new BadRequestException('Uploaded exercise video must have video/mp4 content type');
    }

    const finalKey = `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`;
    try {
      await this.storage.copyObject(initial.storageKey, finalKey);
    } catch (error) {
      this.logger.error(
        `CopyObject promotion failed for exercise=${exerciseId} media=${mediaId} gym=${gymId}: ${error instanceof Error ? error.name : 'UnknownError'}`,
      );
      throw new InternalServerErrorException('Unable to promote verified exercise video');
    }

    const updated = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const parentRows = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text AS status
        FROM "public"."exercises"
        WHERE "gym_id" = ${gymId}::uuid AND "id" = ${exerciseId}::uuid
        FOR SHARE
      `;
      if (parentRows.length === 0) {
        throw new NotFoundException('Exercise not found in tenant');
      }
      if (parentRows[0]?.status !== 'DRAFT') {
        throw new ConflictException('Exercise media can only be confirmed for DRAFT exercises');
      }

      const result = await tx.exerciseMedia.updateMany({
        where: { gymId, exerciseId, id: mediaId, status: 'QUARANTINED' },
        data: { storageKey: finalKey, status: 'READY' },
      });
      if (result.count === 0) {
        throw new ConflictException('Exercise media is already confirmed or archived');
      }

      const promoted = await tx.exerciseMedia.findFirstOrThrow({
        where: { gymId, exerciseId, id: mediaId },
        select: {
          id: true,
          mediaType: true,
          mimeType: true,
          fileSize: true,
          status: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'WORKOUT_EXERCISE_MEDIA_READY',
          targetType: 'EXERCISE_MEDIA',
          targetId: mediaId,
          metadata: { exerciseId },
        },
      });

      return promoted;
    });

    try {
      await this.storage.deleteObject(initial.storageKey);
    } catch (cleanupError) {
      this.logger.warn(
        `Best-effort quarantine cleanup failed for media=${mediaId} gym=${gymId}: ${cleanupError instanceof Error ? cleanupError.name : 'UnknownError'}`,
      );
    }

    return {
      id: updated.id,
      mediaType: updated.mediaType,
      mimeType: updated.mimeType,
      fileSize: Number(updated.fileSize),
      status: updated.status,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async createExerciseVideoDownloadUrl(
    gymId: string,
    exerciseId: string,
    mediaId?: string,
    expiresInSec = 180,
    options: { readyOnly?: boolean; publishedExerciseOnly?: boolean } = {},
  ): Promise<{ mediaId: string; downloadUrl: string; expiresInSeconds: number }> {
    const media = await runWithTenantContext(this.prisma, gymId, (tx) =>
      tx.exerciseMedia.findFirst({
        where: {
          gymId,
          exerciseId,
          ...(mediaId ? { id: mediaId } : {}),
          ...(options.readyOnly ? { status: 'READY' } : { status: { not: 'ARCHIVED' } }),
          ...(options.publishedExerciseOnly ? { exercise: { status: 'PUBLISHED' } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          storageKey: true,
          status: true,
          exercise: { select: { status: true } },
        },
      }),
    );

    if (!media || media.status === 'ARCHIVED') {
      throw new NotFoundException('Exercise media not found in tenant');
    }
    if (options.readyOnly && media.status !== 'READY') {
      throw new NotFoundException('Ready exercise media not found in tenant');
    }
    if (options.publishedExerciseOnly && media.exercise.status !== 'PUBLISHED') {
      throw new NotFoundException('Published exercise media not found in tenant');
    }

    const expectedQuarantinePrefix = `quarantine/${gymId}/exercises/${exerciseId}/`;
    const expectedReadyPrefix = `media/${gymId}/exercises/${exerciseId}/`;
    if (
      !media.storageKey.startsWith(expectedReadyPrefix) &&
      (!media.storageKey.startsWith(expectedQuarantinePrefix) || options.readyOnly)
    ) {
      throw new BadRequestException('Invalid tenant media storage key');
    }

    const safeTtl = Math.min(Math.max(expiresInSec, 30), 600);
    const downloadUrl = await this.storage.createPresignedDownloadUrl(media.storageKey, safeTtl);
    return { mediaId: media.id, downloadUrl, expiresInSeconds: safeTtl };
  }
}
