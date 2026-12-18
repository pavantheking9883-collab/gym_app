-- Allow gym_migrator (table owner / maintenance role) to manage payment_webhook_events under FORCE RLS
-- while keeping gym_app strictly restricted to SELECT on resolved current-tenant rows.

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_migrator') THEN
    CREATE POLICY "payment_webhook_events_migrator_all_rls" ON "payment_webhook_events"
        FOR ALL
        TO "gym_migrator"
        USING (true)
        WITH CHECK (true);
  END IF;
END
$$;
