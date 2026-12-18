# M1 — Independent Security & Acceptance Re-Audit Report

**Project:** Gym Management & Fitness Platform  
**Milestone:** M1 — Infrastructure & Security Foundation  
**Audit Mode:** READ-ONLY INDEPENDENT RE-AUDIT  
**Final Decision:** **`M1 CONDITIONALLY ACCEPTED — DOCUMENTED NON-BLOCKING RISKS`**

---

## 1. Executive Summary

An independent, read-only re-audit was conducted against the M1 codebase, dependency lockfile, live Docker containers (`postgres:16-alpine`, `redis:7-alpine`, `chrislusf/seaweedfs:latest`), PostgreSQL catalog/grants, and regression test suites.

All critical and functional blockers from the prior rejection have been **resolved**:

- `effect@3.22.6` resolves cleanly under `@prisma/config@6.19.3`; `prisma validate`, `prisma generate`, and `pnpm build --force` (**12/12** workspaces) pass.
- `zod` upgraded to `4.6.7`, eliminating the Zod high advisory.
- `gym_app` privileges on `_prisma_migrations` are revoked (`0` grants); `tenant_isolation_probes` and `audit_logs` enforce `FORCE ROW LEVEL SECURITY` and pass **7/7** live PostgreSQL RLS test blocks (**14 assertions**, `478ms`).
- `gym-s3` (SeaweedFS) runs as UID/GID `1000:1000` with `no-new-privileges:true`, passes health checks, and passed a live put/get/delete smoke test.
- `apps/member-pwa` registers `/sw.js` with static-asset-only caching and `/api/` exclusion.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, and `pnpm test` (**19/19** unit tests) all pass.

Residual non-blocking risks remain documented below — notably the CLI-only `deepmerge-ts@7.1.5` (`GHSA-ggr8-5vv4-36mx`) advisory inside `@prisma/config@6.19.3`, which causes `pnpm audit --audit-level=high` to exit `1` (affecting CI Step 9 on GitHub Actions).

---

## 2. Repository and Environment Baseline

- **Git Status:** `fatal: not a git repository (or any of the parent directories): .git` (Git not yet initialized in workspace).
- **Lockfile:** `pnpm install --frozen-lockfile` succeeded (`Lockfile is up to date`).
- **Migrations Applied (Live PostgreSQL 16):**
  - `20261215000001_m1_rls_foundation` (`applied = t`)
  - `20261215000002_m1_revoke_migrations_grants` (`applied = t`)
- **Docker Services:** `gym-postgres` (`5432`, healthy), `gym-redis` (`6380`, healthy), `gym-s3` (`9000`, healthy).

---

## 3. Original Findings Reconciliation

| Original Finding                                        | Current Status                          | Verification Evidence                                                                                                 |
| :------------------------------------------------------ | :-------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| `@gym/database#build` crashed on `effect@4.2.1`         | **RESOLVED**                            | `pnpm --filter @gym/database why effect` -> `effect@3.22.6`; `prisma generate` & `pnpm build --force` passed (12/12). |
| `zod <4.6.6` high advisory                              | **RESOLVED**                            | `pnpm --filter @gym/validation why zod` -> `zod@4.6.7`.                                                               |
| `deepmerge-ts <8.0.0` high advisory in `@prisma/config` | **STILL OPEN (Bounded / CLI-only)**     | `deepmerge-ts@7.1.5` under `@prisma/config@6.19.3`; `pnpm audit --audit-level=high` exits `1`.                        |
| `gym_app` held grants on `_prisma_migrations`           | **RESOLVED**                            | `information_schema.role_table_grants` returned `0` rows for `gym_app` on `_prisma_migrations`.                       |
| `gyms` table lacked RLS documentation                   | **RESOLVED**                            | Documented in `TENANT_ISOLATION_VERIFICATION.md` as root tenant registry.                                             |
| RLS suite lacked INSERT/rollback/audit tests            | **RESOLVED**                            | `rls-isolation.integration.spec.ts` expanded to 7 test blocks (14 assertions); **7/7 passed** (`478ms`).              |
| `ci.yml` set `REDIS_PASSWORD: ""`                       | **RESOLVED**                            | `ci.yml` configures `--requirepass ci_redis_password` and matching `REDIS_PASSWORD`.                                  |
| `member-pwa` lacked a Service Worker                    | **RESOLVED (M2 logout wiring pending)** | `/sw.js` + `/offline.html` + `ServiceWorkerRegistrar.tsx` built; `clearPwaCachesOnLogout()` awaits M2 auth UI.        |
| `gym-s3` ran as container default (root)                | **RESOLVED**                            | `docker inspect` confirmed `User=1000:1000`, `SecurityOpt=[no-new-privileges:true]`, `Health=healthy`.                |
| 9 Markdown docs failed `format:check`                   | **RESOLVED**                            | `pnpm format:check` exited `0`.                                                                                       |

---

## 4. Prisma and Dependency Audit

- **Resolved Tree (`pnpm why`):** `effect@3.22.6` (only 1 version in tree, under `@prisma/config@6.19.3`), `zod@4.6.7`, `deepmerge-ts@7.1.5`.
- **Remaining High Advisory (`GHSA-ggr8-5vv4-36mx`):**
  - **Path:** `packages/database > prisma > @prisma/config > deepmerge-ts@7.1.5` (transitive).
  - **Scope:** Used only by Prisma CLI (`validate`/`generate`/`migrate`) during build/CI/dev — **not** imported in `apps/api`, `apps/worker`, or `apps/member-pwa` runtime bundles, and **not** reachable via untrusted user input.
  - **Compatibility:** `@prisma/config@6.19.3` pins `deepmerge-ts: 7.1.5`; `>=8.0.0` is a major version. Risk is acceptable for M1 runtime, though CI Step 9 (`pnpm audit --audit-level=high`) will fail until resolved or scoped.

---

## 5. PostgreSQL / RLS and Privilege Audit

Direct catalog inspection on `gym-postgres`:

- `gym_app`: `rolsuper=f, rolbypassrls=f, rolcreatedb=f, rolcreaterole=f`.
- `gym_migrator`: `rolsuper=f, rolbypassrls=f, rolcreatedb=f, rolcreaterole=f`.
- `tenant_isolation_probes` & `audit_logs`: `relrowsecurity=t`, `relforcerowsecurity=t`.
- `gym_app` grants: `audit_logs` (`INSERT, SELECT` only); `_prisma_migrations` (`0` grants); `gyms` (`SELECT, INSERT, UPDATE, DELETE` — _Low_ recommendation: restrict `gyms` writes to `gym_migrator`/admin in M2).
- `rls-isolation.integration.spec.ts`: **7/7 passed (478ms)** verifying cross-gym SELECT/INSERT/UPDATE/DELETE rejection, missing/invalid UUID fail-closed, rollback cleanup, concurrent & pool reuse, tenant switching, `0` `_prisma_migrations` grants, and `audit_logs` UPDATE/DELETE denial.

---

## 6. PWA / Service Worker Audit

- `apps/member-pwa/public/sw.js`, `public/offline.html`, and `.next/server/app/manifest.webmanifest.body` verified present.
- `/api/` and cross-origin requests are excluded from caching; only `/_next/static/` and static shell assets are cached.
- Registration failure is caught silently so app operation never breaks.
- `clearPwaCachesOnLogout()` is implemented in `ServiceWorkerRegistrar.tsx` and ready to be wired to the M2 logout action.

---

## 7. SeaweedFS / S3 Audit

- `docker inspect gym-s3`: `User=1000:1000`, `SecurityOpt=[no-new-privileges:true]`, `Restart=unless-stopped`, `Health=healthy`.
- Live S3 put/get/delete smoke test against `http://127.0.0.1:9000` returned `S3_REAUDIT_SMOKE: reaudit-ok` (exit `0`).

---

## 8. CI Audit (`.github/workflows/ci.yml`)

- Redis service uses `--requirepass ci_redis_password` matching `REDIS_PASSWORD: ci_redis_password`; `S3_ACCESS_KEY` & `S3_SECRET_KEY` are CI-only placeholders; PostgreSQL + Redis service containers run real migrations and RLS tests.
- **Note:** Hosted GitHub Actions execution was **NOT VERIFIED** locally (no `.git` remote / GitHub runner). Step 9 (`pnpm audit --audit-level=high`) currently exits `1` due to `deepmerge-ts@7.1.5`.

---

## 9. Full Independent Regression Results

|  #  | Check / Command                                                 | Exit Code | Result                                           |
| :-: | :-------------------------------------------------------------- | :-------: | :----------------------------------------------- |
|  1  | `pnpm install --frozen-lockfile`                                |    `0`    | **PASS**                                         |
|  2  | `pnpm format:check`                                             |    `0`    | **PASS**                                         |
|  3  | `pnpm --filter @gym/database exec prisma validate`              |    `0`    | **PASS**                                         |
|  4  | `pnpm --filter @gym/database exec prisma generate`              |    `0`    | **PASS**                                         |
|  5  | `pnpm build --force` (all 12 packages & apps)                   |    `0`    | **PASS (12/12)**                                 |
|  6  | `pnpm lint`                                                     |    `0`    | **PASS**                                         |
|  7  | `pnpm typecheck`                                                |    `0`    | **PASS**                                         |
|  8  | `pnpm test` (unit tests)                                        |    `0`    | **PASS (19/19)**                                 |
|  9  | `pnpm --filter @gym/database test:integration` (live PG 16 RLS) |    `0`    | **PASS (7/7 blocks, 14 assertions)**             |
| 10  | Live SeaweedFS S3 put/get/delete smoke                          |    `0`    | **PASS (`reaudit-ok`)**                          |
| 11  | `pnpm audit --audit-level=high`                                 |    `1`    | **FAIL (1 high: `deepmerge-ts@7.1.5` CLI-only)** |
| 12  | Hosted GitHub Actions CI run                                    |     —     | **NOT VERIFIED (no `.git` / remote runner)**     |

---

## 10. Remaining Risks & Recommendations

1. **HIGH (CI-only / Non-blocking at runtime):** `deepmerge-ts@7.1.5` (`GHSA-ggr8-5vv4-36mx`) inside `@prisma/config@6.19.3` causes `pnpm audit --audit-level=high` to fail CI Step 9. Track Prisma upgrade or scope production audit (`--prod`) when `prisma` is not bundled at runtime.
2. **LOW:** Initialize Git repository (`git init`) and verify hosted GitHub Actions run; narrow `gym_app` grants on `gyms` to `SELECT` once M2 provisioning is designed; wire `clearPwaCachesOnLogout()` to M2 logout flow.

---

## 11. Final Acceptance Recommendation

**`M1 CONDITIONALLY ACCEPTED — DOCUMENTED NON-BLOCKING RISKS`**
