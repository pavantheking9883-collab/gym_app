import type {
  AdminMemberDetailDto,
  AdminMemberSummaryDto,
  ApiErrorResponse,
  ApiResponse,
  CreateExercisePayload,
  CreateExerciseVideoUploadPayload,
  ExerciseDetailDto,
  ExerciseMediaDto,
  ExerciseVideoDownloadDto,
  HealthStatus,
  IssuedExerciseVideoUploadDto,
  ListExercisesParams,
  Locale,
  MemberAccountStatus,
  MemberSelfProfileUpdatePayload,
  PaginatedExercisesResponseDto,
  PaginatedMembersResponseDto,
  PaginatedRegistrationsResponseDto,
  AccountActivationResponseDto,
  RegistrationApproveResponseDto,
  RegistrationRequestDto,
  RegistrationRequestStatus,
  RegistrationSubmitResponseDto,
  SafeMemberProfileDto,
  TrainerAssignedMemberDto,
  TrainerAssignmentDto,
  TrainerSummaryDto,
  UpdateExercisePayload,
} from '@gym/types';

export interface ApiClientConfig {
  baseUrl: string;
  getLocale?: () => Locale;
  getAccessToken?: () => string | null;
}

export class ApiClientError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorCode: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export class GymApiClient {
  constructor(private readonly config: ApiClientConfig) {}

  async requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('Accept-Language', this.config.getLocale?.() ?? 'en');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const token = this.config.getAccessToken?.();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await fetch(`${this.config.baseUrl}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });

    if (!response.ok) {
      let errBody: Partial<ApiErrorResponse> = {};
      try {
        errBody = (await response.json()) as Partial<ApiErrorResponse>;
      } catch {
        // Fallback when server does not return JSON
      }
      throw new ApiClientError(
        response.status,
        errBody.errorCode ?? 'HTTP_ERROR',
        errBody.message ?? response.statusText,
        errBody.requestId,
      );
    }

    return (await response.json()) as T;
  }

  request<T>(path: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
    return this.requestJson<ApiResponse<T>>(path, init);
  }

  getHealth(): Promise<ApiResponse<HealthStatus>> {
    return this.request<HealthStatus>('/api/v1/health/live');
  }

  async listMembers(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: MemberAccountStatus;
      branchId?: string;
      registeredFrom?: string;
      registeredTo?: string;
    } = {},
  ): Promise<PaginatedMembersResponseDto> {
    const query = new URLSearchParams();
    if (params.page !== undefined) query.set('page', String(params.page));
    if (params.limit !== undefined) query.set('limit', String(params.limit));
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.status) query.set('status', params.status);
    if (params.branchId?.trim()) query.set('branchId', params.branchId.trim());
    if (params.registeredFrom) query.set('registeredFrom', params.registeredFrom);
    if (params.registeredTo) query.set('registeredTo', params.registeredTo);
    const qs = query.toString();
    const res = await this.request<PaginatedMembersResponseDto>(
      `/api/v1/members${qs ? `?${qs}` : ''}`,
    );
    return res.data;
  }

  async getMemberDetail(memberId: string): Promise<AdminMemberDetailDto> {
    const res = await this.request<AdminMemberDetailDto>(
      `/api/v1/members/${encodeURIComponent(memberId)}`,
    );
    return res.data;
  }

  async createMember(payload: {
    fullName: string;
    phone: string;
    email?: string;
    preferredLocale?: Locale;
    status?: 'LEAD' | 'REGISTERED' | 'ONBOARDING';
    dob?: string;
    gender?: string;
    heightCm?: number;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    branchId?: string;
  }): Promise<AdminMemberSummaryDto> {
    const res = await this.request<AdminMemberSummaryDto>('/api/v1/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async updateMember(
    memberId: string,
    payload: {
      fullName?: string;
      dob?: string;
      gender?: string | null;
      heightCm?: number | null;
      emergencyContactName?: string | null;
      emergencyContactPhone?: string | null;
      branchId?: string | null;
      status?: 'REGISTERED' | 'ONBOARDING';
    },
  ): Promise<AdminMemberSummaryDto> {
    const res = await this.request<AdminMemberSummaryDto>(
      `/api/v1/members/${encodeURIComponent(memberId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.data;
  }

  async suspendMember(memberId: string, reason: string): Promise<AdminMemberSummaryDto> {
    const res = await this.request<AdminMemberSummaryDto>(
      `/api/v1/members/${encodeURIComponent(memberId)}/suspend`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    );
    return res.data;
  }

  async deactivateMember(memberId: string, reason: string): Promise<AdminMemberSummaryDto> {
    const res = await this.request<AdminMemberSummaryDto>(
      `/api/v1/members/${encodeURIComponent(memberId)}/deactivate`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    );
    return res.data;
  }

  async reactivateMember(memberId: string, reason: string): Promise<AdminMemberSummaryDto> {
    const res = await this.request<AdminMemberSummaryDto>(
      `/api/v1/members/${encodeURIComponent(memberId)}/reactivate`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    );
    return res.data;
  }

  async assignTrainer(memberId: string, trainerId: string): Promise<TrainerAssignmentDto> {
    const res = await this.request<TrainerAssignmentDto>(
      `/api/v1/members/${encodeURIComponent(memberId)}/trainer-assignments`,
      {
        method: 'POST',
        body: JSON.stringify({ trainerId }),
      },
    );
    return res.data;
  }

  async revokeTrainerAssignment(
    memberId: string,
    assignmentId: string,
  ): Promise<TrainerAssignmentDto> {
    const res = await this.request<TrainerAssignmentDto>(
      `/api/v1/members/${encodeURIComponent(memberId)}/trainer-assignments/${encodeURIComponent(assignmentId)}`,
      {
        method: 'DELETE',
      },
    );
    return res.data;
  }

  async listTrainers(): Promise<TrainerSummaryDto[]> {
    const res = await this.request<TrainerSummaryDto[]>('/api/v1/trainers');
    return res.data;
  }

  async getMyAssignedMembers(): Promise<TrainerAssignedMemberDto[]> {
    const res = await this.request<TrainerAssignedMemberDto[]>('/api/v1/trainers/me/members');
    return res.data;
  }

  async getMyProfile(): Promise<SafeMemberProfileDto> {
    const res = await this.request<SafeMemberProfileDto>('/api/v1/members/me');
    return res.data;
  }

  async updateMyProfile(payload: MemberSelfProfileUpdatePayload): Promise<SafeMemberProfileDto> {
    const res = await this.request<SafeMemberProfileDto>('/api/v1/members/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  private buildExercisesQueryString(query: ListExercisesParams): string {
    const params = new URLSearchParams();
    if (query.search) params.set('search', query.search);
    if (query.mode) params.set('mode', query.mode);
    if (query.primaryMuscleGroup) params.set('primaryMuscleGroup', query.primaryMuscleGroup);
    if (query.equipment) params.set('equipment', query.equipment);
    if (query.difficulty) params.set('difficulty', query.difficulty);
    if (query.status) params.set('status', query.status);
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  async listExercises(query: ListExercisesParams = {}): Promise<PaginatedExercisesResponseDto> {
    const qs = this.buildExercisesQueryString(query);
    const res = await this.request<PaginatedExercisesResponseDto>(
      `/api/v1/workouts/exercises${qs}`,
    );
    return res.data;
  }

  async getExercise(id: string): Promise<ExerciseDetailDto> {
    const res = await this.request<ExerciseDetailDto>(`/api/v1/workouts/exercises/${id}`);
    return res.data;
  }

  async createExercise(payload: CreateExercisePayload): Promise<ExerciseDetailDto> {
    const res = await this.request<ExerciseDetailDto>('/api/v1/workouts/exercises', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async updateDraftExercise(
    id: string,
    payload: UpdateExercisePayload,
  ): Promise<ExerciseDetailDto> {
    const res = await this.request<ExerciseDetailDto>(`/api/v1/workouts/exercises/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async cloneExercise(id: string): Promise<ExerciseDetailDto> {
    const res = await this.request<ExerciseDetailDto>(`/api/v1/workouts/exercises/${id}/clone`, {
      method: 'POST',
    });
    return res.data;
  }

  async publishExercise(id: string): Promise<ExerciseDetailDto> {
    const res = await this.request<ExerciseDetailDto>(`/api/v1/workouts/exercises/${id}/publish`, {
      method: 'POST',
    });
    return res.data;
  }

  async archiveExercise(id: string): Promise<ExerciseDetailDto> {
    const res = await this.request<ExerciseDetailDto>(`/api/v1/workouts/exercises/${id}/archive`, {
      method: 'POST',
    });
    return res.data;
  }

  async createExerciseVideoUploadUrl(
    exerciseId: string,
    payload: CreateExerciseVideoUploadPayload,
  ): Promise<IssuedExerciseVideoUploadDto> {
    const res = await this.request<IssuedExerciseVideoUploadDto>(
      `/api/v1/workouts/exercises/${exerciseId}/video-upload-url`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.data;
  }

  async confirmExerciseVideoUpload(exerciseId: string, mediaId: string): Promise<ExerciseMediaDto> {
    const res = await this.request<ExerciseMediaDto>(
      `/api/v1/workouts/exercises/${exerciseId}/media/${mediaId}/confirm`,
      { method: 'POST' },
    );
    return res.data;
  }

  async getExerciseVideoUrl(
    exerciseId: string,
    mediaId?: string,
  ): Promise<ExerciseVideoDownloadDto> {
    const qs = mediaId ? `?mediaId=${encodeURIComponent(mediaId)}` : '';
    const res = await this.request<ExerciseVideoDownloadDto>(
      `/api/v1/workouts/exercises/${exerciseId}/video-url${qs}`,
    );
    return res.data;
  }

  async listPublishedExercisesForMember(
    query: ListExercisesParams = {},
  ): Promise<PaginatedExercisesResponseDto> {
    const qs = this.buildExercisesQueryString(query);
    const res = await this.request<PaginatedExercisesResponseDto>(
      `/api/v1/workouts/me/exercises${qs}`,
    );
    return res.data;
  }

  async getPublishedExerciseForMember(id: string): Promise<ExerciseDetailDto> {
    const res = await this.request<ExerciseDetailDto>(`/api/v1/workouts/me/exercises/${id}`);
    return res.data;
  }

  async getPublishedExerciseVideoUrlForMember(
    exerciseId: string,
    mediaId?: string,
  ): Promise<ExerciseVideoDownloadDto> {
    const qs = mediaId ? `?mediaId=${encodeURIComponent(mediaId)}` : '';
    const res = await this.request<ExerciseVideoDownloadDto>(
      `/api/v1/workouts/me/exercises/${exerciseId}/video-url${qs}`,
    );
    return res.data;
  }

  async submitRegistrationRequest(payload: {
    gymSlug: string;
    fullName: string;
    email: string;
    phone: string;
    notes?: string | null;
  }): Promise<RegistrationSubmitResponseDto> {
    const res = await this.request<RegistrationSubmitResponseDto>('/api/v1/auth/register-request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async activateAccount(
    gymSlug: string,
    payload: { token: string; password: string },
  ): Promise<AccountActivationResponseDto> {
    const res = await this.request<AccountActivationResponseDto>(
      `/api/v1/auth/activate-account?gymSlug=${encodeURIComponent(gymSlug)}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.data;
  }

  async listRegistrations(
    query: {
      search?: string;
      status?: RegistrationRequestStatus;
      page?: number;
      pageSize?: number;
    } = {},
  ): Promise<PaginatedRegistrationsResponseDto> {
    const params = new URLSearchParams();
    if (query.search) params.set('search', query.search);
    if (query.status) params.set('status', query.status);
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    const qs = params.toString();
    const res = await this.request<PaginatedRegistrationsResponseDto>(
      `/api/v1/registrations${qs ? `?${qs}` : ''}`,
    );
    return res.data;
  }

  async approveRegistration(
    id: string,
    assignRole: 'MEMBER' | 'TRAINER' | 'STAFF' | 'GYM_ADMIN' = 'MEMBER',
  ): Promise<RegistrationApproveResponseDto> {
    const res = await this.request<RegistrationApproveResponseDto>(
      `/api/v1/registrations/${id}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ assignRole }),
      },
    );
    return res.data;
  }

  async rejectRegistration(id: string, reason: string): Promise<RegistrationRequestDto> {
    const res = await this.request<RegistrationRequestDto>(`/api/v1/registrations/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return res.data;
  }

  async resendActivationEmail(id: string): Promise<RegistrationApproveResponseDto> {
    const res = await this.request<RegistrationApproveResponseDto>(
      `/api/v1/registrations/${id}/resend-activation`,
      { method: 'POST' },
    );
    return res.data;
  }
}
