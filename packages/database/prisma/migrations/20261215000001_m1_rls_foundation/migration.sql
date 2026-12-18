-- M1-D Infrastructure & PostgreSQL Row-Level Security (RLS) Foundation

CREATE TABLE "gyms" (
    "id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "default_locale" VARCHAR(5) NOT NULL DEFAULT 'en',
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "gyms_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "gyms_slug_key" ON "gyms"("slug");

CREATE TABLE "tenant_isolation_probes" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_isolation_probes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tenant_isolation_probes_gym_id_created_at_idx"
    ON "tenant_isolation_probes"("gym_id", "created_at" DESC);

ALTER TABLE "tenant_isolation_probes"
    ADD CONSTRAINT "tenant_isolation_probes_gym_id_fkey"
    FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" VARCHAR(120) NOT NULL,
    "target_type" VARCHAR(80),
    "target_id" UUID,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_logs_gym_id_created_at_idx"
    ON "audit_logs"("gym_id", "created_at" DESC);

ALTER TABLE "audit_logs"
    ADD CONSTRAINT "audit_logs_gym_id_fkey"
    FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- PostgreSQL Row-Level Security (RLS) — Fail-Closed Tenant Isolation
-- ============================================================================

ALTER TABLE "tenant_isolation_probes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_isolation_probes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation_probes_rls" ON "tenant_isolation_probes"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;

CREATE POLICY "audit_logs_rls" ON "audit_logs"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

-- Least-privilege grants for gym_app (if role exists in this cluster)
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "gyms", "tenant_isolation_probes" TO "gym_app";
    -- Audit logs are strictly append-only for the application role
    GRANT SELECT, INSERT ON TABLE "audit_logs" TO "gym_app";
    REVOKE UPDATE, DELETE ON TABLE "audit_logs" FROM "gym_app";
  END IF;
END
$$;
