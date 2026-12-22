-- M3: Membership Freeze Requests, QR Attendance Records, QR Nonce Replay Registry & Atomic Receipt Sequences
-- Forward-only migration with ENABLE + FORCE ROW LEVEL SECURITY and least-privilege gym_app grants.

CREATE TYPE "FreezeRequestStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED'
);

CREATE TYPE "AttendanceCheckInMethod" AS ENUM (
  'QR_SCAN',
  'STAFF_ASSIST',
  'MANUAL_CORRECTION'
);

CREATE TYPE "AttendanceRecordStatus" AS ENUM (
  'CHECKED_IN',
  'CHECKED_OUT',
  'VOIDED_BY_CORRECTION'
);

CREATE TABLE "membership_freeze_requests" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "subscription_id" UUID NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE NOT NULL,
  "freeze_days" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "FreezeRequestStatus" NOT NULL DEFAULT 'PENDING',
  "requested_by_user_id" UUID NOT NULL,
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMPTZ(6),
  "decision_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "membership_freeze_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "membership_freeze_requests_gym_id_id_key" UNIQUE ("gym_id", "id"),
  CONSTRAINT "membership_freeze_requests_days_chk" CHECK ("freeze_days" > 0 AND "end_date" >= "start_date"),
  CONSTRAINT "membership_freeze_requests_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "membership_freeze_requests_member_fkey" FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "membership_freeze_requests_sub_fkey" FOREIGN KEY ("gym_id", "subscription_id") REFERENCES "membership_subscriptions"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "membership_freeze_requests_gym_status_created_idx"
  ON "membership_freeze_requests"("gym_id", "status", "created_at" DESC);
CREATE INDEX "membership_freeze_requests_gym_member_status_idx"
  ON "membership_freeze_requests"("gym_id", "member_id", "status");
CREATE INDEX "membership_freeze_requests_gym_sub_idx"
  ON "membership_freeze_requests"("gym_id", "subscription_id");

CREATE TABLE "attendance_records" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "subscription_id" UUID,
  "attendance_date" DATE NOT NULL,
  "status" "AttendanceRecordStatus" NOT NULL DEFAULT 'CHECKED_IN',
  "method" "AttendanceCheckInMethod" NOT NULL DEFAULT 'QR_SCAN',
  "checked_in_at" TIMESTAMPTZ(6) NOT NULL,
  "checked_out_at" TIMESTAMPTZ(6),
  "recorded_by_user_id" UUID NOT NULL,
  "corrected_from_id" UUID,
  "correction_reason" TEXT,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attendance_records_gym_id_id_key" UNIQUE ("gym_id", "id"),
  CONSTRAINT "attendance_records_checkout_chk" CHECK ("checked_out_at" IS NULL OR "checked_out_at" >= "checked_in_at"),
  CONSTRAINT "attendance_records_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "attendance_records_member_fkey" FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "attendance_records_sub_fkey" FOREIGN KEY ("gym_id", "subscription_id") REFERENCES "membership_subscriptions"("gym_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE INDEX "attendance_records_gym_date_status_idx"
  ON "attendance_records"("gym_id", "attendance_date", "status");
CREATE INDEX "attendance_records_gym_member_checked_in_idx"
  ON "attendance_records"("gym_id", "member_id", "checked_in_at" DESC);

-- Prevent duplicate active check-in for the same member on the same day
CREATE UNIQUE INDEX "attendance_records_one_active_checkin_per_day_key"
  ON "attendance_records"("gym_id", "member_id", "attendance_date")
  WHERE "status" = 'CHECKED_IN';

CREATE TABLE "attendance_qr_nonces" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "member_id" UUID NOT NULL,
  "nonce_hash" VARCHAR(64) NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "consumed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "attendance_qr_nonces_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attendance_qr_nonces_gym_nonce_key" UNIQUE ("gym_id", "nonce_hash"),
  CONSTRAINT "attendance_qr_nonces_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "attendance_qr_nonces_member_fkey" FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "attendance_qr_nonces_gym_expires_idx"
  ON "attendance_qr_nonces"("gym_id", "expires_at");

CREATE TABLE "gym_receipt_sequences" (
  "gym_id" UUID NOT NULL,
  "prefix" VARCHAR(16) NOT NULL DEFAULT 'RCPT',
  "last_sequence" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "gym_receipt_sequences_pkey" PRIMARY KEY ("gym_id"),
  CONSTRAINT "gym_receipt_sequences_last_seq_chk" CHECK ("last_sequence" >= 0),
  CONSTRAINT "gym_receipt_sequences_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- ENABLE & FORCE Row Level Security + least-privilege gym_app grants (no DELETE on immutable records)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'membership_freeze_requests',
    'attendance_records',
    'attendance_qr_nonces',
    'gym_receipt_sequences'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid) WITH CHECK ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid)',
      t || '_tenant_isolation',
      t
    );
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gym_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE
      "membership_freeze_requests",
      "attendance_records",
      "gym_receipt_sequences"
    TO gym_app;
    GRANT SELECT, INSERT ON TABLE
      "attendance_qr_nonces"
    TO gym_app;
  END IF;
END $$;
