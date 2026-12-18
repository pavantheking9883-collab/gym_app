-- M1 Remediation C: Revoke unintended gym_app privileges on _prisma_migrations

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app')
     AND EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '_prisma_migrations') THEN
    REVOKE ALL PRIVILEGES ON TABLE "_prisma_migrations" FROM "gym_app";
  END IF;
END
$$;
