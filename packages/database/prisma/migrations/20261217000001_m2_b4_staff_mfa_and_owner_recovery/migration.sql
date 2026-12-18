-- M2-B4 Staff MFA & DEC-M2-11 Sole GYM_OWNER Recovery Table (Forward-Only Migration)

CREATE TYPE "OwnerMfaRecoveryStatus" AS ENUM (
    'PENDING_VERIFICATION',
    'APPROVED_WAITING',
    'COMPLETED',
    'CANCELLED',
    'EXPIRED',
    'REJECTED'
);

CREATE TABLE "owner_mfa_recovery_requests" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "initiated_by_user_id" UUID,
    "first_approver_user_id" UUID,
    "second_approver_user_id" UUID,
    "is_anomalous" BOOLEAN NOT NULL DEFAULT false,
    "requires_dual_approval" BOOLEAN NOT NULL DEFAULT false,
    "kyc_reference" VARCHAR(255),
    "approval_token_hash" VARCHAR(128),
    "status" "OwnerMfaRecoveryStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "failed_redeem_attempts" INTEGER NOT NULL DEFAULT 0,
    "eligible_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "approved_at" TIMESTAMPTZ(6),
    "consumed_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "owner_mfa_recovery_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "owner_mfa_recovery_requests_approval_token_hash_key"
    ON "owner_mfa_recovery_requests"("approval_token_hash");

CREATE INDEX "owner_mfa_recovery_requests_gym_id_owner_user_id_status_idx"
    ON "owner_mfa_recovery_requests"("gym_id", "owner_user_id", "status");

CREATE INDEX "owner_mfa_recovery_requests_gym_id_owner_user_id_created_at_idx"
    ON "owner_mfa_recovery_requests"("gym_id", "owner_user_id", "created_at" DESC);

-- Max 1 active/pending recovery request per owner per gym
CREATE UNIQUE INDEX "owner_mfa_recovery_one_active_idx"
    ON "owner_mfa_recovery_requests"("gym_id", "owner_user_id")
    WHERE "status" IN ('PENDING_VERIFICATION', 'APPROVED_WAITING');

ALTER TABLE "owner_mfa_recovery_requests"
    ADD CONSTRAINT "chk_owner_mfa_recovery_failed_attempts_non_negative"
    CHECK ("failed_redeem_attempts" >= 0),
    ADD CONSTRAINT "chk_owner_mfa_recovery_approver1_not_owner"
    CHECK ("first_approver_user_id" IS NULL OR "first_approver_user_id" <> "owner_user_id"),
    ADD CONSTRAINT "chk_owner_mfa_recovery_approver2_distinct"
    CHECK (
        "second_approver_user_id" IS NULL
        OR (
            "second_approver_user_id" <> "owner_user_id"
            AND "second_approver_user_id" <> "first_approver_user_id"
        )
    );

ALTER TABLE "owner_mfa_recovery_requests"
    ADD CONSTRAINT "owner_mfa_recovery_requests_gym_id_fkey"
    FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "owner_mfa_recovery_requests"
    ADD CONSTRAINT "owner_mfa_recovery_requests_gym_id_owner_user_id_fkey"
    FOREIGN KEY ("gym_id", "owner_user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Fail-closed PostgreSQL Row-Level Security
ALTER TABLE "owner_mfa_recovery_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "owner_mfa_recovery_requests" FORCE ROW LEVEL SECURITY;

CREATE POLICY "owner_mfa_recovery_requests_rls" ON "owner_mfa_recovery_requests"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "owner_mfa_recovery_requests" TO "gym_app";
    REVOKE DELETE ON TABLE "owner_mfa_recovery_requests" FROM "gym_app";
  END IF;
END
$$;
