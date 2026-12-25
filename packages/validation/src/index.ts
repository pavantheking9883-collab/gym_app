import { z } from 'zod';

export const localeSchema = z.enum(['en', 'te']);

export const uuidSchema = z.string().uuid();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const workoutModeSchema = z.enum(['STRENGTH', 'RECOVERY']);

export const uploadMetadataSchema = z.object({
  filename: z.string().min(1).max(255),
  mimeType: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'video/mp4',
    'audio/mpeg',
  ]),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(100 * 1024 * 1024),
});

export const phoneE164Schema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, 'Phone number must be in strict E.164 format');

export const otpTemplatePurposeSchema = z.enum([
  'MEMBER_LOGIN',
  'PHONE_CHANGE',
  'ACCOUNT_RECOVERY',
]);

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code');

export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'TOTP code must be a 6-digit numeric code');

export const otpRequestSchema = z
  .object({
    gymSlug: z.string().trim().min(1).max(100),
    phone: phoneE164Schema,
    purpose: otpTemplatePurposeSchema.default('MEMBER_LOGIN'),
  })
  .strict();

export const otpVerifySchema = z
  .object({
    gymSlug: z.string().trim().min(1).max(100),
    phone: phoneE164Schema,
    code: otpCodeSchema,
    purpose: otpTemplatePurposeSchema.default('MEMBER_LOGIN'),
  })
  .strict();

export const phoneChangeRequestSchema = z
  .object({
    newPhone: phoneE164Schema,
  })
  .strict();

export const phoneChangeVerifySchema = z
  .object({
    newPhone: phoneE164Schema,
    code: otpCodeSchema,
  })
  .strict();

export const staffLoginSchema = z
  .object({
    gymSlug: z.string().trim().min(1).max(100),
    identifier: z.string().trim().min(3).max(255),
    password: z.string().min(8).max(128),
    forceLogoutPrevious: z.boolean().optional(),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(8).max(128),
    newPassword: z.string().min(8).max(128),
  })
  .strict();

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const mfaCodeBodySchema = z
  .object({
    code: totpCodeSchema,
  })
  .strict();

export const mfaRecoverBodySchema = z
  .object({
    recoveryCode: z.string().trim().min(8).max(64),
  })
  .strict();

export const mfaResetBodySchema = z
  .object({
    targetUserId: uuidSchema,
    reason: z.string().trim().min(5).max(500),
    freshTotpCode: totpCodeSchema,
  })
  .strict();

export const ownerMfaRecoveryInitiateSchema = z
  .object({
    gymSlug: z.string().trim().min(1).max(100),
    identifier: z.string().trim().min(3).max(255),
    password: z.string().min(8).max(128),
    isAnomalous: z.boolean().optional().default(false),
  })
  .strict();

export const ownerMfaRecoveryApproveSchema = z
  .object({
    targetGymId: uuidSchema,
    requestId: uuidSchema,
    kycReference: z.string().trim().min(5).max(255),
    freshTotpCode: totpCodeSchema,
    isAnomalous: z.boolean().optional(),
  })
  .strict();

export const ownerMfaRecoveryRedeemSchema = z
  .object({
    gymSlug: z.string().trim().min(1).max(100),
    requestId: uuidSchema,
    approvalToken: z.string().trim().min(32).max(256),
  })
  .strict();

export const ownerMfaRecoveryCancelSchema = z
  .object({
    requestId: uuidSchema,
    reason: z.string().trim().min(5).max(500),
    targetGymId: uuidSchema.optional(),
    freshTotpCode: totpCodeSchema.optional(),
  })
  .strict();

export const accountStatusChangeSchema = z
  .object({
    targetUserId: uuidSchema,
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const roleCodeSchema = z.enum([
  'SUPER_ADMIN',
  'GYM_OWNER',
  'GYM_ADMIN',
  'TRAINER',
  'STAFF',
  'MEMBER',
]);

export const assignRoleSchema = z
  .object({
    roleCode: roleCodeSchema,
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const revokeRoleSchema = z
  .object({
    roleCode: roleCodeSchema,
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export function parseIsoDateOnly(
  value: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function getCalendarDatePartsInTimeZone(
  date: Date,
  timeZone = 'Asia/Kolkata',
): { year: number; month: number; day: number } {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  const parsed = parseIsoDateOnly(formatted);
  if (!parsed) {
    throw new Error(`Unable to format date in timezone ${timeZone}`);
  }
  return parsed;
}

export function calculateAgeYearsInKolkata(dobIso: string, now: Date = new Date()): number | null {
  const dob = parseIsoDateOnly(dobIso);
  if (!dob) return null;
  const today = getCalendarDatePartsInTimeZone(now, 'Asia/Kolkata');
  let age = today.year - dob.year;
  if (today.month < dob.month || (today.month === dob.month && today.day < dob.day)) {
    age -= 1;
  }
  return age;
}

export const isoDateOnlySchema = z
  .string()
  .trim()
  .refine((val) => parseIsoDateOnly(val) !== null, {
    message: 'Date must be a valid calendar date in YYYY-MM-DD format',
  });

export const memberOnboardingSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    dob: isoDateOnlySchema,
    gender: z.string().trim().min(1).max(24).optional(),
    heightCm: z.number().min(50).max(260).optional(),
    emergencyContactName: z.string().trim().min(2).max(150).optional(),
    emergencyContactPhone: phoneE164Schema.optional(),
    branchId: uuidSchema.optional(),
  })
  .strict();

export const memberSelfProfileUpdateSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    dob: isoDateOnlySchema.optional(),
    gender: z.string().trim().min(1).max(24).nullable().optional(),
    heightCm: z.number().min(50).max(260).nullable().optional(),
    emergencyContactName: z.string().trim().min(2).max(150).nullable().optional(),
    emergencyContactPhone: phoneE164Schema.nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable profile field must be provided',
  });

export const memberAccountStatusSchema = z.enum([
  'LEAD',
  'REGISTERED',
  'ONBOARDING',
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
]);

export const adminMemberInitialStatusSchema = z.enum(['LEAD', 'REGISTERED', 'ONBOARDING']);

export const adminMemberListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(100).optional(),
    status: memberAccountStatusSchema.optional(),
    branchId: uuidSchema.optional(),
    registeredFrom: isoDateOnlySchema.optional(),
    registeredTo: isoDateOnlySchema.optional(),
  })
  .strict()
  .refine((q) => !q.registeredFrom || !q.registeredTo || q.registeredFrom <= q.registeredTo, {
    message: 'registeredFrom must not be after registeredTo',
  });

export const adminCreateMemberSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    phone: phoneE164Schema,
    email: z.string().trim().email().max(255).optional(),
    preferredLocale: z.enum(['en', 'te']).default('en'),
    status: adminMemberInitialStatusSchema.default('REGISTERED'),
    dob: isoDateOnlySchema.optional(),
    gender: z.string().trim().min(1).max(24).optional(),
    heightCm: z.number().min(50).max(260).optional(),
    emergencyContactName: z.string().trim().min(2).max(150).optional(),
    emergencyContactPhone: phoneE164Schema.optional(),
    branchId: uuidSchema.optional(),
  })
  .strict()
  .refine((data) => data.status === 'LEAD' || data.dob !== undefined, {
    message: 'Date of birth is required for member registration and onboarding',
    path: ['dob'],
  });

export const adminUpdateMemberSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    dob: isoDateOnlySchema.optional(),
    gender: z.string().trim().min(1).max(24).nullable().optional(),
    heightCm: z.number().min(50).max(260).nullable().optional(),
    emergencyContactName: z.string().trim().min(2).max(150).nullable().optional(),
    emergencyContactPhone: phoneE164Schema.nullable().optional(),
    branchId: uuidSchema.nullable().optional(),
    status: z.enum(['REGISTERED', 'ONBOARDING']).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable profile field must be provided',
  });

export const memberLifecycleActionSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const assignTrainerSchema = z
  .object({
    trainerId: uuidSchema,
  })
  .strict();

export type AdminMemberListQuery = z.infer<typeof adminMemberListQuerySchema>;
export type AdminCreateMemberInput = z.infer<typeof adminCreateMemberSchema>;
export type AdminUpdateMemberInput = z.infer<typeof adminUpdateMemberSchema>;
export type MemberLifecycleActionInput = z.infer<typeof memberLifecycleActionSchema>;
export type AssignTrainerInput = z.infer<typeof assignTrainerSchema>;

export const exerciseDifficultySchema = z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']);
export const exerciseLifecycleStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']);

export const createExerciseSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    description: z.string().trim().max(4000).nullable().optional(),
    mode: workoutModeSchema,
    primaryMuscleGroup: z.string().trim().min(1).max(80),
    secondaryMuscleGroups: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    equipment: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
    difficulty: exerciseDifficultySchema,
    instructions: z.array(z.string().trim().min(1).max(1000)).min(1).max(30),
    postureGuidance: z.string().trim().max(2000).nullable().optional(),
    commonMistakes: z.array(z.string().trim().min(1).max(500)).max(20).default([]),
    safetyInstructions: z.string().trim().max(2000).nullable().optional(),
    alternativeExerciseIds: z.array(uuidSchema).max(20).default([]),
  })
  .strict();

export const updateExerciseSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    mode: workoutModeSchema.optional(),
    primaryMuscleGroup: z.string().trim().min(1).max(80).optional(),
    secondaryMuscleGroups: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    equipment: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
    difficulty: exerciseDifficultySchema.optional(),
    instructions: z.array(z.string().trim().min(1).max(1000)).min(1).max(30).optional(),
    postureGuidance: z.string().trim().max(2000).nullable().optional(),
    commonMistakes: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
    safetyInstructions: z.string().trim().max(2000).nullable().optional(),
    alternativeExerciseIds: z.array(uuidSchema).max(20).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable exercise field must be provided',
  });

export const listExercisesQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    mode: workoutModeSchema.optional(),
    primaryMuscleGroup: z.string().trim().max(80).optional(),
    equipment: z.string().trim().max(80).optional(),
    difficulty: exerciseDifficultySchema.optional(),
    status: exerciseLifecycleStatusSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const createExerciseVideoUploadSchema = z
  .object({
    filename: z
      .string()
      .trim()
      .min(5)
      .max(255)
      .refine((v) => v.toLowerCase().endsWith('.mp4'), {
        message: 'Exercise video filename must end with .mp4',
      }),
    mimeType: z.literal('video/mp4'),
    sizeBytes: z
      .number()
      .int()
      .min(1)
      .max(100 * 1024 * 1024),
  })
  .strict();

export const exerciseVideoUrlQuerySchema = z
  .object({
    mediaId: uuidSchema.optional(),
    ttlSeconds: z.coerce.number().int().min(30).max(600).default(180),
  })
  .strict();

export type CreateExerciseInput = z.infer<typeof createExerciseSchema>;
export type UpdateExerciseInput = z.infer<typeof updateExerciseSchema>;
export type ListExercisesQuery = z.infer<typeof listExercisesQuerySchema>;
export type CreateExerciseVideoUploadInput = z.infer<typeof createExerciseVideoUploadSchema>;
export type ExerciseVideoUrlQuery = z.infer<typeof exerciseVideoUrlQuerySchema>;

export const registrationRequestStatusSchema = z.enum([
  'REGISTERED',
  'PENDING_APPROVAL',
  'APPROVED',
  'ACTIVATION_PENDING',
  'ACTIVE',
  'REJECTED',
  'SUSPENDED',
  'EXPIRED_INVITATION',
]);

// Public registration strictly forbids selecting privileged roles or supplying status/loginId
export const submitPublicRegistrationSchema = z
  .object({
    gymSlug: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9-]+$/i, 'Invalid gym slug'),
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().toLowerCase().email().max(255),
    phone: phoneE164Schema,
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const listRegistrationRequestsQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    status: registrationRequestStatusSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const rejectRegistrationSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const suspendRegistrationSchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
  })
  .strict();

export const approveRegistrationSchema = z
  .object({
    assignRole: z.enum(['MEMBER', 'TRAINER', 'STAFF', 'GYM_ADMIN']).optional(),
    planId: z.string().uuid().optional(),
    amountRupees: z.number().min(0).max(500000).optional(),
    paymentMethod: z.enum(['MANUAL_UPI', 'CASH', 'OTHER_APPROVED_OFFLINE_METHODS']).optional(),
    paymentReference: z.string().trim().min(2).max(128).optional(),
  })
  .strict();

export const activateAccountSchema = z
  .object({
    token: z.string().trim().min(32).max(256),
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters')
      .max(128, 'Password must be at most 128 characters'),
  })
  .strict();

export type SubmitPublicRegistrationInput = z.infer<typeof submitPublicRegistrationSchema>;
export type ListRegistrationRequestsQuery = z.infer<typeof listRegistrationRequestsQuerySchema>;
export type RejectRegistrationInput = z.infer<typeof rejectRegistrationSchema>;
export type SuspendRegistrationInput = z.infer<typeof suspendRegistrationSchema>;
export type ApproveRegistrationInput = z.infer<typeof approveRegistrationSchema>;
export type ActivateAccountInput = z.infer<typeof activateAccountSchema>;

// ============================================================================
// M3: Membership Management, QR Attendance & Payment Management Schemas
// ============================================================================

export const planDurationTypeSchema = z.enum(['CALENDAR_MONTHS', 'FIXED_DAYS']);

export const createMembershipPlanSchema = z
  .object({
    nameEn: z.string().trim().min(2).max(150),
    nameTe: z.string().trim().min(2).max(150).optional(),
    descriptionEn: z.string().trim().max(1000).nullable().optional(),
    descriptionTe: z.string().trim().max(1000).nullable().optional(),
    durationType: planDurationTypeSchema,
    durationValue: z.coerce.number().int().min(1).max(3650),
    pricePaise: z.coerce.number().int().min(100).max(100_000_000),
    promoPricePaise: z.coerce.number().int().min(100).max(100_000_000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateMembershipPlanSchema = createMembershipPlanSchema.partial().strict();

export const createMembershipOrderSchema = z
  .object({
    planId: z.string().uuid(),
    orderType: z.enum(['NEW_PURCHASE', 'RENEWAL', 'UPGRADE']).default('NEW_PURCHASE'),
    idempotencyKey: z.string().trim().min(8).max(128),
  })
  .strict();

export const createFreezeRequestSchema = z
  .object({
    subscriptionId: z.string().uuid(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const decideFreezeRequestSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    decisionReason: z.string().trim().min(3).max(500),
  })
  .strict();

export const attendanceScanSchema = z
  .object({
    qrToken: z.string().trim().min(20).max(2048),
    mode: z.enum(['CHECK_IN', 'CHECK_OUT', 'AUTO']).default('AUTO'),
  })
  .strict();

export const attendanceStaffAssistSchema = z
  .object({
    memberCode: z.string().trim().min(2).max(40),
    mode: z.enum(['CHECK_IN', 'CHECK_OUT']).default('CHECK_IN'),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

export const attendanceCorrectionSchema = z
  .object({
    recordId: z.string().uuid(),
    checkedInAt: z.string().datetime(),
    checkedOutAt: z.string().datetime().nullable().optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const upsertGymUpiConfigSchema = z
  .object({
    businessDisplayName: z.string().trim().min(2).max(150),
    upiVpa: z
      .string()
      .trim()
      .min(3)
      .max(120)
      .regex(/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/, 'Invalid UPI VPA format'),
    qrMediaObjectKey: z.string().trim().min(1).max(255),
    whatsappNumber: z.string().trim().min(8).max(20),
  })
  .strict();

export const submitManualUpiSchema = z
  .object({
    orderId: z.string().uuid(),
    submittedAmountPaise: z.coerce.number().int().min(100).max(100_000_000),
    utrReference: z
      .string()
      .trim()
      .min(6)
      .max(64)
      .regex(/^[A-Za-z0-9-]+$/, 'UTR must be alphanumeric'),
    paidAt: z.string().datetime(),
    screenshotObjectKey: z.string().trim().max(255).nullable().optional(),
  })
  .strict();

export const verifyManualUpiSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT', 'NEEDS_INFORMATION']),
    verifiedAmountPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
    bankReference: z.string().trim().min(4).max(128).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const requestRefundSchema = z
  .object({
    transactionId: z.string().uuid(),
    amountPaise: z.coerce.number().int().min(100).max(100_000_000),
    reason: z.string().trim().min(5).max(500),
    idempotencyKey: z.string().trim().min(8).max(128),
  })
  .strict();

export const decideRefundSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED', 'REFUNDED']),
    payoutUtr: z
      .string()
      .trim()
      .min(6)
      .max(64)
      .regex(/^[A-Za-z0-9-]+$/, 'Payout UTR must be alphanumeric')
      .optional(),
  })
  .strict();

export type CreateMembershipPlanInput = z.infer<typeof createMembershipPlanSchema>;
export type UpdateMembershipPlanInput = z.infer<typeof updateMembershipPlanSchema>;
export type CreateMembershipOrderInput = z.infer<typeof createMembershipOrderSchema>;
export type CreateFreezeRequestInput = z.infer<typeof createFreezeRequestSchema>;
export type DecideFreezeRequestInput = z.infer<typeof decideFreezeRequestSchema>;
export type AttendanceScanInput = z.infer<typeof attendanceScanSchema>;
export type AttendanceStaffAssistInput = z.infer<typeof attendanceStaffAssistSchema>;
export type AttendanceCorrectionInput = z.infer<typeof attendanceCorrectionSchema>;
export type UpsertGymUpiConfigInput = z.infer<typeof upsertGymUpiConfigSchema>;
export type SubmitManualUpiInput = z.infer<typeof submitManualUpiSchema>;
export type VerifyManualUpiInput = z.infer<typeof verifyManualUpiSchema>;
export type RequestRefundInput = z.infer<typeof requestRefundSchema>;
export type DecideRefundInput = z.infer<typeof decideRefundSchema>;

// ============================================================================
// Workout Engine WE-2: Workout Plan Builder, Schedules, Combinations & Calendar
// ============================================================================

export const workoutPlanStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']);
export const workoutScheduleTypeSchema = z.enum(['SINGLE', 'COMBINATION']);
export const workoutScheduleStatusSchema = z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED']);
export const workoutRecurrenceFrequencySchema = z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY']);
export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const timeHhMmSchema = z
  .string()
  .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Expected HH:mm (24h)');

export const workoutPlanExerciseInputSchema = z
  .object({
    exerciseId: uuidSchema,
    ordering: z.number().int().min(1).max(100),
    sets: z.number().int().min(1).max(30),
    targetReps: z.string().trim().min(1).max(40),
    targetWeight: z.number().min(0).max(1000).nullable().optional(),
    restSeconds: z.number().int().min(0).max(900),
    instructions: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const workoutPlanDayInputSchema = z
  .object({
    dayNumber: z.number().int().min(1).max(31),
    title: z.string().trim().min(1).max(150),
    ordering: z.number().int().min(1).max(31),
    exercises: z.array(workoutPlanExerciseInputSchema).min(1).max(40),
  })
  .strict();

export const createWorkoutPlanSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    description: z.string().trim().max(1500).nullable().optional(),
    mode: z.enum(['STRENGTH', 'RECOVERY']),
    goal: z.string().trim().max(100).nullable().optional(),
    difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).default('BEGINNER'),
    duration: z.number().int().min(1).max(52).default(4),
    days: z.array(workoutPlanDayInputSchema).min(1).max(14),
  })
  .strict();

export const updateWorkoutPlanSchema = createWorkoutPlanSchema.partial().strict();

export const listWorkoutPlansQuerySchema = z
  .object({
    status: workoutPlanStatusSchema.optional(),
    mode: z.enum(['STRENGTH', 'RECOVERY']).optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const scheduleComponentInputSchema = z
  .object({
    workoutPlanId: uuidSchema,
    durationMinutes: z.number().int().min(5).max(240),
    ordering: z.number().int().min(1).max(10),
  })
  .strict();

export const createWorkoutScheduleSchema = z
  .object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).nullable().optional(),
    scheduleType: workoutScheduleTypeSchema,
    mode: z.enum(['STRENGTH', 'RECOVERY']).default('STRENGTH'),
    trainerId: uuidSchema.optional(),
    scheduledDate: isoDateSchema,
    startTime: timeHhMmSchema,
    durationMinutes: z.number().int().min(5).max(480),
    components: z.array(scheduleComponentInputSchema).min(1).max(8),
    memberIds: z.array(uuidSchema).min(1).max(100),
    recurrenceFrequency: workoutRecurrenceFrequencySchema.default('NONE'),
    recurrenceWeekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    recurrenceEndDate: isoDateSchema.nullable().optional(),
    recurrenceCount: z.number().int().min(1).max(60).nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const planIds = data.components.map((c) => c.workoutPlanId);
    if (new Set(planIds).size !== planIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['components'],
        message: 'Duplicate workout plan components are not allowed.',
      });
    }
    if (data.scheduleType === 'SINGLE' && data.components.length !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['components'],
        message: 'Single workout schedule requires exactly 1 component.',
      });
    }
    if (data.scheduleType === 'COMBINATION' && data.components.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['components'],
        message: 'Combination workout schedule requires at least 2 distinct components.',
      });
    }
  });

export const updateWorkoutScheduleSchema = z
  .object({
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    trainerId: uuidSchema.optional(),
    scheduledDate: isoDateSchema.optional(),
    startTime: timeHhMmSchema.optional(),
    durationMinutes: z.number().int().min(5).max(480).optional(),
    memberIds: z.array(uuidSchema).min(1).max(100).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const cancelWorkoutScheduleSchema = z
  .object({
    reason: z.string().trim().min(2).max(500),
  })
  .strict();

export const listWorkoutSchedulesQuerySchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    trainerId: uuidSchema.optional(),
    memberId: uuidSchema.optional(),
    scheduleType: workoutScheduleTypeSchema.optional(),
    mode: z.enum(['STRENGTH', 'RECOVERY']).optional(),
    status: workoutScheduleStatusSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export const workoutCalendarQuerySchema = z
  .object({
    view: z.enum(['day', 'week', 'month']).default('week'),
    date: isoDateSchema.optional(),
    trainerId: uuidSchema.optional(),
    memberId: uuidSchema.optional(),
    scheduleType: workoutScheduleTypeSchema.optional(),
    mode: z.enum(['STRENGTH', 'RECOVERY']).optional(),
    status: workoutScheduleStatusSchema.optional(),
  })
  .strict();

export type CreateWorkoutPlanInput = z.infer<typeof createWorkoutPlanSchema>;
export type UpdateWorkoutPlanInput = z.infer<typeof updateWorkoutPlanSchema>;
export type ListWorkoutPlansQuery = z.infer<typeof listWorkoutPlansQuerySchema>;
export type CreateWorkoutScheduleInput = z.infer<typeof createWorkoutScheduleSchema>;
export type UpdateWorkoutScheduleInput = z.infer<typeof updateWorkoutScheduleSchema>;
export type CancelWorkoutScheduleInput = z.infer<typeof cancelWorkoutScheduleSchema>;
export type ListWorkoutSchedulesQuery = z.infer<typeof listWorkoutSchedulesQuerySchema>;
export type WorkoutCalendarQuery = z.infer<typeof workoutCalendarQuerySchema>;
