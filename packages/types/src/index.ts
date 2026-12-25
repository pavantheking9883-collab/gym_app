export type Locale = 'en' | 'te';

export type ThemeMode = 'light' | 'dark';

export type RoleCode = 'SUPER_ADMIN' | 'GYM_OWNER' | 'GYM_ADMIN' | 'TRAINER' | 'STAFF' | 'MEMBER';

export type PermissionKey =
  | 'member:read'
  | 'member:read_assigned'
  | 'member:read_self'
  | 'member:write'
  | 'member:write_self'
  | 'member:suspend'
  | 'membership:read'
  | 'membership:read_self'
  | 'membership:write'
  | 'membership:freeze_approve'
  | 'membership:freeze_request_self'
  | 'attendance:read'
  | 'attendance:read_self'
  | 'attendance:checkin_assist'
  | 'attendance:correct'
  | 'workout:read'
  | 'workout:read_self'
  | 'workout:write_self'
  | 'workout:assign'
  | 'nutrition:read'
  | 'nutrition:read_self'
  | 'nutrition:assign'
  | 'diet_store:read'
  | 'diet_store:purchase_self'
  | 'trainer:read'
  | 'trainer:assign'
  | 'staff:read'
  | 'staff:manage'
  | 'payment:read_self'
  | 'payment:submit_self'
  | 'payment:verify'
  | 'refund:request_self'
  | 'refund:approve'
  | 'refund:approve_exception'
  | 'receipt:read'
  | 'receipt:read_self'
  | 'report:read_operational'
  | 'report:read_financial'
  | 'report:read_platform'
  | 'gym:settings_write'
  | 'gym:upi_config_write'
  | 'branch:manage'
  | 'rbac:role_read'
  | 'rbac:role_assign'
  | 'rbac:role_assign_platform'
  | 'audit:read_gym'
  | 'audit:read_platform'
  | 'security:mfa_reset_staff'
  | 'security:mfa_recovery_approve'
  | 'security:account_status_manage';

export const ROLE_PERMISSION_MATRIX: Record<RoleCode, readonly PermissionKey[]> = {
  SUPER_ADMIN: [
    'report:read_platform',
    'audit:read_platform',
    'rbac:role_read',
    'rbac:role_assign_platform',
    'security:mfa_recovery_approve',
    'security:account_status_manage',
    'security:mfa_reset_staff',
  ],
  GYM_OWNER: [
    'member:read',
    'member:write',
    'member:suspend',
    'membership:read',
    'membership:write',
    'membership:freeze_approve',
    'attendance:read',
    'attendance:checkin_assist',
    'attendance:correct',
    'workout:read',
    'workout:assign',
    'nutrition:read',
    'nutrition:assign',
    'diet_store:read',
    'trainer:read',
    'trainer:assign',
    'staff:read',
    'staff:manage',
    'payment:verify',
    'refund:approve',
    'refund:approve_exception',
    'receipt:read',
    'report:read_operational',
    'report:read_financial',
    'gym:settings_write',
    'gym:upi_config_write',
    'branch:manage',
    'rbac:role_read',
    'rbac:role_assign',
    'audit:read_gym',
    'security:mfa_reset_staff',
    'security:account_status_manage',
  ],
  GYM_ADMIN: [
    'member:read',
    'member:write',
    'membership:read',
    'membership:write',
    'membership:freeze_approve',
    'attendance:read',
    'attendance:checkin_assist',
    'attendance:correct',
    'workout:read',
    'nutrition:read',
    'diet_store:read',
    'trainer:read',
    'trainer:assign',
    'staff:read',
    'payment:verify',
    'refund:approve',
    'receipt:read',
    'report:read_operational',
    'audit:read_gym',
  ],
  TRAINER: [
    'member:read_assigned',
    'attendance:read',
    'workout:read',
    'workout:assign',
    'nutrition:read',
    'nutrition:assign',
  ],
  STAFF: [
    'member:read',
    'membership:read',
    'membership:write',
    'attendance:read',
    'attendance:checkin_assist',
    'trainer:read',
  ],
  MEMBER: [
    'member:read_self',
    'member:write_self',
    'membership:read_self',
    'membership:freeze_request_self',
    'attendance:read_self',
    'workout:read_self',
    'workout:write_self',
    'nutrition:read_self',
    'diet_store:read',
    'diet_store:purchase_self',
    'payment:read_self',
    'payment:submit_self',
    'refund:request_self',
    'receipt:read_self',
  ],
};

export type AuthLevel = 'FULL' | 'MFA_PENDING' | 'MFA_ENROLLMENT_REQUIRED';

export type OtpTemplatePurpose = 'MEMBER_LOGIN' | 'PHONE_CHANGE' | 'ACCOUNT_RECOVERY';

export type OtpErrorCategory =
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_UNAVAILABLE'
  | 'INVALID_RECIPIENT'
  | 'RATE_LIMITED_BY_VENDOR'
  | 'CONFIGURATION_ERROR';

/**
 * Strictly two workout modes in initial product scope.
 */
export type WorkoutMode = 'STRENGTH' | 'RECOVERY';

export interface TenantContext {
  gymId: string;
  branchId?: string;
}

export interface AuthenticatedPrincipal {
  userId: string;
  gymId: string;
  branchId?: string;
  roles: RoleCode[];
  authLevel?: AuthLevel;
  sid?: string;
  jti?: string;
  ver?: number;
}

export interface SessionSummary {
  id: string;
  deviceInfo: string | null;
  authLevel: AuthLevel;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  isCurrent: boolean;
}

export interface ApiMeta {
  page?: number;
  limit?: number;
  total?: number;
  requestId?: string;
}

export interface ApiResponse<T> {
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details?: unknown;
  requestId: string;
}

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'error';
  service: string;
  timestamp: string;
  checks?: Record<string, { status: 'up' | 'down'; latencyMs?: number }>;
}

export type MemberAccountStatus =
  'LEAD' | 'REGISTERED' | 'ONBOARDING' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface AdminMemberSummaryDto {
  id: string;
  gymId: string;
  branchId: string | null;
  branchName: string | null;
  userId: string;
  memberCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: MemberAccountStatus;
  dob: string | null;
  gender: string | null;
  heightCm: number | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemberAuditHistoryItemDto {
  id: string;
  action: string;
  actorUserId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface TrainerAssignmentDto {
  id: string;
  gymId: string;
  trainerId: string;
  trainerName: string;
  memberId: string;
  isActive: boolean;
  assignedAt: string;
  unassignedAt: string | null;
}

export interface TrainerSummaryDto {
  id: string;
  fullName: string;
  specializations: string[];
  isAcceptingClients: boolean;
}

export interface TrainerAssignedMemberDto {
  assignmentId: string;
  memberId: string;
  memberCode: string;
  fullName: string;
  status: MemberAccountStatus;
  branchName: string | null;
  assignedAt: string;
}

export interface AdminMemberDetailDto extends AdminMemberSummaryDto {
  preferredLocale: Locale;
  isUserActive: boolean;
  registrationHistory: MemberAuditHistoryItemDto[];
  trainerAssignments: TrainerAssignmentDto[];
}

export interface PaginatedMembersResponseDto {
  items: AdminMemberSummaryDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SafeMemberProfileDto {
  id: string;
  gymId: string;
  branchId: string | null;
  userId: string;
  memberCode: string;
  fullName: string;
  status: MemberAccountStatus;
  dob: string | null;
  gender: string | null;
  heightCm: number | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemberSelfProfileUpdatePayload {
  fullName?: string;
  dob?: string;
  gender?: string | null;
  heightCm?: number | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
}

export type ExerciseDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type ExerciseLifecycleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ExerciseMediaLifecycleStatus = 'QUARANTINED' | 'READY' | 'ARCHIVED';

export interface ExerciseMediaDto {
  id: string;
  mediaType: string;
  mimeType: string;
  fileSize: number;
  status: ExerciseMediaLifecycleStatus;
  createdAt: string;
}

export interface ExerciseSummaryDto {
  id: string;
  gymId: string;
  name: string;
  description: string | null;
  mode: WorkoutMode;
  primaryMuscleGroup: string;
  secondaryMuscleGroups: string[];
  equipment: string[];
  difficulty: ExerciseDifficulty;
  status: ExerciseLifecycleStatus;
  hasReadyVideo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExerciseDetailDto extends ExerciseSummaryDto {
  instructions: string[];
  postureGuidance: string | null;
  commonMistakes: string[];
  safetyInstructions: string | null;
  alternativeExerciseIds: string[];
  media: ExerciseMediaDto[];
}

export interface PaginatedExercisesResponseDto {
  items: ExerciseSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface IssuedExerciseVideoUploadDto {
  mediaId: string;
  uploadUrl: string;
  expiresInSeconds: number;
}

export interface ExerciseVideoDownloadDto {
  mediaId: string;
  downloadUrl: string;
  expiresInSeconds: number;
}

export interface CreateExercisePayload {
  name: string;
  description?: string | null;
  mode: WorkoutMode;
  primaryMuscleGroup: string;
  secondaryMuscleGroups?: string[];
  equipment?: string[];
  difficulty: ExerciseDifficulty;
  instructions: string[];
  postureGuidance?: string | null;
  commonMistakes?: string[];
  safetyInstructions?: string | null;
  alternativeExerciseIds?: string[];
}

export type UpdateExercisePayload = Partial<CreateExercisePayload>;

export interface ListExercisesParams {
  search?: string;
  mode?: WorkoutMode;
  primaryMuscleGroup?: string;
  equipment?: string;
  difficulty?: ExerciseDifficulty;
  status?: ExerciseLifecycleStatus;
  page?: number;
  pageSize?: number;
}

export interface CreateExerciseVideoUploadPayload {
  filename: string;
  mimeType: 'video/mp4';
  sizeBytes: number;
}

export type RegistrationRequestStatus =
  | 'REGISTERED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ACTIVATION_PENDING'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'EXPIRED_INVITATION';

export type EmailDeliveryStatus = 'PENDING' | 'SENT' | 'FAILED' | 'UNAVAILABLE';

export interface ActivationInvitationSummaryDto {
  id: string;
  loginId: string;
  email: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  deliveryStatus: EmailDeliveryStatus;
  deliveryAttempts: number;
  lastDeliveryError: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface RegistrationRequestDto {
  id: string;
  gymId: string;
  fullName: string;
  email: string;
  phone: string;
  requestedRole: RoleCode;
  status: RegistrationRequestStatus;
  assignedLoginId: string | null;
  userId: string | null;
  reviewedByUserId: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  suspensionReason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  latestInvitation: ActivationInvitationSummaryDto | null;
}

export interface PaginatedRegistrationsResponseDto {
  items: RegistrationRequestDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RegistrationSubmitResponseDto {
  status: 'RECEIVED';
  message: string;
}

export interface RegistrationApproveResponseDto {
  registration: RegistrationRequestDto;
  invitation: ActivationInvitationSummaryDto;
  receipt?: OrdinaryReceiptDto | null;
}

export interface AccountActivationResponseDto {
  status: 'ACTIVE';
  loginId: string;
  requiresMfaEnrollment: boolean;
  message: string;
}

// ============================================================================
// M3: Membership Management, QR Attendance & Payment Management DTOs
// ============================================================================

export type PlanDurationType = 'CALENDAR_MONTHS' | 'FIXED_DAYS';

export type MembershipSubscriptionStatus =
  | 'PENDING_PAYMENT'
  | 'UPCOMING'
  | 'ACTIVE'
  | 'EXPIRING'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'SUSPENDED'
  | 'REFUNDED';

export type FreezeRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type AttendanceCheckInMethod = 'QR_SCAN' | 'STAFF_ASSIST' | 'MANUAL_CORRECTION';

export type AttendanceRecordStatus = 'CHECKED_IN' | 'CHECKED_OUT' | 'VOIDED_BY_CORRECTION';

export type PaymentOrderType = 'NEW_PURCHASE' | 'RENEWAL' | 'UPGRADE';

export type PaymentOrderStatus =
  | 'CREATED'
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'EXPIRED'
  | 'CANCELLED';

export type PaymentMethodType =
  | 'MANUAL_UPI'
  | 'RAZORPAY'
  | 'CASHFREE'
  | 'CASH'
  | 'OTHER_APPROVED_OFFLINE_METHODS';

export type ManualUpiSubmissionStatus =
  | 'INITIATED'
  | 'SUBMITTED'
  | 'PENDING_VERIFICATION'
  | 'PARTIAL_PAYMENT_REVIEW'
  | 'EXCESS_PAYMENT_REVIEW'
  | 'NEEDS_INFORMATION'
  | 'FLAGGED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'EXPIRED';

export type RefundStatus =
  | 'REQUESTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'INITIATED'
  | 'PROCESSING'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED'
  | 'REJECTED'
  | 'FAILED'
  | 'CANCELLED';

export interface MembershipPlanDto {
  id: string;
  gymId: string;
  branchId: string | null;
  nameEn: string;
  nameTe: string;
  descriptionEn: string | null;
  descriptionTe: string | null;
  durationType: PlanDurationType;
  durationValue: number;
  pricePaise: number;
  promoPricePaise: number | null;
  effectiveFrom: string | null;
  effectiveUntil: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipSubscriptionDto {
  id: string;
  gymId: string;
  memberId: string;
  memberCode?: string;
  memberName?: string;
  planId: string;
  planNameEn: string;
  planNameTe: string;
  durationType: PlanDurationType;
  durationValue: number;
  status: MembershipSubscriptionStatus;
  startsAt: string;
  endsAtExclusive: string;
  netPaidPaise: number;
  renewedFromSubscriptionId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipHistoryDto {
  id: string;
  subscriptionId: string;
  eventType: string;
  fromStatus: MembershipSubscriptionStatus | null;
  toStatus: MembershipSubscriptionStatus | null;
  oldPlanId: string | null;
  newPlanId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface FreezeRequestDto {
  id: string;
  gymId: string;
  memberId: string;
  memberCode?: string;
  memberName?: string;
  subscriptionId: string;
  startDate: string;
  endDate: string;
  freezeDays: number;
  reason: string;
  status: FreezeRequestStatus;
  decisionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AttendanceQrTokenDto {
  token: string;
  memberCode: string;
  expiresAt: string;
  ttlSeconds: number;
}

export interface AttendanceRecordDto {
  id: string;
  gymId: string;
  memberId: string;
  memberCode?: string;
  memberName?: string;
  subscriptionId: string | null;
  attendanceDate: string;
  status: AttendanceRecordStatus;
  method: AttendanceCheckInMethod;
  checkedInAt: string;
  checkedOutAt: string | null;
  correctedFromId: string | null;
  correctionReason: string | null;
  notes: string | null;
}

export interface AttendanceScanResultDto {
  action: 'CHECKED_IN' | 'CHECKED_OUT';
  record: AttendanceRecordDto;
  memberName: string;
  memberCode: string;
  membershipValidUntil: string | null;
}

export interface AttendanceSummaryDto {
  month: string;
  totalVisits: number;
  activeCheckIns: number;
  lastCheckInAt: string | null;
}

export interface GymUpiConfigDto {
  id: string;
  gymId: string;
  businessDisplayName: string;
  upiVpa: string;
  qrMediaObjectKey: string;
  whatsappNumber: string;
  isActive: boolean;
  effectiveFrom: string;
}

export interface PaymentOrderDto {
  id: string;
  gymId: string;
  memberId: string;
  memberCode?: string;
  memberName?: string;
  planId: string;
  planNameEn: string;
  subscriptionId: string | null;
  orderType: PaymentOrderType;
  status: PaymentOrderStatus;
  payableAmountPaise: number;
  verifiedAmountPaise: number;
  remainingDuePaise: number;
  excessAmountPaise: number;
  refundedAmountPaise: number;
  createdAt: string;
  updatedAt: string;
}

export interface ManualUpiSubmissionDto {
  id: string;
  gymId: string;
  memberId: string;
  memberCode?: string;
  memberName?: string;
  orderId: string;
  submissionCode: string;
  payableAmountPaise: number;
  submittedAmountPaise: number;
  verifiedAmountPaise: number;
  utrReference: string;
  paidAt: string;
  screenshotObjectKey: string | null;
  status: ManualUpiSubmissionStatus;
  resolutionType: string | null;
  rejectionReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface OrdinaryReceiptDto {
  id: string;
  receiptNumber: string;
  orderId: string;
  memberId: string;
  memberCode?: string;
  memberName?: string;
  amountReceivedPaise: number;
  paymentMethod: PaymentMethodType;
  paymentReference: string;
  gstRegistrationStatus: 'UNREGISTERED' | 'REGISTERED';
  taxPaise: number;
  receiptType: 'ORDINARY_RECEIPT';
  issuedAt: string;
}

export interface RefundRecordDto {
  id: string;
  gymId: string;
  transactionId: string;
  amountPaise: number;
  status: RefundStatus;
  reason: string;
  payoutUtr: string | null;
  requestedByUserId: string;
  approvedAt: string | null;
  settledAt: string | null;
  createdAt: string;
}

export interface RevenueReportDto {
  from: string;
  to: string;
  totalVerifiedPaise: number;
  totalRefundedPaise: number;
  netRevenuePaise: number;
  totalOutstandingDuePaise: number;
  byPlan: Array<{
    planId: string;
    planNameEn: string;
    orderCount: number;
    verifiedPaise: number;
  }>;
}

// ============================================================================
// Workout Engine WE-2: Workout Plans, Schedules, Combinations & Calendar DTOs
// ============================================================================

export type WorkoutPlanStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type WorkoutScheduleType = 'SINGLE' | 'COMBINATION';
export type WorkoutScheduleStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
export type WorkoutRecurrenceFrequency = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface WorkoutPlanExerciseDto {
  id: string;
  exerciseId: string;
  exerciseName?: string;
  primaryMuscleGroup?: string;
  ordering: number;
  sets: number;
  targetReps: string;
  targetWeight: number | null;
  restSeconds: number;
  instructions: string | null;
}

export interface WorkoutPlanDayDto {
  id: string;
  dayNumber: number;
  title: string;
  ordering: number;
  exercises: WorkoutPlanExerciseDto[];
}

export interface WorkoutPlanSummaryDto {
  id: string;
  gymId: string;
  name: string;
  description: string | null;
  mode: WorkoutMode;
  goal: string | null;
  difficulty: ExerciseDifficulty;
  duration: number;
  status: WorkoutPlanStatus;
  version: number;
  dayCount: number;
  exerciseCount: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutPlanDetailDto extends WorkoutPlanSummaryDto {
  days: WorkoutPlanDayDto[];
}

export interface WorkoutScheduleComponentDto {
  id: string;
  workoutPlanId: string;
  ordering: number;
  durationMinutes: number;
  planVersion: number;
  planName: string;
  mode: WorkoutMode;
}

export interface WorkoutScheduleMemberDto {
  id: string;
  memberId: string;
  memberCode: string;
  fullName: string;
  status: WorkoutScheduleStatus;
  workoutSessionId: string | null;
  completedAt: string | null;
}

export interface WorkoutScheduleDto {
  id: string;
  gymId: string;
  title: string;
  description: string | null;
  scheduleType: WorkoutScheduleType;
  mode: WorkoutMode;
  trainerId: string;
  trainerName: string;
  primaryPlanId: string | null;
  scheduledDate: string; // YYYY-MM-DD (Asia/Kolkata)
  startTime: string; // HH:mm
  durationMinutes: number;
  timezone: string;
  recurrenceGroupId: string | null;
  recurrenceFrequency: WorkoutRecurrenceFrequency;
  recurrenceWeekdays: number[];
  recurrenceEndDate: string | null;
  recurrenceCount: number | null;
  status: WorkoutScheduleStatus;
  cancellationReason: string | null;
  cancelledAt: string | null;
  components: WorkoutScheduleComponentDto[];
  members: WorkoutScheduleMemberDto[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutCalendarResponseDto {
  view: 'day' | 'week' | 'month';
  anchorDate: string;
  startDate: string;
  endDate: string;
  timezone: 'Asia/Kolkata';
  items: WorkoutScheduleDto[];
  countsByDate: Record<string, number>;
}
