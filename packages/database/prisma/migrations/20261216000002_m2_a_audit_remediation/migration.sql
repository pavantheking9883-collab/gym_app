-- M2-A Audit Remediation (Forward-Only Migration)
-- 1. Composite (gym_id, id) unique keys and tenant-scoped composite foreign keys
-- 2. payment_webhook_events RLS + FORCE RLS + trusted payment_orders mapping + gym_app write revocation
-- 3. gyms registry SELECT-only restriction for gym_app

-- ============================================================================
-- 1. Parent Composite Unique Indexes (gym_id, id) & 1-to-1 (gym_id, user_id)
-- ============================================================================

CREATE UNIQUE INDEX "branches_gym_id_id_key" ON "branches"("gym_id", "id");
CREATE UNIQUE INDEX "users_gym_id_id_key" ON "users"("gym_id", "id");
CREATE UNIQUE INDEX "user_mfa_secrets_gym_id_user_id_key" ON "user_mfa_secrets"("gym_id", "user_id");
CREATE UNIQUE INDEX "member_profiles_gym_id_id_key" ON "member_profiles"("gym_id", "id");
CREATE UNIQUE INDEX "member_profiles_gym_id_user_id_key" ON "member_profiles"("gym_id", "user_id");
CREATE UNIQUE INDEX "trainer_profiles_gym_id_id_key" ON "trainer_profiles"("gym_id", "id");
CREATE UNIQUE INDEX "trainer_profiles_gym_id_user_id_key" ON "trainer_profiles"("gym_id", "user_id");
CREATE UNIQUE INDEX "membership_plans_gym_id_id_key" ON "membership_plans"("gym_id", "id");
CREATE UNIQUE INDEX "membership_subscriptions_gym_id_id_key" ON "membership_subscriptions"("gym_id", "id");
CREATE UNIQUE INDEX "gym_upi_configs_gym_id_id_key" ON "gym_upi_configs"("gym_id", "id");
CREATE UNIQUE INDEX "payment_orders_gym_id_id_key" ON "payment_orders"("gym_id", "id");
CREATE UNIQUE INDEX "payment_transactions_gym_id_id_key" ON "payment_transactions"("gym_id", "id");

-- ============================================================================
-- 2. Replace Single-Column Tenant FKs with Composite (gym_id, id) FKs
-- ============================================================================

-- user_roles -> users
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_user_id_fkey";
ALTER TABLE "user_roles"
    ADD CONSTRAINT "user_roles_gym_id_user_id_fkey"
    FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- refresh_tokens -> users
ALTER TABLE "refresh_tokens" DROP CONSTRAINT "refresh_tokens_user_id_fkey";
ALTER TABLE "refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_gym_id_user_id_fkey"
    FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- user_mfa_secrets -> users
ALTER TABLE "user_mfa_secrets" DROP CONSTRAINT "user_mfa_secrets_user_id_fkey";
ALTER TABLE "user_mfa_secrets"
    ADD CONSTRAINT "user_mfa_secrets_gym_id_user_id_fkey"
    FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- member_profiles -> branches, users
ALTER TABLE "member_profiles" DROP CONSTRAINT "member_profiles_branch_id_fkey";
ALTER TABLE "member_profiles"
    ADD CONSTRAINT "member_profiles_gym_id_branch_id_fkey"
    FOREIGN KEY ("gym_id", "branch_id") REFERENCES "branches"("gym_id", "id") ON DELETE SET NULL ("branch_id") ON UPDATE NO ACTION;

ALTER TABLE "member_profiles" DROP CONSTRAINT "member_profiles_user_id_fkey";
ALTER TABLE "member_profiles"
    ADD CONSTRAINT "member_profiles_gym_id_user_id_fkey"
    FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- member_consents -> member_profiles
ALTER TABLE "member_consents" DROP CONSTRAINT "member_consents_member_id_fkey";
ALTER TABLE "member_consents"
    ADD CONSTRAINT "member_consents_gym_id_member_id_fkey"
    FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- trainer_profiles -> branches, users
ALTER TABLE "trainer_profiles" DROP CONSTRAINT "trainer_profiles_branch_id_fkey";
ALTER TABLE "trainer_profiles"
    ADD CONSTRAINT "trainer_profiles_gym_id_branch_id_fkey"
    FOREIGN KEY ("gym_id", "branch_id") REFERENCES "branches"("gym_id", "id") ON DELETE SET NULL ("branch_id") ON UPDATE NO ACTION;

ALTER TABLE "trainer_profiles" DROP CONSTRAINT "trainer_profiles_user_id_fkey";
ALTER TABLE "trainer_profiles"
    ADD CONSTRAINT "trainer_profiles_gym_id_user_id_fkey"
    FOREIGN KEY ("gym_id", "user_id") REFERENCES "users"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- trainer_assignments -> trainer_profiles, member_profiles
ALTER TABLE "trainer_assignments" DROP CONSTRAINT "trainer_assignments_trainer_id_fkey";
ALTER TABLE "trainer_assignments"
    ADD CONSTRAINT "trainer_assignments_gym_id_trainer_id_fkey"
    FOREIGN KEY ("gym_id", "trainer_id") REFERENCES "trainer_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "trainer_assignments" DROP CONSTRAINT "trainer_assignments_member_id_fkey";
ALTER TABLE "trainer_assignments"
    ADD CONSTRAINT "trainer_assignments_gym_id_member_id_fkey"
    FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- membership_plans -> branches
ALTER TABLE "membership_plans" DROP CONSTRAINT "membership_plans_branch_id_fkey";
ALTER TABLE "membership_plans"
    ADD CONSTRAINT "membership_plans_gym_id_branch_id_fkey"
    FOREIGN KEY ("gym_id", "branch_id") REFERENCES "branches"("gym_id", "id") ON DELETE SET NULL ("branch_id") ON UPDATE NO ACTION;

-- membership_subscriptions -> member_profiles, membership_plans, self
ALTER TABLE "membership_subscriptions" DROP CONSTRAINT "membership_subscriptions_member_id_fkey";
ALTER TABLE "membership_subscriptions"
    ADD CONSTRAINT "membership_subscriptions_gym_id_member_id_fkey"
    FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "membership_subscriptions" DROP CONSTRAINT "membership_subscriptions_plan_id_fkey";
ALTER TABLE "membership_subscriptions"
    ADD CONSTRAINT "membership_subscriptions_gym_id_plan_id_fkey"
    FOREIGN KEY ("gym_id", "plan_id") REFERENCES "membership_plans"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "membership_subscriptions" DROP CONSTRAINT "membership_subscriptions_renewed_from_subscription_id_fkey";
ALTER TABLE "membership_subscriptions"
    ADD CONSTRAINT "membership_subscriptions_gym_id_renewed_from_subscription_id_fkey"
    FOREIGN KEY ("gym_id", "renewed_from_subscription_id") REFERENCES "membership_subscriptions"("gym_id", "id") ON DELETE SET NULL ("renewed_from_subscription_id") ON UPDATE NO ACTION;

-- membership_history -> membership_subscriptions
ALTER TABLE "membership_history" DROP CONSTRAINT "membership_history_subscription_id_fkey";
ALTER TABLE "membership_history"
    ADD CONSTRAINT "membership_history_gym_id_subscription_id_fkey"
    FOREIGN KEY ("gym_id", "subscription_id") REFERENCES "membership_subscriptions"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- gym_upi_configs -> branches
ALTER TABLE "gym_upi_configs" DROP CONSTRAINT "gym_upi_configs_branch_id_fkey";
ALTER TABLE "gym_upi_configs"
    ADD CONSTRAINT "gym_upi_configs_gym_id_branch_id_fkey"
    FOREIGN KEY ("gym_id", "branch_id") REFERENCES "branches"("gym_id", "id") ON DELETE SET NULL ("branch_id") ON UPDATE NO ACTION;

-- payment_orders -> member_profiles, membership_plans, membership_subscriptions
ALTER TABLE "payment_orders" DROP CONSTRAINT "payment_orders_member_id_fkey";
ALTER TABLE "payment_orders"
    ADD CONSTRAINT "payment_orders_gym_id_member_id_fkey"
    FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_orders" DROP CONSTRAINT "payment_orders_plan_id_fkey";
ALTER TABLE "payment_orders"
    ADD CONSTRAINT "payment_orders_gym_id_plan_id_fkey"
    FOREIGN KEY ("gym_id", "plan_id") REFERENCES "membership_plans"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_orders" DROP CONSTRAINT "payment_orders_subscription_id_fkey";
ALTER TABLE "payment_orders"
    ADD CONSTRAINT "payment_orders_gym_id_subscription_id_fkey"
    FOREIGN KEY ("gym_id", "subscription_id") REFERENCES "membership_subscriptions"("gym_id", "id") ON DELETE SET NULL ("subscription_id") ON UPDATE NO ACTION;

-- manual_upi_submissions -> member_profiles, payment_orders, gym_upi_configs
ALTER TABLE "manual_upi_submissions" DROP CONSTRAINT "manual_upi_submissions_member_id_fkey";
ALTER TABLE "manual_upi_submissions"
    ADD CONSTRAINT "manual_upi_submissions_gym_id_member_id_fkey"
    FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "manual_upi_submissions" DROP CONSTRAINT "manual_upi_submissions_order_id_fkey";
ALTER TABLE "manual_upi_submissions"
    ADD CONSTRAINT "manual_upi_submissions_gym_id_order_id_fkey"
    FOREIGN KEY ("gym_id", "order_id") REFERENCES "payment_orders"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "manual_upi_submissions" DROP CONSTRAINT "manual_upi_submissions_upi_config_id_fkey";
ALTER TABLE "manual_upi_submissions"
    ADD CONSTRAINT "manual_upi_submissions_gym_id_upi_config_id_fkey"
    FOREIGN KEY ("gym_id", "upi_config_id") REFERENCES "gym_upi_configs"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- payment_transactions -> payment_orders
ALTER TABLE "payment_transactions" DROP CONSTRAINT "payment_transactions_order_id_fkey";
ALTER TABLE "payment_transactions"
    ADD CONSTRAINT "payment_transactions_gym_id_order_id_fkey"
    FOREIGN KEY ("gym_id", "order_id") REFERENCES "payment_orders"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- refund_records -> payment_transactions
ALTER TABLE "refund_records" DROP CONSTRAINT "refund_records_transaction_id_fkey";
ALTER TABLE "refund_records"
    ADD CONSTRAINT "refund_records_gym_id_transaction_id_fkey"
    FOREIGN KEY ("gym_id", "transaction_id") REFERENCES "payment_transactions"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- receipts -> member_profiles, payment_orders
ALTER TABLE "receipts" DROP CONSTRAINT "receipts_member_id_fkey";
ALTER TABLE "receipts"
    ADD CONSTRAINT "receipts_gym_id_member_id_fkey"
    FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "receipts" DROP CONSTRAINT "receipts_order_id_fkey";
ALTER TABLE "receipts"
    ADD CONSTRAINT "receipts_gym_id_order_id_fkey"
    FOREIGN KEY ("gym_id", "order_id") REFERENCES "payment_orders"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ============================================================================
-- 3. payment_webhook_events Isolation, Trusted Order Mapping & RLS
-- ============================================================================

ALTER TABLE "payment_webhook_events" ADD COLUMN "order_id" UUID;

CREATE INDEX "payment_webhook_events_gym_id_order_id_idx"
    ON "payment_webhook_events"("gym_id", "order_id");

ALTER TABLE "payment_webhook_events"
    ADD CONSTRAINT "chk_payment_webhook_events_order_requires_gym"
    CHECK ("order_id" IS NULL OR "gym_id" IS NOT NULL);

ALTER TABLE "payment_webhook_events"
    ADD CONSTRAINT "payment_webhook_events_gym_id_fkey"
    FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_webhook_events"
    ADD CONSTRAINT "payment_webhook_events_gym_id_order_id_fkey"
    FOREIGN KEY ("gym_id", "order_id") REFERENCES "payment_orders"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_webhook_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payment_webhook_events" FORCE ROW LEVEL SECURITY;

-- ============================================================================
-- 4. Least-Privilege Grants & RLS Policies for gym_app / gym_webhook_ingest
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app') THEN
    -- gyms: pre-auth tenant lookup only (SELECT-only)
    REVOKE INSERT, UPDATE, DELETE ON TABLE "gyms" FROM "gym_app";
    GRANT SELECT ON TABLE "gyms" TO "gym_app";

    -- payment_webhook_events: revoke all mutations and unrestricted reads;
    -- allow SELECT strictly for resolved, current-tenant rows via FORCE RLS.
    REVOKE ALL ON TABLE "payment_webhook_events" FROM "gym_app";
    GRANT SELECT ON TABLE "payment_webhook_events" TO "gym_app";

    CREATE POLICY "payment_webhook_events_tenant_select_rls" ON "payment_webhook_events"
        FOR SELECT
        TO "gym_app"
        USING (
            "gym_id" IS NOT NULL
            AND "gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid
        );
  END IF;

  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_webhook_ingest') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "payment_webhook_events" TO "gym_webhook_ingest";
    REVOKE DELETE ON TABLE "payment_webhook_events" FROM "gym_webhook_ingest";

    CREATE POLICY "payment_webhook_events_ingest_select_rls" ON "payment_webhook_events"
        FOR SELECT
        TO "gym_webhook_ingest"
        USING ("processed_at" IS NULL);

    CREATE POLICY "payment_webhook_events_ingest_insert_rls" ON "payment_webhook_events"
        FOR INSERT
        TO "gym_webhook_ingest"
        WITH CHECK ("processed_at" IS NULL);

    CREATE POLICY "payment_webhook_events_ingest_update_rls" ON "payment_webhook_events"
        FOR UPDATE
        TO "gym_webhook_ingest"
        USING ("processed_at" IS NULL)
        WITH CHECK ("gym_id" IS NOT NULL);
  END IF;
END
$$;
