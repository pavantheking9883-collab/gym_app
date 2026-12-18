#!/bin/bash
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  -- 1. Privileged migration role (owns tables, runs Prisma migrations, NOT superuser)
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_migrator') THEN
      CREATE ROLE gym_migrator WITH LOGIN PASSWORD '${GYM_MIGRATOR_PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;
  END
  \$\$;

  -- 2. Least-privilege application role (strictly NOBYPASSRLS)
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'gym_app') THEN
      CREATE ROLE gym_app WITH LOGIN PASSWORD '${GYM_APP_PASSWORD}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
  END
  \$\$;

  GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO gym_migrator, gym_app;
  GRANT USAGE, CREATE ON SCHEMA public TO gym_migrator;
  GRANT USAGE ON SCHEMA public TO gym_app;

  ALTER DEFAULT PRIVILEGES FOR ROLE gym_migrator IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gym_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE gym_migrator IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO gym_app;
EOSQL
