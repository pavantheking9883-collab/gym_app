# M1 — Independent Security & Implementation Audit Report

**Project:** Gym Management & Fitness Platform  
**Milestone:** M1 — Infrastructure & Security Foundation  
**Audit Mode:** READ-ONLY AUDIT (No code, schema, dependency, Docker, or CI changes made)  
**Final Decision:** **`M1 REJECTED — CRITICAL SECURITY OR FUNCTIONAL ISSUES`** _(Historical snapshot — see [M1_REMEDIATION_REPORT.md](./M1_REMEDIATION_REPORT.md) for subsequent fixes and regression verification)_

---

## 1. Executive Summary

An independent, read-only audit of the M1 implementation was performed using direct PostgreSQL catalog inspection, Docker container inspection, source code review, and non-destructive command execution.

While the monorepo architecture, PostgreSQL Row-Level Security (RLS) design, NestJS security middleware, S3 storage validation, and three Next.js UI shells are well-structured, **the audit uncovered a critical build regression** introduced by a `pnpm.overrides` entry (`"effect": ">=3.22.1"`), which resolved `effect@4.2.1` and broke `prisma generate` inside `@gym/database#build` (`TypeError: members.map is not a function`). Because `lint`, `typecheck`, and `test` depend on `^build` in `turbo.json`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, and `pnpm test` all exited non-zero during this audit. Additionally, `pnpm format:check` failed on 9 newly written Markdown files, `gym_app` holds unintended privileges on `_prisma_migrations`, and `member-pwa` lacks a registered Service Worker.

---

## 2. Scope and Restrictions

- Strictly read-only: zero modifications to application code, Prisma schema/migrations, `package.json`, `.env`, `docker-compose.yml`, or `.github/workflows/ci.yml`.
- Only this report (`docs/testing/M1_INDEPENDENT_AUDIT_REPORT.md`) was created.

---

## 3. Repository Verification

- **Workspaces:** 5 applications (`admin`, `api`, `member-pwa`, `trainer-portal`, `worker`) and 7 packages (`api-client`, `config`, `database`, `localization`, `types`, `ui`, `validation`).
- **Boundaries & Scope:** No circular dependencies observed; no M2–M15 business logic (auth flows, payments, QR attendance, workouts, nutrition, trackers) present.
- **Secrets:** `.env` is gitignored; `.env.example` contains placeholders only; no committed secrets found.

---

## 4. Application Build Results

- **During this audit:** `@gym/database#build` **FAILED** (`effect@4.2.1` incompatible with `@prisma/config@6.19.3`), causing Turborepo to abort downstream `build`/`lint`/`typecheck`/`test` tasks for `@gym/api`, `@gym/worker`, `@gym/member-pwa`, `@gym/trainer-portal`, and `@gym/admin`.
- `@gym/config`, `@gym/types`, `@gym/validation`, `@gym/api-client`, `@gym/localization`, `@gym/ui` built and passed unit tests before `@gym/database#build` failed.

---

## 5. Package Verification

- `packages/types`, `packages/validation`, `packages/localization`, `packages/api-client`, `packages/ui`, `packages/config`: clean boundaries, strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`).
- `packages/database`: **FAIL** on `build` (`prisma generate` crashed on `effect@4.2.1`).

---

## 6. PostgreSQL and RLS Security Findings

Direct inspection of live `gym-postgres` (`postgres:16-alpine`):

- **Roles (`pg_roles`):**
  - `gym_migrator`: `rolsuper=f, rolbypassrls=f, rolcreatedb=f, rolcreaterole=f` — **PASS**.
  - `gym_app`: `rolsuper=f, rolbypassrls=f, rolcreatedb=f, rolcreaterole=f` — **PASS**.
- **RLS & Force RLS (`pg_class` / `pg_policies`):**
  - `tenant_isolation_probes`: `relrowsecurity=t`, `relforcerowsecurity=t`, policy `ALL` (`app.current_gym_id`) — **PASS**.
  - `audit_logs`: `relrowsecurity=t`, `relforcerowsecurity=t`, policy `ALL` (`app.current_gym_id`) — **PASS**.
- **Table Grants (`information_schema.role_table_grants` for `gym_app`):**
  - `audit_logs`: `INSERT, SELECT` only (`UPDATE`/`DELETE` revoked) — **PASS**.
  - **FINDING (Low/Medium):** `gym_app` has `SELECT, INSERT, UPDATE, DELETE` on `_prisma_migrations` due to `ALTER DEFAULT PRIVILEGES FOR ROLE gym_migrator` in `01-roles.sh`.

---

## 7. Tenant Context Findings (`runWithTenantContext`)

- Uses `prisma.$transaction` + `SELECT set_config('app.current_gym_id', ${gymId}, true)` (`is_local = true`, transaction-scoped) and validates UUID format before executing.
- **GAP:** `rls-isolation.integration.spec.ts` does not explicitly test:
  1. Cross-gym `INSERT` (Gym A context attempting to insert `gymId: gymB`).
  2. Invalid UUID rejection in `runWithTenantContext`.
  3. Transaction rollback leaving no stale tenant context on pooled connection.
  4. `audit_logs` `UPDATE`/`DELETE` rejection by `gym_app`.

---

## 8. Worker Isolation Findings (`apps/worker`)

- `tenantJobPayloadSchema` enforces `gymId` (UUID) and `idempotencyKey`. Failed jobs retained (`removeOnFail: false`). Logs use Pino with `redact`.
- **GAP:** `apps/worker/src/main.ts` parses `tenantJobPayloadSchema` but does not yet wrap DB work in `runWithTenantContext()`, and there is no automated Vitest integration test for BullMQ against live Redis.

---

## 9. WebSocket Security Findings (`apps/api/src/infra/realtime.gateway.ts`)

- Rejects missing/non-allowlisted `Origin` headers; `handlePing` replies only to sender (no unrestricted broadcast).
- **Expected M1 Foundation Limitation:** Connection JWT authentication and per-socket rate limiting are not yet enforced (explicitly deferred to M2).

---

## 10. Storage Security Findings (`apps/api/src/infra/storage.service.ts`)

- Private ACL (`ACL: 'private'`), presigned GET TTL clamped (`30–600s`), `quarantine/{gymId}/` prefix enforced, 100MB max size, MIME + extension allowlist, bucket read strictly from `ConfigService`.
- Malware scanning is documented as an M6/M13 requirement prior to promoting files out of `quarantine/`.

---

## 11. API Security Findings (`apps/api`)

- Helmet, `CORS_ALLOWED_ORIGINS` allowlist, `ThrottlerGuard`, `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, `1mb` JSON/URL-encoded body limit, `AllExceptionsFilter` (no stack traces in response), Pino secret redaction, `X-Request-Id` correlation, Zod env validation, `/api/v1/health/live` (independent) and `/api/v1/health/ready` (Redis check, no secrets), Swagger disabled when `NODE_ENV === 'production'`.

---

## 12. Infrastructure Findings (`docker-compose.yml`)

- `gym-postgres`, `gym-redis` (port `6380` in `.env`), `gym-s3` (`chrislusf/seaweedfs:latest`) all `healthy`, `restart: unless-stopped`, persistent named volumes, bound to `127.0.0.1` only.
- **FINDING (Low):** `gym-s3` (SeaweedFS) runs as container default user (root) rather than an explicit non-root `user:`.

---

## 13. Frontend Findings (`member-pwa`, `trainer-portal`, `admin`)

- Three separate Next.js App Router apps with `en`/`te` localization, Light/Dark CSS variable tokens, `LoadingState`/`EmptyState`/`ErrorState`, and no M2–M15 business logic.
- **GAP:** `apps/member-pwa` has `manifest.ts` and `viewportFit: 'cover'`, **but no Service Worker (`sw.js` / Serwist / Workbox) is registered yet**.

---

## 14. CI/CD Findings (`.github/workflows/ci.yml`)

- All 9 stages are configured and `postgres:16-alpine` + `redis:7-alpine` service containers are used for real integration tests.
- **GAPS:**
  1. `REDIS_PASSWORD: ""` in `ci.yml` would fail `apiEnvSchema`/`workerEnvSchema` (`min(1)`) if `api`/`worker` were started in CI.
  2. `pnpm audit --audit-level=high` currently exits `1` (2 high advisories: `zod <4.6.6`, `deepmerge-ts <8.0.0`), which will fail the CI pipeline.

---

## 15. Observed Test Evidence

| Test / Check           | Exact Command                                  | Environment                 | Expected                   | Actual                                                                                                                                               | Result                  |
| :--------------------- | :--------------------------------------------- | :-------------------------- | :------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------- |
| Formatting             | `pnpm format:check`                            | Local Windows               | Exit 0                     | 9 M1 docs unformatted                                                                                                                                | **FAIL**                |
| Prisma + DB Build      | `pnpm lint` (triggers `@gym/database#build`)   | Local Windows               | Exit 0                     | `TypeError: members.map is not a function` in `effect@4.2.1`                                                                                         | **FAIL**                |
| Typecheck              | `pnpm typecheck`                               | Local Windows               | Exit 0                     | Blocked by `@gym/database#build`                                                                                                                     | **FAIL**                |
| Unit Tests             | `pnpm test`                                    | Local Windows               | All pass                   | `@gym/validation` (3), `@gym/localization` (2), `@gym/api-client` (2), `@gym/database` (1) passed; `api` & `worker` blocked by `@gym/database#build` | **FAIL**                |
| RLS Integration        | `pnpm --filter @gym/database test:integration` | Live `gym-postgres` (PG 16) | 4/4 pass                   | 4/4 passed (`527ms`)                                                                                                                                 | **PASS**                |
| Live PG Role/RLS Audit | `docker exec gym-postgres psql ...`            | Live `gym-postgres` (PG 16) | `NOBYPASSRLS`, `FORCE RLS` | Verified `rolbypassrls=f`, `relforcerowsecurity=t`; `_prisma_migrations` grant found                                                                 | **PASS (with finding)** |
| Dependency Audit       | `pnpm audit --audit-level=high`                | Local Windows               | 0 high/critical            | 0 critical, 2 high (`zod`, `deepmerge-ts`)                                                                                                           | **FAIL**                |

---

## 16. Risks and Unresolved Issues

1. **Critical:** `pnpm.overrides.effect: ">=3.22.1"` pulled `effect@4.2.1`, breaking `@prisma/config@6.19.3` (`@gym/database#build`).
2. **High:** `pnpm audit --audit-level=high` fails due to `zod <4.6.6` and `deepmerge-ts <8.0.0`.
3. **Medium:** `format:check` fails on 9 Markdown files; `member-pwa` has no Service Worker registered yet; `rls-isolation.integration.spec.ts` lacks explicit cross-gym `INSERT` & rollback tests; `ci.yml` sets `REDIS_PASSWORD: ""`.
4. **Low:** `gym_app` has privileges on `_prisma_migrations`; `gym-s3` container runs as root.

---

## 17. Recommended Remediation

1. Change `pnpm.overrides.effect` from `">=3.22.1"` to `"^3.22.1"` (stays on `3.x` semver compatible with Prisma 6) and run `pnpm install` + `pnpm build` + `pnpm lint` + `pnpm typecheck` + `pnpm test`.
2. Run `pnpm format` so `pnpm format:check` passes cleanly.
3. Upgrade `zod` (or evaluate `zod@4.x` compatibility) and track `@prisma/config` `deepmerge-ts` fix for `pnpm audit`.
4. Revoke `gym_app` privileges on `_prisma_migrations` in migration SQL.
5. Add explicit cross-gym `INSERT`, invalid UUID, rollback, and `audit_logs` immutability assertions to `rls-isolation.integration.spec.ts`.
6. Register a baseline Service Worker in `apps/member-pwa` and set a non-empty `REDIS_PASSWORD` in `.github/workflows/ci.yml`.

---

## 18. Final Acceptance Decision

**`M1 REJECTED — CRITICAL SECURITY OR FUNCTIONAL ISSUES`**
