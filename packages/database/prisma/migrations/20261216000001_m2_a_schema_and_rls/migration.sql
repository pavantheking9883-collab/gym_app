-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('SUPER_ADMIN', 'GYM_OWNER', 'GYM_ADMIN', 'TRAINER', 'STAFF', 'MEMBER');

-- CreateEnum
CREATE TYPE "MemberAccountStatus" AS ENUM ('LEAD', 'REGISTERED', 'ONBOARDING', 'ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "PlanDurationType" AS ENUM ('CALENDAR_MONTHS', 'FIXED_DAYS');

-- CreateEnum
CREATE TYPE "MembershipSubscriptionStatus" AS ENUM ('PENDING_PAYMENT', 'UPCOMING', 'ACTIVE', 'EXPIRING', 'EXPIRED', 'CANCELLED', 'SUSPENDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('MANUAL_UPI', 'RAZORPAY', 'CASHFREE', 'CASH', 'OTHER_APPROVED_OFFLINE_METHODS');

-- CreateEnum
CREATE TYPE "PaymentOrderType" AS ENUM ('NEW_PURCHASE', 'RENEWAL', 'UPGRADE');

-- CreateEnum
CREATE TYPE "PaymentOrderStatus" AS ENUM ('CREATED', 'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ManualUpiSubmissionStatus" AS ENUM ('INITIATED', 'SUBMITTED', 'PENDING_VERIFICATION', 'PARTIAL_PAYMENT_REVIEW', 'EXCESS_PAYMENT_REVIEW', 'NEEDS_INFORMATION', 'FLAGGED', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PaymentTransactionStatus" AS ENUM ('INITIATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'INITIATED', 'PROCESSING', 'REFUNDED', 'PARTIALLY_REFUNDED', 'REJECTED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GstRegistrationStatus" AS ENUM ('UNREGISTERED', 'REGISTERED');

-- AlterTable
ALTER TABLE "gyms" ADD COLUMN     "gst_registration_status" "GstRegistrationStatus" NOT NULL DEFAULT 'UNREGISTERED',
ADD COLUMN     "gstin" VARCHAR(20);

-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "email" VARCHAR(255),
    "password_hash" TEXT,
    "preferred_locale" VARCHAR(5) NOT NULL DEFAULT 'en',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "mfa_required" BOOLEAN NOT NULL DEFAULT false,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" "RoleCode" NOT NULL,
    "name" VARCHAR(80) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "description" VARCHAR(255),

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "family_id" UUID NOT NULL,
    "device_info" VARCHAR(255),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_mfa_secrets" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "encrypted_secret" TEXT NOT NULL,
    "recovery_code_hashes" TEXT[],
    "enrolled_at" TIMESTAMPTZ(6),
    "enrollment_deadline_at" TIMESTAMPTZ(6),
    "last_verified_step" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_mfa_secrets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_profiles" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "branch_id" UUID,
    "user_id" UUID NOT NULL,
    "member_code" VARCHAR(40) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "status" "MemberAccountStatus" NOT NULL DEFAULT 'REGISTERED',
    "dob" DATE,
    "gender" VARCHAR(24),
    "height_cm" DECIMAL(5,2),
    "emergency_contact_name" VARCHAR(150),
    "emergency_contact_phone" VARCHAR(20),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "member_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_consents" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "consent_type" VARCHAR(80) NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "ip_address" VARCHAR(64),
    "accepted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trainer_profiles" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "branch_id" UUID,
    "user_id" UUID NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "specializations" TEXT[],
    "is_accepting_clients" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "trainer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trainer_assignments" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassigned_at" TIMESTAMPTZ(6),

    CONSTRAINT "trainer_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_plans" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "branch_id" UUID,
    "name_en" VARCHAR(150) NOT NULL,
    "name_te" VARCHAR(150) NOT NULL,
    "description_en" TEXT,
    "description_te" TEXT,
    "benefits_json" JSONB,
    "duration_type" "PlanDurationType" NOT NULL,
    "duration_value" INTEGER NOT NULL,
    "price_paise" BIGINT NOT NULL,
    "promo_price_paise" BIGINT,
    "effective_from" TIMESTAMPTZ(6),
    "effective_until" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "membership_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_subscriptions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "status" "MembershipSubscriptionStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at_exclusive" TIMESTAMPTZ(6) NOT NULL,
    "net_paid_paise" BIGINT NOT NULL DEFAULT 0,
    "renewed_from_subscription_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "membership_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_history" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "event_type" VARCHAR(80) NOT NULL,
    "from_status" "MembershipSubscriptionStatus",
    "to_status" "MembershipSubscriptionStatus",
    "old_plan_id" UUID,
    "new_plan_id" UUID,
    "reason" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "membership_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gym_upi_configs" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "branch_id" UUID,
    "business_display_name" VARCHAR(150) NOT NULL,
    "upi_vpa" VARCHAR(120) NOT NULL,
    "qr_media_object_key" VARCHAR(255) NOT NULL,
    "whatsapp_number" VARCHAR(20) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "effective_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_until" TIMESTAMPTZ(6),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gym_upi_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_orders" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "subscription_id" UUID,
    "order_type" "PaymentOrderType" NOT NULL DEFAULT 'NEW_PURCHASE',
    "status" "PaymentOrderStatus" NOT NULL DEFAULT 'CREATED',
    "payable_amount_paise" BIGINT NOT NULL,
    "verified_amount_paise" BIGINT NOT NULL DEFAULT 0,
    "remaining_due_paise" BIGINT NOT NULL,
    "excess_amount_paise" BIGINT NOT NULL DEFAULT 0,
    "refunded_amount_paise" BIGINT NOT NULL DEFAULT 0,
    "adjusted_amount_paise" BIGINT NOT NULL DEFAULT 0,
    "unused_credit_paise" BIGINT NOT NULL DEFAULT 0,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manual_upi_submissions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "upi_config_id" UUID NOT NULL,
    "submission_code" VARCHAR(40) NOT NULL,
    "payable_amount_paise" BIGINT NOT NULL,
    "submitted_amount_paise" BIGINT NOT NULL,
    "verified_amount_paise" BIGINT NOT NULL DEFAULT 0,
    "utr_reference" VARCHAR(64) NOT NULL,
    "paid_at" TIMESTAMPTZ(6) NOT NULL,
    "screenshot_object_key" VARCHAR(255),
    "screenshot_sha256" VARCHAR(64),
    "whatsapp_shared_at" TIMESTAMPTZ(6),
    "status" "ManualUpiSubmissionStatus" NOT NULL DEFAULT 'INITIATED',
    "resolution_type" VARCHAR(48),
    "member_consent_recorded_at" TIMESTAMPTZ(6),
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "rejection_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "manual_upi_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider" "PaymentMethodType" NOT NULL,
    "provider_order_id" VARCHAR(128),
    "external_reference" VARCHAR(128) NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "status" "PaymentTransactionStatus" NOT NULL DEFAULT 'INITIATED',
    "verified_by_user_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "gym_id" UUID,
    "provider" "PaymentMethodType" NOT NULL,
    "provider_event_id" VARCHAR(128) NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "payload_json" JSONB NOT NULL,
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refund_records" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "amount_paise" BIGINT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" TEXT NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "provider_refund_id" VARCHAR(128),
    "payout_utr" VARCHAR(64),
    "requested_by_user_id" UUID NOT NULL,
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "settled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "refund_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipts" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "receipt_number" VARCHAR(64) NOT NULL,
    "amount_received_paise" BIGINT NOT NULL,
    "payment_method" "PaymentMethodType" NOT NULL,
    "payment_reference" VARCHAR(128) NOT NULL,
    "gst_registration_status" "GstRegistrationStatus" NOT NULL DEFAULT 'UNREGISTERED',
    "gstin" VARCHAR(20),
    "tax_paise" BIGINT NOT NULL DEFAULT 0,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branches_gym_id_is_active_idx" ON "branches"("gym_id", "is_active");

-- CreateIndex
CREATE INDEX "users_gym_id_is_active_idx" ON "users"("gym_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "users_gym_id_phone_key" ON "users"("gym_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_gym_id_email_key" ON "users"("gym_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE INDEX "user_roles_gym_id_user_id_idx" ON "user_roles"("gym_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_gym_id_user_id_role_id_key" ON "user_roles"("gym_id", "user_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_gym_id_user_id_revoked_at_idx" ON "refresh_tokens"("gym_id", "user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_mfa_secrets_user_id_key" ON "user_mfa_secrets"("user_id");

-- CreateIndex
CREATE INDEX "user_mfa_secrets_gym_id_user_id_idx" ON "user_mfa_secrets"("gym_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "member_profiles_user_id_key" ON "member_profiles"("user_id");

-- CreateIndex
CREATE INDEX "member_profiles_gym_id_status_idx" ON "member_profiles"("gym_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "member_profiles_gym_id_member_code_key" ON "member_profiles"("gym_id", "member_code");

-- CreateIndex
CREATE INDEX "member_consents_gym_id_member_id_consent_type_idx" ON "member_consents"("gym_id", "member_id", "consent_type");

-- CreateIndex
CREATE UNIQUE INDEX "trainer_profiles_user_id_key" ON "trainer_profiles"("user_id");

-- CreateIndex
CREATE INDEX "trainer_profiles_gym_id_is_accepting_clients_idx" ON "trainer_profiles"("gym_id", "is_accepting_clients");

-- CreateIndex
CREATE INDEX "trainer_assignments_gym_id_trainer_id_is_active_idx" ON "trainer_assignments"("gym_id", "trainer_id", "is_active");

-- CreateIndex
CREATE INDEX "trainer_assignments_gym_id_member_id_is_active_idx" ON "trainer_assignments"("gym_id", "member_id", "is_active");

-- CreateIndex
CREATE INDEX "membership_plans_gym_id_is_active_effective_from_idx" ON "membership_plans"("gym_id", "is_active", "effective_from");

-- CreateIndex
CREATE INDEX "membership_subscriptions_gym_id_member_id_status_idx" ON "membership_subscriptions"("gym_id", "member_id", "status");

-- CreateIndex
CREATE INDEX "membership_subscriptions_gym_id_ends_at_exclusive_idx" ON "membership_subscriptions"("gym_id", "ends_at_exclusive");

-- CreateIndex
CREATE INDEX "membership_history_gym_id_subscription_id_created_at_idx" ON "membership_history"("gym_id", "subscription_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "gym_upi_configs_gym_id_is_active_effective_from_idx" ON "gym_upi_configs"("gym_id", "is_active", "effective_from" DESC);

-- CreateIndex
CREATE INDEX "payment_orders_gym_id_member_id_status_idx" ON "payment_orders"("gym_id", "member_id", "status");

-- CreateIndex
CREATE INDEX "payment_orders_gym_id_status_created_at_idx" ON "payment_orders"("gym_id", "status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "payment_orders_gym_id_idempotency_key_key" ON "payment_orders"("gym_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "manual_upi_submissions_gym_id_order_id_status_idx" ON "manual_upi_submissions"("gym_id", "order_id", "status");

-- CreateIndex
CREATE INDEX "manual_upi_submissions_gym_id_status_created_at_idx" ON "manual_upi_submissions"("gym_id", "status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "manual_upi_submissions_gym_id_submission_code_key" ON "manual_upi_submissions"("gym_id", "submission_code");

-- CreateIndex
CREATE INDEX "payment_transactions_gym_id_order_id_idx" ON "payment_transactions"("gym_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_gym_id_provider_external_reference_key" ON "payment_transactions"("gym_id", "provider", "external_reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_provider_provider_event_id_key" ON "payment_webhook_events"("provider", "provider_event_id");

-- CreateIndex
CREATE INDEX "refund_records_gym_id_transaction_id_status_idx" ON "refund_records"("gym_id", "transaction_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "refund_records_gym_id_idempotency_key_key" ON "refund_records"("gym_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "receipts_gym_id_member_id_issued_at_idx" ON "receipts"("gym_id", "member_id", "issued_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "receipts_gym_id_receipt_number_key" ON "receipts"("gym_id", "receipt_number");

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_mfa_secrets" ADD CONSTRAINT "user_mfa_secrets_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_mfa_secrets" ADD CONSTRAINT "user_mfa_secrets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_consents" ADD CONSTRAINT "member_consents_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_consents" ADD CONSTRAINT "member_consents_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_profiles" ADD CONSTRAINT "trainer_profiles_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_profiles" ADD CONSTRAINT "trainer_profiles_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_profiles" ADD CONSTRAINT "trainer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_assignments" ADD CONSTRAINT "trainer_assignments_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_assignments" ADD CONSTRAINT "trainer_assignments_trainer_id_fkey" FOREIGN KEY ("trainer_id") REFERENCES "trainer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trainer_assignments" ADD CONSTRAINT "trainer_assignments_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_plans" ADD CONSTRAINT "membership_plans_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_plans" ADD CONSTRAINT "membership_plans_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_subscriptions" ADD CONSTRAINT "membership_subscriptions_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_subscriptions" ADD CONSTRAINT "membership_subscriptions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_subscriptions" ADD CONSTRAINT "membership_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_subscriptions" ADD CONSTRAINT "membership_subscriptions_renewed_from_subscription_id_fkey" FOREIGN KEY ("renewed_from_subscription_id") REFERENCES "membership_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_history" ADD CONSTRAINT "membership_history_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_history" ADD CONSTRAINT "membership_history_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "membership_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gym_upi_configs" ADD CONSTRAINT "gym_upi_configs_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gym_upi_configs" ADD CONSTRAINT "gym_upi_configs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "membership_subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_upi_submissions" ADD CONSTRAINT "manual_upi_submissions_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_upi_submissions" ADD CONSTRAINT "manual_upi_submissions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_upi_submissions" ADD CONSTRAINT "manual_upi_submissions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "payment_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_upi_submissions" ADD CONSTRAINT "manual_upi_submissions_upi_config_id_fkey" FOREIGN KEY ("upi_config_id") REFERENCES "gym_upi_configs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "payment_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_records" ADD CONSTRAINT "refund_records_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_records" ADD CONSTRAINT "refund_records_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "payment_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "member_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "payment_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- M2-A Financial Integrity & Domain CHECK Constraints
-- ============================================================================

ALTER TABLE "membership_plans"
  ADD CONSTRAINT "chk_membership_plans_duration_positive" CHECK ("duration_value" > 0),
  ADD CONSTRAINT "chk_membership_plans_price_non_negative" CHECK ("price_paise" >= 0),
  ADD CONSTRAINT "chk_membership_plans_promo_non_negative" CHECK ("promo_price_paise" IS NULL OR "promo_price_paise" >= 0);

ALTER TABLE "membership_subscriptions"
  ADD CONSTRAINT "chk_membership_subscriptions_interval" CHECK ("ends_at_exclusive" > "starts_at"),
  ADD CONSTRAINT "chk_membership_subscriptions_net_paid_non_negative" CHECK ("net_paid_paise" >= 0);

ALTER TABLE "payment_orders"
  ADD CONSTRAINT "chk_payment_orders_amounts_non_negative" CHECK (
    "payable_amount_paise" >= 0 AND
    "verified_amount_paise" >= 0 AND
    "remaining_due_paise" >= 0 AND
    "excess_amount_paise" >= 0 AND
    "refunded_amount_paise" >= 0 AND
    "adjusted_amount_paise" >= 0 AND
    "unused_credit_paise" >= 0
  );

ALTER TABLE "manual_upi_submissions"
  ADD CONSTRAINT "chk_manual_upi_amounts" CHECK (
    "payable_amount_paise" >= 0 AND
    "submitted_amount_paise" > 0 AND
    "verified_amount_paise" >= 0
  );

ALTER TABLE "payment_transactions"
  ADD CONSTRAINT "chk_payment_transactions_amount_positive" CHECK ("amount_paise" > 0);

ALTER TABLE "refund_records"
  ADD CONSTRAINT "chk_refund_records_amount_positive" CHECK ("amount_paise" > 0);

ALTER TABLE "receipts"
  ADD CONSTRAINT "chk_receipts_amounts_non_negative" CHECK ("amount_received_paise" >= 0 AND "tax_paise" >= 0);

-- ============================================================================
-- M2-A Partial Unique Indexes (Concurrency, Renewal Limit & UTR Uniqueness)
-- ============================================================================

CREATE UNIQUE INDEX "membership_subscriptions_one_active_per_member_idx"
  ON "membership_subscriptions"("gym_id", "member_id")
  WHERE "status" IN ('ACTIVE', 'EXPIRING');

CREATE UNIQUE INDEX "membership_subscriptions_one_upcoming_per_member_idx"
  ON "membership_subscriptions"("gym_id", "member_id")
  WHERE "status" = 'UPCOMING';

CREATE UNIQUE INDEX "trainer_assignments_one_active_idx"
  ON "trainer_assignments"("gym_id", "trainer_id", "member_id")
  WHERE "is_active" = true;

CREATE UNIQUE INDEX "manual_upi_submissions_active_utr_per_gym_idx"
  ON "manual_upi_submissions"("gym_id", "utr_reference")
  WHERE "status" NOT IN ('REJECTED', 'CANCELLED', 'EXPIRED');

-- ============================================================================
-- M2-A PostgreSQL Row-Level Security (FORCE RLS, Fail-Closed)
-- ============================================================================

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'branches',
    'users',
    'user_roles',
    'refresh_tokens',
    'user_mfa_secrets',
    'member_profiles',
    'member_consents',
    'trainer_profiles',
    'trainer_assignments',
    'membership_plans',
    'membership_subscriptions',
    'membership_history',
    'gym_upi_configs',
    'payment_orders',
    'manual_upi_submissions',
    'payment_transactions',
    'refund_records',
    'receipts'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid) WITH CHECK ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid)',
      tbl || '_rls',
      tbl
    );
  END LOOP;
END
$$;

-- ============================================================================
-- M2-A Least-Privilege & Immutability Grants for gym_app
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app') THEN
    -- Global RBAC catalog: read-only for gym_app
    REVOKE INSERT, UPDATE, DELETE ON TABLE "roles", "permissions", "role_permissions" FROM "gym_app";
    GRANT SELECT ON TABLE "roles", "permissions", "role_permissions" TO "gym_app";

    -- Immutable compliance & financial ledger tables: append-only (SELECT, INSERT)
    REVOKE UPDATE, DELETE ON TABLE "member_consents", "membership_history", "payment_transactions", "receipts" FROM "gym_app";
    GRANT SELECT, INSERT ON TABLE "member_consents", "membership_history", "payment_transactions", "receipts" TO "gym_app";

    -- Ensure migration table remains completely inaccessible to gym_app
    REVOKE ALL PRIVILEGES ON TABLE "_prisma_migrations" FROM "gym_app";
  END IF;
END
$$;
