# Tenant Isolation Verification

## Access Model & RLS Scope

- **`gyms` (Root Tenant Registry):** Intentionally does **not** enforce `app.current_gym_id` RLS because tenant discovery (resolving `slug` -> `gym_id`, locale, and branding) occurs prior to authenticated tenant context. Provisioning (`INSERT`/`UPDATE`/`DELETE` on `gyms`) is restricted to privileged `SUPER_ADMIN` / `GYM_OWNER` administrative flows in M2+.
- **Tenant-Scoped Tables (`tenant_isolation_probes`, `audit_logs`):** Enforce `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with fail-closed `NULLIF(current_setting('app.current_gym_id', true), '')::uuid` policies.
- **Role Separation:** `gym_app` has `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`, zero privileges on `_prisma_migrations` (revoked in `20261215000002_m1_revoke_migrations_grants`), and `SELECT, INSERT` only on `audit_logs`.
- **`runWithTenantContext()`:** Uses `prisma.$transaction` + `SELECT set_config('app.current_gym_id', $1, true)` (`is_local = true`) with strict UUID validation.

## Live PostgreSQL Execution Status: **PASSED (7/7 Test Blocks — 14 Assertions)**

Executed against live PostgreSQL 16 (`gym-postgres`) after `20261215000002_m1_revoke_migrations_grants`:

- Cross-gym `SELECT`, `INSERT`, `UPDATE`, `DELETE` all blocked (`0` rows / RLS error).
- Missing tenant context fails closed (`0` rows / insert rejected).
- Invalid UUID tenant context rejected before query execution.
- Transaction rollback cleans up state and leaves zero stale context on pooled connections.
- Concurrent transactions, sequential tenant switching, and connection-pool reuse verified isolated.
- `gym_app` verified `rolbypassrls = false`, `rolsuper = false`, and `0` grants on `_prisma_migrations`.
- `audit_logs` `UPDATE` and `DELETE` rejected for `gym_app`.
