# Rollback & Recovery Procedures

## 1. Application Rollback

- Each CI build produces immutable artifacts; rolling back involves redeploying the previous container tag without running destructive down-migrations.

## 2. Database Migration Rollback

- Before running `prisma migrate deploy` in staging/production, take a managed PostgreSQL snapshot / verify PITR window.
- Prisma uses forward-only migrations; if a migration introduces a breaking change, restore from pre-migration snapshot or apply a compensating forward migration.
- Local dev reset: `docker compose down -v && docker compose up -d && pnpm --filter @gym/database prisma:migrate:deploy`.

## 3. Backup Verification

- Production PostgreSQL requires daily automated snapshots + WAL archiving (PITR) with quarterly `pg_restore` verification drills.
