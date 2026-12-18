-- M2-B1 Authentication Foundation (Forward-Only Migration)
-- 1. AuthLevel enum
-- 2. User lockout, suspension, phone verification & token_epoch fields + CHECKs
-- 3. RefreshToken rotation, auth_level, composite self-FK & DELETE revocation from gym_app
-- 4. UserMfaSecret key_version, lockout & reset audit fields + CHECKs
-- 5. UserRole auditable assignment/revocation fields

-- 1. AuthLevel enum
CREATE TYPE "AuthLevel" AS ENUM ('FULL', 'MFA_PENDING', 'MFA_ENROLLMENT_REQUIRED');

-- 2. users additions
ALTER TABLE "users"
    ADD COLUMN "phone_verified_at" TIMESTAMPTZ(6),
    ADD COLUMN "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "locked_until" TIMESTAMPTZ(6),
    ADD COLUMN "suspended_at" TIMESTAMPTZ(6),
    ADD COLUMN "suspension_reason" TEXT,
    ADD COLUMN "token_epoch" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "users"
    ADD CONSTRAINT "chk_users_failed_login_attempts_non_negative" CHECK ("failed_login_attempts" >= 0),
    ADD CONSTRAINT "chk_users_token_epoch_positive" CHECK ("token_epoch" >= 1);

-- 3. refresh_tokens additions & audit-preserving constraints
ALTER TABLE "refresh_tokens"
    ADD COLUMN "auth_level" "AuthLevel" NOT NULL DEFAULT 'FULL',
    ADD COLUMN "ip_hash" VARCHAR(64),
    ADD COLUMN "used_at" TIMESTAMPTZ(6),
    ADD COLUMN "last_used_at" TIMESTAMPTZ(6),
    ADD COLUMN "replaced_by_token_id" UUID,
    ADD COLUMN "revocation_reason" VARCHAR(64);

CREATE UNIQUE INDEX "refresh_tokens_gym_id_id_key" ON "refresh_tokens"("gym_id", "id");

ALTER TABLE "refresh_tokens"
    ADD CONSTRAINT "chk_refresh_tokens_not_self_replaced"
    CHECK ("replaced_by_token_id" IS NULL OR "replaced_by_token_id" <> "id");

ALTER TABLE "refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_gym_id_replaced_by_token_id_fkey"
    FOREIGN KEY ("gym_id", "replaced_by_token_id")
    REFERENCES "refresh_tokens"("gym_id", "id")
    ON DELETE SET NULL ("replaced_by_token_id") ON UPDATE NO ACTION;

-- 4. user_mfa_secrets additions
ALTER TABLE "user_mfa_secrets"
    ADD COLUMN "key_version" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "locked_until" TIMESTAMPTZ(6),
    ADD COLUMN "reset_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "last_reset_at" TIMESTAMPTZ(6),
    ADD COLUMN "last_reset_by_user_id" UUID;

ALTER TABLE "user_mfa_secrets"
    ADD CONSTRAINT "chk_user_mfa_secrets_key_version_positive" CHECK ("key_version" >= 1),
    ADD CONSTRAINT "chk_user_mfa_secrets_failed_attempts_non_negative" CHECK ("failed_attempts" >= 0),
    ADD CONSTRAINT "chk_user_mfa_secrets_reset_count_non_negative" CHECK ("reset_count" >= 0);

-- 5. user_roles additions
ALTER TABLE "user_roles"
    ADD COLUMN "assigned_by_user_id" UUID,
    ADD COLUMN "revoked_at" TIMESTAMPTZ(6),
    ADD COLUMN "revoked_by_user_id" UUID;

DROP INDEX "user_roles_gym_id_user_id_idx";
CREATE INDEX "user_roles_gym_id_user_id_revoked_at_idx" ON "user_roles"("gym_id", "user_id", "revoked_at");

-- 6. Revoke DELETE on refresh_tokens from gym_app (soft-revocation only via revoked_at)
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app') THEN
    REVOKE DELETE ON TABLE "refresh_tokens" FROM "gym_app";
  END IF;
END
$$;
