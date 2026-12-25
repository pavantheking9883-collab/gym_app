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
  AttendanceQrTokenDto,
  AttendanceRecordDto,
  AttendanceScanResultDto,
  AttendanceSummaryDto,
  FreezeRequestDto,
  FreezeRequestStatus,
  GymUpiConfigDto,
  ManualUpiSubmissionDto,
  ManualUpiSubmissionStatus,
  MembershipPlanDto,
  MembershipSubscriptionDto,
  MembershipSubscriptionStatus,
  OrdinaryReceiptDto,
  PaymentOrderDto,
  PlanDurationType,
  RevenueReportDto,
  WorkoutCalendarResponseDto,
  WorkoutMode,
  WorkoutPlanDetailDto,
  WorkoutPlanStatus,
  WorkoutPlanSummaryDto,
  WorkoutRecurrenceFrequency,
  WorkoutScheduleDto,
  WorkoutScheduleStatus,
  WorkoutScheduleType,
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
    payment?: {
      planId?: string;
      amountRupees?: number;
      paymentMethod?: 'MANUAL_UPI' | 'CASH' | 'OTHER_APPROVED_OFFLINE_METHODS';
      paymentReference?: string;
    },
  ): Promise<RegistrationApproveResponseDto> {
    const res = await this.request<RegistrationApproveResponseDto>(
      `/api/v1/registrations/${id}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({
          assignRole,
          ...(payment?.planId ? { planId: payment.planId } : {}),
          ...(payment?.amountRupees !== undefined ? { amountRupees: payment.amountRupees } : {}),
          ...(payment?.paymentMethod ? { paymentMethod: payment.paymentMethod } : {}),
          ...(payment?.paymentReference ? { paymentReference: payment.paymentReference } : {}),
        }),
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

  // ---- M3: Memberships ----
  async listMembershipPlans(includeInactive = false): Promise<MembershipPlanDto[]> {
    const res = await this.request<MembershipPlanDto[]>(
      `/api/v1/memberships/plans${includeInactive ? '?includeInactive=true' : ''}`,
    );
    return res.data;
  }

  async createMembershipPlan(payload: {
    nameEn: string;
    nameTe?: string;
    descriptionEn?: string | null;
    durationType: PlanDurationType;
    durationValue: number;
    pricePaise: number;
    promoPricePaise?: number | null;
    isActive?: boolean;
  }): Promise<MembershipPlanDto> {
    const res = await this.request<MembershipPlanDto>('/api/v1/memberships/plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async getMyMemberships(): Promise<{
    current: MembershipSubscriptionDto | null;
    upcoming: MembershipSubscriptionDto[];
    history: MembershipSubscriptionDto[];
    freezeRequests: FreezeRequestDto[];
    memberCode: string;
    memberName: string;
  }> {
    const res = await this.request<{
      current: MembershipSubscriptionDto | null;
      upcoming: MembershipSubscriptionDto[];
      history: MembershipSubscriptionDto[];
      freezeRequests: FreezeRequestDto[];
      memberCode: string;
      memberName: string;
    }>('/api/v1/memberships/me');
    return res.data;
  }

  async listMembershipSubscriptions(
    query: { status?: MembershipSubscriptionStatus; search?: string; expiringWithinDays?: number } = {},
  ): Promise<MembershipSubscriptionDto[]> {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.search) params.set('search', query.search);
    if (query.expiringWithinDays) params.set('expiringWithinDays', String(query.expiringWithinDays));
    const qs = params.toString();
    const res = await this.request<MembershipSubscriptionDto[]>(
      `/api/v1/memberships/subscriptions${qs ? `?${qs}` : ''}`,
    );
    return res.data;
  }

  async requestMembershipFreeze(payload: {
    subscriptionId: string;
    startDate: string;
    endDate: string;
    reason: string;
  }): Promise<FreezeRequestDto> {
    const res = await this.request<FreezeRequestDto>('/api/v1/memberships/freeze-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async listFreezeRequests(status?: FreezeRequestStatus): Promise<FreezeRequestDto[]> {
    const res = await this.request<FreezeRequestDto[]>(
      `/api/v1/memberships/freeze-requests${status ? `?status=${status}` : ''}`,
    );
    return res.data;
  }

  async decideFreezeRequest(
    requestId: string,
    payload: { decision: 'APPROVED' | 'REJECTED'; decisionReason: string },
  ): Promise<FreezeRequestDto> {
    const res = await this.request<FreezeRequestDto>(
      `/api/v1/memberships/freeze-requests/${requestId}/decide`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
    return res.data;
  }

  // ---- M3: QR Attendance ----
  async getMyAttendanceQrToken(): Promise<AttendanceQrTokenDto> {
    const res = await this.request<AttendanceQrTokenDto>('/api/v1/attendance/me/qr-token');
    return res.data;
  }

  async getMyAttendance(month?: string): Promise<{
    records: AttendanceRecordDto[];
    summary: AttendanceSummaryDto;
  }> {
    const res = await this.request<{
      records: AttendanceRecordDto[];
      summary: AttendanceSummaryDto;
    }>(`/api/v1/attendance/me${month ? `?month=${encodeURIComponent(month)}` : ''}`);
    return res.data;
  }

  async scanAttendanceQr(
    qrToken: string,
    mode: 'CHECK_IN' | 'CHECK_OUT' | 'AUTO' = 'AUTO',
  ): Promise<AttendanceScanResultDto> {
    const res = await this.request<AttendanceScanResultDto>('/api/v1/attendance/scan', {
      method: 'POST',
      body: JSON.stringify({ qrToken, mode }),
    });
    return res.data;
  }

  async staffAssistAttendance(payload: {
    memberCode: string;
    mode: 'CHECK_IN' | 'CHECK_OUT';
    notes?: string;
  }): Promise<AttendanceScanResultDto> {
    const res = await this.request<AttendanceScanResultDto>('/api/v1/attendance/staff-assist', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async getAttendanceReport(
    query: { from?: string; to?: string; search?: string } = {},
  ): Promise<{
    records: AttendanceRecordDto[];
    totalVisits: number;
    currentlyCheckedIn: number;
  }> {
    const params = new URLSearchParams();
    if (query.from) params.set('from', query.from);
    if (query.to) params.set('to', query.to);
    if (query.search) params.set('search', query.search);
    const qs = params.toString();
    const res = await this.request<{
      records: AttendanceRecordDto[];
      totalVisits: number;
      currentlyCheckedIn: number;
    }>(`/api/v1/attendance/report${qs ? `?${qs}` : ''}`);
    return res.data;
  }

  // ---- M3: Billing, Manual UPI & Ordinary Receipts ----
  async getActiveUpiConfig(): Promise<GymUpiConfigDto | null> {
    const res = await this.request<GymUpiConfigDto | null>('/api/v1/billing/upi-config');
    return res.data;
  }

  async upsertUpiConfig(payload: {
    businessDisplayName: string;
    upiVpa: string;
    qrMediaObjectKey: string;
    whatsappNumber: string;
  }): Promise<GymUpiConfigDto> {
    const res = await this.request<GymUpiConfigDto>('/api/v1/billing/upi-config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async getMyPayments(): Promise<{
    orders: PaymentOrderDto[];
    submissions: ManualUpiSubmissionDto[];
    receipts: OrdinaryReceiptDto[];
    upiConfig: GymUpiConfigDto | null;
  }> {
    const res = await this.request<{
      orders: PaymentOrderDto[];
      submissions: ManualUpiSubmissionDto[];
      receipts: OrdinaryReceiptDto[];
      upiConfig: GymUpiConfigDto | null;
    }>('/api/v1/billing/me');
    return res.data;
  }

  async createMembershipOrder(payload: {
    planId: string;
    orderType: 'NEW_PURCHASE' | 'RENEWAL' | 'UPGRADE';
    idempotencyKey: string;
  }): Promise<PaymentOrderDto> {
    const res = await this.request<PaymentOrderDto>('/api/v1/billing/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async submitManualUpi(payload: {
    orderId: string;
    submittedAmountPaise: number;
    utrReference: string;
    paidAt: string;
    screenshotObjectKey?: string | null;
  }): Promise<ManualUpiSubmissionDto> {
    const res = await this.request<ManualUpiSubmissionDto>('/api/v1/billing/manual-upi/submissions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async listManualUpiSubmissions(
    status?: ManualUpiSubmissionStatus,
  ): Promise<ManualUpiSubmissionDto[]> {
    const res = await this.request<ManualUpiSubmissionDto[]>(
      `/api/v1/billing/manual-upi/submissions${status ? `?status=${status}` : ''}`,
    );
    return res.data;
  }

  async verifyManualUpiSubmission(
    submissionId: string,
    payload: {
      decision: 'APPROVE' | 'REJECT' | 'NEEDS_INFORMATION';
      verifiedAmountPaise?: number;
      bankReference?: string;
      reason?: string;
    },
  ): Promise<{
    submission: ManualUpiSubmissionDto;
    receipt: OrdinaryReceiptDto | null;
    activatedSubscriptionId: string | null;
  }> {
    const res = await this.request<{
      submission: ManualUpiSubmissionDto;
      receipt: OrdinaryReceiptDto | null;
      activatedSubscriptionId: string | null;
    }>(`/api/v1/billing/manual-upi/submissions/${submissionId}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async getRevenueReport(from?: string, to?: string): Promise<RevenueReportDto> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();
    const res = await this.request<RevenueReportDto>(
      `/api/v1/billing/reports/revenue${qs ? `?${qs}` : ''}`,
    );
    return res.data;
  }

  // ---- WE-2: Workout Plans, Schedules, Combinations & Calendar ----
  async listWorkoutPlans(
    query: { status?: WorkoutPlanStatus; mode?: WorkoutMode; search?: string; page?: number; pageSize?: number } = {},
  ): Promise<{ items: WorkoutPlanSummaryDto[]; total: number; page: number; pageSize: number }> {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.mode) params.set('mode', query.mode);
    if (query.search) params.set('search', query.search);
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    const qs = params.toString();
    const res = await this.request<{
      items: WorkoutPlanSummaryDto[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/api/v1/workouts/plans${qs ? `?${qs}` : ''}`);
    return res.data;
  }

  async createWorkoutPlan(payload: {
    name: string;
    description?: string | null;
    mode: WorkoutMode;
    goal?: string | null;
    difficulty: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
    duration: number;
    days: Array<{
      dayNumber: number;
      title: string;
      ordering: number;
      exercises: Array<{
        exerciseId: string;
        ordering: number;
        sets: number;
        targetReps: string;
        targetWeight?: number | null;
        restSeconds: number;
        instructions?: string | null;
      }>;
    }>;
  }): Promise<WorkoutPlanDetailDto> {
    const res = await this.request<WorkoutPlanDetailDto>('/api/v1/workouts/plans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  }

  async publishWorkoutPlan(planId: string): Promise<WorkoutPlanDetailDto> {
    const res = await this.request<WorkoutPlanDetailDto>(
      `/api/v1/workouts/plans/${planId}/publish`,
      { method: 'POST' },
    );
    return res.data;
  }

  async archiveWorkoutPlan(planId: string): Promise<WorkoutPlanDetailDto> {
    const res = await this.request<WorkoutPlanDetailDto>(
      `/api/v1/workouts/plans/${planId}/archive`,
      { method: 'POST' },
    );
    return res.data;
  }

  async getWorkoutCalendar(query: {
    view: 'day' | 'week' | 'month';
    date?: string;
    trainerId?: string;
    memberId?: string;
    scheduleType?: WorkoutScheduleType;
    mode?: WorkoutMode;
    status?: WorkoutScheduleStatus;
  }): Promise<WorkoutCalendarResponseDto> {
    const params = new URLSearchParams();
    params.set('view', query.view);
    if (query.date) params.set('date', query.date);
    if (query.trainerId) params.set('trainerId', query.trainerId);
    if (query.memberId) params.set('memberId', query.memberId);
    if (query.scheduleType) params.set('scheduleType', query.scheduleType);
    if (query.mode) params.set('mode', query.mode);
    if (query.status) params.set('status', query.status);
    const res = await this.request<WorkoutCalendarResponseDto>(
      `/api/v1/workouts/calendar?${params.toString()}`,
    );
    return res.data;
  }

  async createWorkoutSchedule(payload: {
    title: string;
    description?: string | null;
    scheduleType: WorkoutScheduleType;
    mode: WorkoutMode;
    trainerId?: string;
    scheduledDate: string;
    startTime: string;
    durationMinutes: number;
    components: Array<{ workoutPlanId: string; durationMinutes: number; ordering: number }>;
    memberIds: string[];
    recurrenceFrequency?: WorkoutRecurrenceFrequency;
    recurrenceWeekdays?: number[];
    recurrenceEndDate?: string | null;
    recurrenceCount?: number | null;
  }): Promise<{ created: WorkoutScheduleDto[]; recurrenceGroupId: string | null }> {
    const res = await this.request<{ created: WorkoutScheduleDto[]; recurrenceGroupId: string | null }>(
      '/api/v1/workouts/schedules',
      { method: 'POST', body: JSON.stringify(payload) },
    );
    return res.data;
  }

  async cancelWorkoutSchedule(scheduleId: string, reason: string): Promise<WorkoutScheduleDto> {
    const res = await this.request<WorkoutScheduleDto>(
      `/api/v1/workouts/schedules/${scheduleId}/cancel`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    );
    return res.data;
  }

  async listWorkoutTrainerMembers(): Promise<TrainerAssignedMemberDto[]> {
    const res = await this.request<TrainerAssignedMemberDto[]>('/api/v1/workouts/trainer/members');
    return res.data;
  }
}
