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
  type CreateExerciseInput,
  type CreateExerciseVideoUploadInput,
  type ExerciseVideoUrlQuery,
  type ListExercisesQuery,
  type UpdateExerciseInput,
  createExerciseSchema,
  createExerciseVideoUploadSchema,
  exerciseVideoUrlQuerySchema,
  listExercisesQuerySchema,
  updateExerciseSchema,
} from '@gym/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequirePermissions } from '../identity/rbac/rbac.decorators';
import { RbacAuthorizationService } from '../identity/rbac/rbac-authorization.service';
import { ExercisesService } from './exercises.service';
import { WorkoutMediaStorageService } from './workout-storage.service';

@Controller('workouts')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class ExercisesController {
  constructor(
    @Inject(ExercisesService) private readonly exercisesService: ExercisesService,
    @Inject(WorkoutMediaStorageService)
    private readonly mediaStorage: WorkoutMediaStorageService,
    @Inject(RbacAuthorizationService) private readonly rbacAuth: RbacAuthorizationService,
  ) {}

  @Post('exercises')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('workout:assign')
  async createExercise(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(createExerciseSchema)) body: CreateExerciseInput,
  ) {
    return this.exercisesService.createExercise(req.user!.gymId, req.user!.userId, body);
  }

  @Get('exercises')
  @RequirePermissions('workout:read')
  async listExercises(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(listExercisesQuerySchema)) query: ListExercisesQuery,
  ) {
    return this.exercisesService.listExercises(req.user!.gymId, query, false);
  }

  @Get('exercises/:id')
  @RequirePermissions('workout:read')
  async getExercise(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.exercisesService.getExercise(req.user!.gymId, id, false);
  }

  @Patch('exercises/:id')
  @RequirePermissions('workout:assign')
  async updateDraftExercise(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateExerciseSchema)) body: UpdateExerciseInput,
  ) {
    return this.exercisesService.updateDraftExercise(req.user!.gymId, id, req.user!.userId, body);
  }

  @Post('exercises/:id/clone')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('workout:assign')
  async cloneExercise(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.exercisesService.cloneExerciseToDraft(req.user!.gymId, id, req.user!.userId);
  }

  @Post('exercises/:id/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workout:assign')
  async publishExercise(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.exercisesService.publishExercise(req.user!.gymId, id, req.user!.userId);
  }

  @Post('exercises/:id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workout:assign')
  async archiveExercise(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.exercisesService.archiveExercise(req.user!.gymId, id, req.user!.userId);
  }

  @Post('exercises/:id/video-upload-url')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('workout:assign')
  async createVideoUploadUrl(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(createExerciseVideoUploadSchema))
    body: CreateExerciseVideoUploadInput,
  ) {
    const issued = await this.mediaStorage.createExerciseVideoUploadUrl({
      gymId: req.user!.gymId,
      exerciseId: id,
      filename: body.filename,
      mimeType: body.mimeType,
      sizeBytes: body.sizeBytes,
    });
    return {
      mediaId: issued.mediaId,
      uploadUrl: issued.uploadUrl,
      expiresInSeconds: issued.expiresInSeconds,
    };
  }

  @Post('exercises/:id/media/:mediaId/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('workout:assign')
  async confirmVideoUpload(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('mediaId', new ParseUUIDPipe()) mediaId: string,
  ) {
    return this.mediaStorage.confirmExerciseVideoUpload(
      req.user!.gymId,
      id,
      mediaId,
      req.user!.userId,
    );
  }

  @Get('exercises/:id/video-url')
  @RequirePermissions('workout:read')
  async getExerciseVideoUrl(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(exerciseVideoUrlQuerySchema)) query: ExerciseVideoUrlQuery,
  ) {
    const auth = await this.rbacAuth.getUserAuthoritativeRbac(req.user!.gymId, req.user!.userId);
    const canAuthor = auth.permissions.has('workout:assign');
    return this.mediaStorage.createExerciseVideoDownloadUrl(
      req.user!.gymId,
      id,
      query.mediaId,
      query.ttlSeconds,
      { readyOnly: !canAuthor, publishedExerciseOnly: false },
    );
  }

  // Member read-only endpoints (PUBLISHED exercises & READY media only)
  @Get('me/exercises')
  @RequirePermissions('workout:read_self')
  async listPublishedExercisesForMember(
    @Req() req: AuthenticatedRequest,
    @Query(new ZodValidationPipe(listExercisesQuerySchema)) query: ListExercisesQuery,
  ) {
    return this.exercisesService.listExercises(req.user!.gymId, query, true);
  }

  @Get('me/exercises/:id')
  @RequirePermissions('workout:read_self')
  async getPublishedExerciseForMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.exercisesService.getExercise(req.user!.gymId, id, true);
  }

  @Get('me/exercises/:id/video-url')
  @RequirePermissions('workout:read_self')
  async getPublishedExerciseVideoUrlForMember(
    @Req() req: AuthenticatedRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodValidationPipe(exerciseVideoUrlQuerySchema)) query: ExerciseVideoUrlQuery,
  ) {
    return this.mediaStorage.createExerciseVideoDownloadUrl(
      req.user!.gymId,
      id,
      query.mediaId,
      query.ttlSeconds,
      { readyOnly: true, publishedExerciseOnly: true },
    );
  }
}
