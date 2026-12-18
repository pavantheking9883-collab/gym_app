# Database Setup & Migrations

## Role Separation (`01-roles.sh`)

- `gym_migrator`: `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE` — owns schema tables and executes `prisma migrate deploy` via `DIRECT_MIGRATION_URL`.
- `gym_app`: `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS` — used by `apps/api` and `apps/worker` at runtime via `DATABASE_URL`. Cannot bypass RLS.
- `audit_logs`: `gym_app` is granted `SELECT, INSERT` only; `UPDATE` and `DELETE` are explicitly revoked.

## UUIDv7 & Tenant Context

- Primary keys use RFC 9562 time-ordered UUIDv7 via `generateUuidV7()` in `packages/database/src/tenant-context.ts`.
- Tenant-scoped queries run inside `runWithTenantContext(prisma, gymId, fn)` which executes `SELECT set_config('app.current_gym_id', $1, true)` (transaction-scoped `SET LOCAL` equivalent) so pooled connections never leak tenant state.

## Migration Commands

- Validate schema: `pnpm --filter @gym/database prisma:validate`
- Apply migrations: `pnpm --filter @gym/database prisma:migrate:deploy`
