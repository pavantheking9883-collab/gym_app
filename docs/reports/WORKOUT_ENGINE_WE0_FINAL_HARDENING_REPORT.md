# Workout Engine WE-0 — Final Database Hardening Report

**Status:** `WE-0 FINAL DATABASE HARDENING COMPLETED — INDEPENDENT RE-AUDIT AND OWNER ACCEPTANCE PENDING`  
**Date:** `2026-12-19`  
**Scope:** Targeted remediation of `WE0-REAUDIT-LOW-01` and `WE0-REAUDIT-LOW-02` only.  
**WE-1 Confirmation:** **WE-1 (Exercise Library & Media Pipeline) was NOT started.**

---

## 1. Findings Remediated

| Finding ID           | Severity | Summary                                                                                                                                                                                                                                | Remediation                                                                                                                                      |
| -------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `WE0-REAUDIT-LOW-01` | LOW      | Child triggers (`fn_enforce_workout_plan_day_immutability`, `fn_enforce_workout_plan_exercise_immutability`) read `workout_plans.status` without `FOR SHARE`, allowing a `READ COMMITTED` race during concurrent `DRAFT -> PUBLISHED`. | Added `FOR SHARE OF wp` row locking to both parent-status `SELECT` queries and checked reparenting (`UPDATE` of `gym_id` or parent FK) up front. |
| `WE0-REAUDIT-LOW-02` | LOW      | `fn_enforce_workout_plan_immutability()` omitted `AND NEW."id" = OLD."id"` in the `PUBLISHED -> ARCHIVED` archival branch while child FKs declare `ON UPDATE CASCADE`.                                                                 | Added `AND NEW."id" = OLD."id"` to the `PUBLISHED -> ARCHIVED` archival condition.                                                               |

---

## 2. Exact Files Changed

- [migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000003_we0_trigger_concurrency_and_id_hardening/migration.sql) (created — forward-only migration)
- [we0-workout-foundation.integration.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/database/src/we0-workout-foundation.integration.spec.ts) (modified — added live multi-connection concurrency and plan identity immutability tests)
- [WORKOUT_ENGINE_WE0_FINAL_HARDENING_REPORT.md](file:///c:/Users/Administrator/Downloads/GYM/docs/reports/WORKOUT_ENGINE_WE0_FINAL_HARDENING_REPORT.md) (created)

Previously applied migrations (`20261219000001_we0_workout_foundation` and `20261219000002_we0_immutability_triggers`) were **not** modified.

---

## 3. Migration Name & SQL Summary

- **Migration:** `20261219000003_we0_trigger_concurrency_and_id_hardening`
- **Operations:** `CREATE OR REPLACE FUNCTION` for:
  1. `public.fn_enforce_workout_plan_immutability()` — adds `AND NEW."id" = OLD."id"` to the `PUBLISHED -> ARCHIVED` branch while preserving `SET search_path = pg_catalog, public`, `DRAFT` editability, and `ARCHIVED` immutability.
  2. `public.fn_enforce_workout_plan_day_immutability()` — checks reparenting (`workout_plan_id` / `gym_id` change) first, then queries `workout_plans wp` with `FOR SHARE OF wp` before enforcing `v_status IS DISTINCT FROM 'DRAFT'`.
  3. `public.fn_enforce_workout_plan_exercise_immutability()` — checks reparenting (`workout_plan_day_id` / `gym_id` change) first, then joins `workout_plan_days wpd` and `workout_plans wp` with `FOR SHARE OF wp` before enforcing `v_status IS DISTINCT FROM 'DRAFT'`.
- Existing trigger names (`trg_workout_plans_immutable`, `trg_workout_plan_days_immutable`, `trg_workout_plan_exercises_immutable`, `trg_member_workout_assignments_immutable`), table schemas, RLS policies, and role grants were preserved unchanged.

---

## 4. PostgreSQL Locking Strategy & Concurrency Analysis

- **Lock Mode:** `FOR SHARE OF wp` locks only the parent `workout_plans` row (`wp`) in shared mode.
- **Serialization under `READ COMMITTED`:**
  - `UPDATE workout_plans SET status = 'PUBLISHED'` acquires `FOR NO KEY UPDATE` on `wp`, which conflicts with `FOR SHARE`.
  - If publication starts first, concurrent child `INSERT`/`UPDATE`/`DELETE` transactions block on `FOR SHARE OF wp` until publication commits, then re-fetch the newly committed `PUBLISHED` row and fail with `Cannot modify workout_plan_days/exercises for non-DRAFT ...`.
  - If a valid `DRAFT` child mutation starts first, it holds `FOR SHARE OF wp`, causing concurrent publication to wait until the child transaction commits before transitioning `wp.status` to `PUBLISHED`.
- **Deadlock & Lock Ordering:** Because `BEFORE` triggers run before the target child row is locked/modified, child transactions acquire `FOR SHARE OF wp` prior to acquiring child-row locks, while publication transactions only lock `wp` (`FOR NO KEY UPDATE`). Any unexpected multi-statement cycle is resolved cleanly by PostgreSQL's deadlock detector (`40P01`).

---

## 5. Concurrency & Plan Identity Test Evidence

### Live Multi-Connection Concurrency Tests ([we0-workout-foundation.integration.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/database/src/we0-workout-foundation.integration.spec.ts))

Executed against live PostgreSQL (`gym_platform`) using two separate `PrismaClient` connections (`connA` and `connB`), explicit promise latches, `SET LOCAL lock_timeout = '4000ms'`, `SET LOCAL statement_timeout = '5000ms'`, and post-commit database queries:

1. Concurrent `workout_plan_days` `INSERT` vs publication: `connB` blocked and rejected; committed day count remained `1`.
2. Concurrent `workout_plan_exercises` `INSERT` vs publication: `connB` blocked and rejected; committed exercise count remained `0`.
3. Concurrent `workout_plan_days` `UPDATE` vs publication: `connB` blocked and rejected; committed title remained `'Original Day 1'`.
4. Concurrent `workout_plan_days` `DELETE` vs publication: `connB` blocked and rejected; committed day row remained present.
5. Concurrent `workout_plan_days` reparenting vs publication: `connB` rejected (`Cannot reparent workout_plan_day`); committed `workoutPlanId` remained unchanged.
6. Publication committed before subsequent child `UPDATE`: rejected.
7. Valid `DRAFT` child `INSERT` started before concurrent publication: publication serialized behind `FOR SHARE`, and committed state contained both the new day and `status = 'PUBLISHED'`.

### Plan Identity Immutability Tests

1. `DRAFT` plan edit succeeded.
2. `PUBLISHED` plan `id` update (`UPDATE ... SET id = ...`) rejected (`PUBLISHED workout_plan ... cannot be modified in place`).
3. `PUBLISHED -> ARCHIVED` with changed `id` rejected (`PUBLISHED workout_plan ... cannot be modified in place`).
4. `PUBLISHED -> ARCHIVED` with unchanged `id` succeeded (`status = 'ARCHIVED'`, `id` preserved).
5. `ARCHIVED` plan `id` update rejected (`ARCHIVED workout_plan ... is immutable`).

---

## 6. Verification, Regression, Build & Format Results

| Command                                                                                                                         | Result                        | Exit Code | Notes                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------- | --------------------------------------------------------------------------------------- |
| `pnpm --filter @gym/database exec prisma validate`                                                                              | **PASS**                      | `0`       | Schema valid                                                                            |
| `pnpm --filter @gym/database exec prisma migrate deploy`                                                                        | **PASS**                      | `0`       | Applied `20261219000003_we0_trigger_concurrency_and_id_hardening`                       |
| `pnpm --filter @gym/database build`                                                                                             | **PASS**                      | `0`       | `prisma generate && tsc -p tsconfig.json`                                               |
| `pnpm --filter @gym/database test`                                                                                              | **PASS** (`1/1`)              | `0`       | `src/index.spec.ts`                                                                     |
| `pnpm --filter @gym/database test:integration`                                                                                  | **PASS** (`3` files, `19/19`) | `0`       | M1/M2 RLS & auth regression (`rls-isolation`, `m2a-schema-rls`, `m2b1-auth-foundation`) |
| `pnpm --filter @gym/database exec vitest run src/we0-workout-foundation.integration.spec.ts`                                    | **PASS** (`8/8`)              | `0`       | Live PostgreSQL WE-0 RLS, constraints, RBAC, concurrency & identity tests               |
| `pnpm --filter @gym/api exec vitest run src/infra/storage.service.spec.ts src/modules/workouts/workout-storage.service.spec.ts` | **PASS** (`2` files, `10/10`) | `0`       | API storage & cleanup unit tests                                                        |
| `pnpm --filter @gym/api typecheck`                                                                                              | **PASS**                      | `0`       | `tsc -p tsconfig.json --noEmit`                                                         |
| `pnpm --filter @gym/api lint`                                                                                                   | **PASS**                      | `0`       | ESLint                                                                                  |
| `pnpm --filter @gym/api build`                                                                                                  | **PASS**                      | `0`       | `nest build`                                                                            |
| `pnpm format:check`                                                                                                             | **PASS**                      | `0`       | Prettier check                                                                          |

---

## 7. Remaining Limitations

- Remote S3/R2 bucket upload/download round-trip remains unverified in this local environment (covered by mocked `MediaStorageProvider` unit tests).
- `WorkoutMediaStorageService.createExerciseVideoDownloadUrl` still allows `QUARANTINED` media (`WE0-INFO-01`; `WE-1`/`WE-4` must restrict `MEMBER` playback to `READY`).

---

**Final Status:** `WE-0 FINAL DATABASE HARDENING COMPLETED — INDEPENDENT RE-AUDIT AND OWNER ACCEPTANCE PENDING`
