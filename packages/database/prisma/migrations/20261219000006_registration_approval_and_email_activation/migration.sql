-- Registration Approval & Email Account Activation Foundation
-- Forward-only migration: login_id on users, RegistrationRequest & AccountActivationInvitation tables,
-- partial unique indexes (no duplicate active registrations, at most one active invitation per request),
-- ENABLE + FORCE ROW LEVEL SECURITY, and least-privilege gym_app grants (no DELETE).

CREATE TYPE "RegistrationRequestStatus" AS ENUM (
  'REGISTERED',
  'PENDING_APPROVAL',
  'APPROVED',
  'ACTIVATION_PENDING',
  'ACTIVE',
  'REJECTED',
  'SUSPENDED',
  'EXPIRED_INVITATION'
);

CREATE TYPE "EmailDeliveryStatus" AS ENUM (
  'PENDING',
  'SENT',
  'FAILED',
  'UNAVAILABLE'
);

ALTER TABLE "users"
ADD COLUMN "login_id" VARCHAR(64);

ALTER TABLE "users"
ADD CONSTRAINT "users_gym_id_login_id_key" UNIQUE ("gym_id", "login_id");

CREATE TABLE "registration_requests" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "full_name" VARCHAR(150) NOT NULL,
  "email" VARCHAR(255) NOT NULL,
  "phone" VARCHAR(20) NOT NULL,
  "requested_role" "RoleCode" NOT NULL DEFAULT 'MEMBER',
  "status" "RegistrationRequestStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "assigned_login_id" VARCHAR(64),
  "user_id" UUID,
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMPTZ(6),
  "rejection_reason" VARCHAR(500),
  "suspension_reason" VARCHAR(500),
  "notes" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "registration_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "registration_requests_gym_id_id_key" UNIQUE ("gym_id", "id"),
  CONSTRAINT "registration_requests_gym_id_assigned_login_id_key" UNIQUE ("gym_id", "assigned_login_id"),
  CONSTRAINT "registration_requests_name_chk" CHECK (char_length(trim("full_name")) >= 1),
  CONSTRAINT "registration_requests_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "registration_requests_user_fkey" FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE,
  CONSTRAINT "registration_requests_reviewer_fkey" FOREIGN KEY ("gym_id", "reviewed_by_user_id") REFERENCES "users"("gym_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE INDEX "registration_requests_gym_status_created_idx"
  ON "registration_requests"("gym_id", "status", "created_at" DESC);

-- Prevent duplicate active/pending registrations per gym for email and phone
CREATE UNIQUE INDEX "registration_requests_active_email_key"
  ON "registration_requests"("gym_id", lower("email"))
  WHERE "status" IN ('REGISTERED', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVATION_PENDING', 'ACTIVE');

CREATE UNIQUE INDEX "registration_requests_active_phone_key"
  ON "registration_requests"("gym_id", "phone")
  WHERE "status" IN ('REGISTERED', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVATION_PENDING', 'ACTIVE');

CREATE TABLE "account_activation_invitations" (
  "id" UUID NOT NULL,
  "gym_id" UUID NOT NULL,
  "registration_request_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "email" VARCHAR(255) NOT NULL,
  "login_id" VARCHAR(64) NOT NULL,
  "token_hash" VARCHAR(128) NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "used_at" TIMESTAMPTZ(6),
  "revoked_at" TIMESTAMPTZ(6),
  "delivery_status" "EmailDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "delivery_attempts" INTEGER NOT NULL DEFAULT 0,
  "last_delivery_error" VARCHAR(255),
  "last_attempt_at" TIMESTAMPTZ(6),
  "sent_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "account_activation_invitations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_activation_invitations_gym_id_id_key" UNIQUE ("gym_id", "id"),
  CONSTRAINT "account_activation_invitations_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "account_activation_invitations_attempts_chk" CHECK ("delivery_attempts" >= 0 AND "delivery_attempts" <= 5),
  CONSTRAINT "account_activation_invitations_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "account_activation_invitations_request_fkey" FOREIGN KEY ("gym_id", "registration_request_id") REFERENCES "registration_requests"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "account_activation_invitations_user_fkey" FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "account_activation_invitations_gym_req_created_idx"
  ON "account_activation_invitations"("gym_id", "registration_request_id", "created_at" DESC);

CREATE INDEX "account_activation_invitations_gym_delivery_status_idx"
  ON "account_activation_invitations"("gym_id", "delivery_status");

-- Guarantee at most ONE active (unused & unrevoked) invitation per registration request
CREATE UNIQUE INDEX "account_activation_invitations_single_active_key"
  ON "account_activation_invitations"("gym_id", "registration_request_id")
  WHERE "used_at" IS NULL AND "revoked_at" IS NULL;

-- ENABLE & FORCE Row Level Security + least-privilege gym_app grants (no DELETE)
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'registration_requests',
        'account_activation_invitations'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format(
            'CREATE POLICY %I ON %I USING ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid) WITH CHECK ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid)',
            t || '_rls',
            t
        );
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM "gym_app"', t);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE %I TO "gym_app"', t);
    END LOOP;
END $$;
