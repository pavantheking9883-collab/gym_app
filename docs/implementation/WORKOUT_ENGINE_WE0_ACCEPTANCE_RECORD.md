# Workout Engine WE-0 — Formal Owner Acceptance Record

- **Milestone:** Workout Engine WE-0 (Database, RLS, Immutability and Storage Foundation)
- **Owner Acceptance Date:** `2026-12-19`
- **Status:** **`ACCEPTED`**
- **Independent Audit Verdict:** **`PASS`**
- **Acceptance Basis:** [WORKOUT_ENGINE_WE0_FINAL_INDEPENDENT_AUDIT.md](../reports/WORKOUT_ENGINE_WE0_FINAL_INDEPENDENT_AUDIT.md)
- **Next Milestone Status (`WE-1`):** **`NOT STARTED`** — **`NOT AUTHORIZED`** _(WE-0 acceptance does not authorize WE-1 implementation)_

---

## 1. Summary of Verified Implementation & Test Evidence

- **Forward-Only Migrations Applied (3/3):**
  - `20261219000001_we0_workout_foundation` (8 enums, 9 tenant-scoped workout tables, composite FKs, CHECK constraints, RLS, least-privilege grants, `workout:write_self` RBAC seed)
  - `20261219000002_we0_immutability_triggers` (PostgreSQL triggers for `workout_plans`, `workout_plan_days`, `workout_plan_exercises`, and `member_workout_assignments`)
  - `20261219000003_we0_trigger_concurrency_and_id_hardening` (`FOR SHARE OF wp` parent-row locking and `NEW."id" = OLD."id"` archival identity enforcement)
- **Tenant Isolation & RLS:**
  - All 9 workout tables have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
  - Both `gym_app` and `gym_migrator` retain `NOBYPASSRLS` (`rolsuper = false`, `rolbypassrls = false`).
- **Immutability, Concurrency & Identity Protection:**
  - `PUBLISHED` workout plans, plan days, plan exercises, and `member_workout_assignments` snapshots (`plan_snapshot`, `assigned_plan_version`, and provenance/reference columns) are protected by PostgreSQL triggers.
  - Parent-child publication concurrency serialization (`FOR SHARE OF wp`) and published plan `id` immutability were verified against live PostgreSQL using multi-connection integration tests.
- **Storage Security & Upload Cleanup:**
  - `WorkoutMediaStorageService` derives tenant quarantine keys server-side, enforces `.mp4` / `video/mp4` / `1B–100MB`, and archives `QUARANTINED` `ExerciseMedia` rows via tenant-scoped `updateMany` with safe logging and `InternalServerErrorException` on presign failure.
- **RBAC Matrix Verified:**
  - `SUPER_ADMIN`: None | `GYM_OWNER`: `workout:read`, `workout:assign` | `GYM_ADMIN`: `workout:read` | `TRAINER`: `workout:read`, `workout:assign` | `STAFF`: None | `MEMBER`: `workout:read_self`, `workout:write_self`.
- **Verification Suite (Exit Code `0`):**
  - `prisma validate`, `@gym/database build`, `@gym/database test` (`1/1`), `@gym/database test:integration` (`19/19`), `we0-workout-foundation.integration.spec.ts` (`8/8`), `@gym/api` storage unit tests (`10/10`), `@gym/api typecheck`, `@gym/api lint`, `@gym/api build`, and `pnpm format:check` all passed.

---

## 2. Findings Disposition

| Finding ID           | Disposition | Notes                                                                                        |
| -------------------- | ----------- | -------------------------------------------------------------------------------------------- |
| `WE0-MED-01`         | **CLOSED**  | Database-level immutability triggers deployed and verified live.                             |
| `WE0-LOW-01`         | **CLOSED**  | Presigned upload failure cleanup and safe error/log handling verified.                       |
| `WE0-REAUDIT-LOW-01` | **CLOSED**  | `FOR SHARE OF wp` parent locking verified in live multi-connection concurrency tests.        |
| `WE0-REAUDIT-LOW-02` | **CLOSED**  | `NEW."id" = OLD."id"` enforced in `PUBLISHED -> ARCHIVED` archival branch and verified live. |

---

## 3. Documented INFO Observations (Not Completed Work)

1. **`WE0-INFO-02` — Remote S3/R2 Round-Trip Not Executed Locally:** Live remote S3/R2 presigned upload/download round-trip was not executed in this local environment (covered by mocked `MediaStorageProvider` unit tests only) and remains unverified until staging/remote bucket testing.
2. **`WE0-INFO-01` — Future Member Media Playback Restriction:** `WorkoutMediaStorageService.createExerciseVideoDownloadUrl` currently permits `status === 'QUARANTINED'`. Future `WE-1` / `WE-4` implementation **must** restrict `MEMBER` playback to `status === 'READY'` media.
