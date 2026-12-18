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
  })
  .strict();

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
