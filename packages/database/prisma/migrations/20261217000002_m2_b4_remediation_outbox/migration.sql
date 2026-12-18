-- M2-B4 Remediation: Durable Security Notification Outbox & Redis Reconciliation Outbox

CREATE TYPE "NotificationDeliveryStatus" AS ENUM (
    'PENDING',
    'QUEUED',
    'SENT',
    'FAILED',
    'UNAVAILABLE'
);

CREATE TABLE "security_notification_outbox" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "channel" VARCHAR(16) NOT NULL,
    "destination" VARCHAR(255) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "next_retry_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "security_notification_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "security_notification_outbox_gym_id_idempotency_key_key"
    ON "security_notification_outbox"("gym_id", "idempotency_key");

CREATE INDEX "security_notification_outbox_gym_id_user_id_created_at_idx"
    ON "security_notification_outbox"("gym_id", "user_id", "created_at" DESC);

CREATE INDEX "security_notification_outbox_status_next_retry_at_idx"
    ON "security_notification_outbox"("status", "next_retry_at");

ALTER TABLE "security_notification_outbox"
    ADD CONSTRAINT "chk_security_notification_outbox_channel"
    CHECK ("channel" IN ('SMS', 'EMAIL')),
    ADD CONSTRAINT "chk_security_notification_outbox_attempts_non_negative"
    CHECK ("attempts" >= 0);

ALTER TABLE "security_notification_outbox"
    ADD CONSTRAINT "security_notification_outbox_gym_id_fkey"
    FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "security_notification_outbox_gym_id_user_id_fkey"
    FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "security_notification_outbox" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "security_notification_outbox" FORCE ROW LEVEL SECURITY;

CREATE POLICY "security_notification_outbox_rls" ON "security_notification_outbox"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

CREATE TABLE "redis_sync_outbox" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "target_epoch" INTEGER NOT NULL,
    "family_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "idempotency_key" VARCHAR(128) NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "reconciled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "redis_sync_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "redis_sync_outbox_gym_id_idempotency_key_key"
    ON "redis_sync_outbox"("gym_id", "idempotency_key");

CREATE INDEX "redis_sync_outbox_gym_id_status_created_at_idx"
    ON "redis_sync_outbox"("gym_id", "status", "created_at");

ALTER TABLE "redis_sync_outbox"
    ADD CONSTRAINT "chk_redis_sync_outbox_attempts_non_negative"
    CHECK ("attempts" >= 0),
    ADD CONSTRAINT "chk_redis_sync_outbox_epoch_positive"
    CHECK ("target_epoch" >= 1);

ALTER TABLE "redis_sync_outbox"
    ADD CONSTRAINT "redis_sync_outbox_gym_id_fkey"
    FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "redis_sync_outbox_gym_id_user_id_fkey"
    FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "redis_sync_outbox" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "redis_sync_outbox" FORCE ROW LEVEL SECURITY;

CREATE POLICY "redis_sync_outbox_rls" ON "redis_sync_outbox"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "security_notification_outbox" TO "gym_app";
    REVOKE DELETE ON TABLE "security_notification_outbox" FROM "gym_app";
    GRANT SELECT, INSERT, UPDATE ON TABLE "redis_sync_outbox" TO "gym_app";
    REVOKE DELETE ON TABLE "redis_sync_outbox" FROM "gym_app";
  END IF;
END
$$;
