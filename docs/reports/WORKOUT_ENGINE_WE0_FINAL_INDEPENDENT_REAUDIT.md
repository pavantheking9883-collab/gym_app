# Workout Engine WE-0 — Final Independent Security Re-Audit Report

**Audit Date:** `2026-12-19`  
**Audit Mode:** STRICTLY READ-ONLY  
**Executive Verdict:** **`CONDITIONAL PASS`** _(zero `CRITICAL`, `HIGH`, or `MEDIUM` findings; `WE0-LOW-01` **CLOSED**; `WE0-MED-01` sequential immutability **CLOSED**; 2 new non-blocking `LOW` trigger-hardening findings and 2 `INFO` limitations documented)_  
**Final Status:** `WE-0 FINAL INDEPENDENT RE-AUDIT COMPLETED — OWNER ACCEPTANCE PENDING`

---

## 1. Executive Verdict

- **Verdict:** `CONDITIONAL PASS`
- **Previous Findings Disposition:**
  - `WE0-LOW-01` (Orphaned `ExerciseMedia` on presign failure): **CLOSED** (verified in code and unit tests).
  - `WE0-MED-01` (Database-level immutability for `PUBLISHED` plans/days/exercises and assignment snapshots): **CLOSED for sequential operations** (4 PostgreSQL triggers deployed and verified live); **2 new `LOW` hardening gaps** identified under adversarial concurrency and PK-update analysis (`WE0-REAUDIT-LOW-01` and `WE0-REAUDIT-LOW-02`), neither of which is `CRITICAL`/`HIGH` or blocks `WE-0` schema foundation acceptance, though both should be closed before `WE-2` plan publishing goes live.

---

## 2. Scope and Inspected Files

- [schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma#L919-L1035) (`ExerciseMedia`, `WorkoutPlan`, `WorkoutPlanDay`, `WorkoutPlanExercise`, `MemberWorkoutAssignment`, `WorkoutSession`)
- [20261219000001_we0_workout_foundation/migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000001_we0_workout_foundation/migration.sql) (8 enums, 9 tables, RLS, grants, `workout:write_self` seed)
- [20261219000002_we0_immutability_triggers/migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000002_we0_immutability_triggers/migration.sql) (4 trigger functions and 4 triggers)
- [we0-workout-foundation.integration.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/database/src/we0-workout-foundation.integration.spec.ts) (6 live PostgreSQL integration tests)
- [packages/types/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/types/src/index.ts#L60-L156) (`ROLE_PERMISSION_MATRIX`)
- [storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/infra/storage.service.ts) (`S3StorageService`, `MEDIA_STORAGE_PROVIDER_TOKEN`)
- [domain-boundaries.module.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/domain-boundaries.module.ts#L149-L183) (`WorkoutModule`)
- [workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts) (`WorkoutMediaStorageService`)
- [workout-storage.service.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.spec.ts) (7 unit tests)
- [WORKOUT_ENGINE_WE0_INDEPENDENT_SECURITY_AUDIT.md](file:///c:/Users/Administrator/Downloads/GYM/docs/reports/WORKOUT_ENGINE_WE0_INDEPENDENT_SECURITY_AUDIT.md)
- [WORKOUT_ENGINE_WE0_TARGETED_REMEDIATION_REPORT.md](file:///c:/Users/Administrator/Downloads/GYM/docs/reports/WORKOUT_ENGINE_WE0_TARGETED_REMEDIATION_REPORT.md)

---

## 3. Verification of `WE0-MED-01` Closure

### A. Workout Plan Protection (`fn_enforce_workout_plan_immutability`)

- **Verified Facts:**
  - `DRAFT` plans remain editable (`IF OLD."status" = 'DRAFT' THEN RETURN NEW;`).
  - `PUBLISHED` plans reject `DELETE` and reject `UPDATE` unless `NEW."status" = 'ARCHIVED'` with `gym_id`, `name`, `description`, `mode`, `goal`, `difficulty`, `duration`, `version`, `created_by`, and `created_at` unchanged.
  - `ARCHIVED` plans reject all `UPDATE` and `DELETE` operations.
  - **Gap (`WE0-REAUDIT-LOW-02`):** `NEW."id" = OLD."id"` is omitted in the `PUBLISHED -> ARCHIVED` archival branch (`migration.sql#L32-L44`), while child FKs use `ON UPDATE CASCADE`.

### B. Plan Day and Exercise Protection

- **Verified Facts:**
  - `fn_enforce_workout_plan_day_immutability()` (`BEFORE INSERT OR UPDATE OR DELETE`) checks parent `workout_plans` by `(gym_id, id)` and raises an exception if `v_status IS DISTINCT FROM 'DRAFT'`, failing closed on missing parents too. It also blocks reparenting (`workout_plan_id` or `gym_id` change).
  - `fn_enforce_workout_plan_exercise_immutability()` (`BEFORE INSERT OR UPDATE OR DELETE`) joins `workout_plan_days` and `workout_plans` by `(gym_id, id)` and raises an exception if `v_status IS DISTINCT FROM 'DRAFT'`, blocking reparenting (`workout_plan_day_id` or `gym_id` change).
  - Trigger behavior was verified under `gym_app` and `gym_migrator` in live PostgreSQL.

### C. Assignment Snapshot Protection (`fn_enforce_assignment_snapshot_immutability`)

- **Verified Facts:**
  - Inspected all 12 columns of `MemberWorkoutAssignment` (`schema.prisma#L1004-L1028`).
  - Trigger blocks updates to all 9 immutable identity/snapshot/provenance columns: `id`, `gym_id`, `member_id`, `trainer_id`, `workout_plan_id`, `assigned_plan_version`, `plan_snapshot`, `start_date`, and `created_at`.
  - Operational lifecycle columns (`status`, `end_date`, `updated_at`) remain mutable and were verified in live PostgreSQL (`ACTIVE -> COMPLETED`, `endDate` update).
  - `gym_app` has no `DELETE` grant on `member_workout_assignments`.

---

## 4. Verification of `WE0-LOW-01` Closure

- **Verified Facts in [workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts#L82-L115):**
  1. `ExerciseMedia` is created in `QUARANTINED` status inside `runWithTenantContext`.
  2. `this.storage.createPresignedUploadUrl` is wrapped in `try/catch`.
  3. On failure, `Logger.error` logs only `exerciseId`, `mediaId`, `gymId`, and `error.name` (no secrets, URLs, bucket config, or raw provider error messages).
  4. Tenant-scoped cleanup runs inside `runWithTenantContext(this.prisma, params.gymId, ...)` using `updateMany` with `{ gymId: params.gymId, id: mediaId, status: 'QUARANTINED' }` -> `{ status: 'ARCHIVED' }`. This cannot affect other tenants, cannot delete existing media, and respects `gym_app`'s lack of `DELETE` privilege.
  5. Cleanup failure is caught separately, logged safely (`error.name` only), and never masks `InternalServerErrorException('Unable to initialize exercise video upload')`.
  6. Successful presigning preserves `QUARANTINED` status and returns `{ mediaId, storageKey, uploadUrl, expiresInSeconds: 300 }`.
- **Disposition:** **`WE0-LOW-01` CLOSED.**

---

## 5. Trigger Concurrency and Bypass-Resistance Analysis

- **Verified Catalog State (Live PostgreSQL):**
  - All 4 triggers are active (`tgenabled = 'O'`), attached to `workout_plans`, `workout_plan_days`, `workout_plan_exercises`, and `member_workout_assignments`.
  - All 4 trigger functions have `proconfig = ["search_path=pg_catalog, public"]`.
  - `gym_app` and `gym_migrator` both have `rolsuper = false` and `rolbypassrls = false`. `gym_app` is not table owner and cannot execute `ALTER TABLE ... DISABLE TRIGGER`.
  - RLS (`FORCE ROW LEVEL SECURITY`) continues to apply inside trigger queries because trigger functions do not use `SECURITY DEFINER`.
- **Concurrency Analysis:**
  - **Same-row `UPDATE` serialization:** Concurrent `UPDATE`s on the same `workout_plans` or `member_workout_assignments` row serialize via PostgreSQL row locks (`FOR NO KEY UPDATE`), and `READ COMMITTED` `EvalPlanQual` re-evaluates `OLD` before running `BEFORE UPDATE` triggers.
  - **Cross-table `DRAFT -> PUBLISHED` race (`WE0-REAUDIT-LOW-01`):** `fn_enforce_workout_plan_day_immutability()` and `fn_enforce_workout_plan_exercise_immutability()` read `workout_plans.status` with a plain `SELECT` (no `FOR SHARE` row lock). Under PostgreSQL `READ COMMITTED`, a concurrent child `INSERT`/`UPDATE`/`DELETE` executing while an uncommitted transaction transitions `workout_plans.status` from `DRAFT` to `PUBLISHED` reads the pre-commit `DRAFT` status without blocking and can commit after the plan is `PUBLISHED`.
  - **Unverified Runtime Concurrency:** Live multi-connection concurrent race tests were not executed in this read-only re-audit; the above is established by static SQL/PostgreSQL `READ COMMITTED` semantics.

---

## 6. Database / RLS / Tenant Isolation Findings

- **Verified Facts:**
  - All 9 workout tables (`exercises`, `exercise_media`, `workout_plans`, `workout_plan_days`, `workout_plan_exercises`, `member_workout_assignments`, `workout_sessions`, `workout_set_logs`, `member_personal_records`) and 8 enums exist in `schema.prisma` and `20261219000001_we0_workout_foundation/migration.sql`.
  - All 9 tables have `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`, policies enforcing `"gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid`, and `gym_app` has `NOBYPASSRLS`.
  - Composite `(gym_id, id)` unique constraints and composite tenant FKs (`ON DELETE RESTRICT` for historical integrity, `ON DELETE CASCADE` from `gyms`) are enforced.
  - `workout_sessions` enforces `UNIQUE (gym_id, member_id, idempotency_key)`.
  - `exercise_media` enforces `file_size > 0 AND file_size <= 104857600`, `mime_type = 'video/mp4'`, and tenant prefix CHECKs.

---

## 7. RBAC Findings

- **Verified Facts** ([packages/types/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/types/src/index.ts#L60-L156) & live PostgreSQL `role_permissions`):
  - `SUPER_ADMIN`: None
  - `GYM_OWNER`: `workout:read`, `workout:assign`
  - `GYM_ADMIN`: `workout:read`
  - `TRAINER`: `workout:read`, `workout:assign`
  - `STAFF`: None
  - `MEMBER`: `workout:read_self`, `workout:write_self`
- Unrelated existing permissions remain untouched.

---

## 8. Storage Security Findings

- **Verified Facts:**
  - Server-derived key `quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`; client-supplied keys ignored.
  - Enforces `.mp4`, `video/mp4`, and `1B–100MB`; upload TTL `300s`; download TTL clamped `30s–600s` (`180s` default); `ACL: 'private'`.
  - `S3StorageService` lazy-initializes and fails closed via `ConfigService.getOrThrow`.
- **Operational Limitation (`WE0-INFO-02`):** Live remote S3/R2 bucket presigned PUT/GET round-trip was not executed (mocked `MediaStorageProvider` unit tests only).
- **Info Note (`WE0-INFO-01`):** `createExerciseVideoDownloadUrl` allows `QUARANTINED` media; `WE-1`/`WE-4` must restrict `MEMBER` playback to `READY`.

---

## 9. M1/M2 Regression Results

- `@gym/database test:integration` (`m2b1-auth-foundation.integration.spec.ts`, `rls-isolation.integration.spec.ts`, `m2a-schema-rls.integration.spec.ts`): **PASS** (`3 files, 19/19 tests passed`) against live PostgreSQL.
- `storage.service.spec.ts` (M1/existing storage): **PASS** (`3/3 tests passed`).

---

## 10. Test Evidence and Limitations

All commands executed read-only on `2026-12-19`, exit code `0`:

| Check                                                         | Result             | Scope / Limitation                                                                                                                                |
| ------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @gym/database exec prisma validate`            | **PASS**           | Schema validation only                                                                                                                            |
| `pnpm --filter @gym/database test`                            | **PASS** (`1/1`)   | Unit test                                                                                                                                         |
| `pnpm --filter @gym/database test:integration`                | **PASS** (`19/19`) | Live PostgreSQL M1/M2 RLS & auth regression                                                                                                       |
| `we0-workout-foundation.integration.spec.ts`                  | **PASS** (`6/6`)   | Live PostgreSQL WE-0 RLS, constraints, RBAC, sequential triggers (teardown temporarily disables/re-enables plan triggers for ephemeral test gyms) |
| `storage.service.spec.ts` + `workout-storage.service.spec.ts` | **PASS** (`10/10`) | Unit tests with mocked `MediaStorageProvider` & `PrismaService`                                                                                   |
| `pnpm --filter @gym/api typecheck`                            | **PASS**           | TypeScript `--noEmit`                                                                                                                             |
| `pnpm --filter @gym/api lint`                                 | **PASS**           | ESLint                                                                                                                                            |
| `pnpm --filter @gym/api build`                                | **PASS**           | NestJS build                                                                                                                                      |
| `pnpm format:check`                                           | **PASS**           | Prettier check                                                                                                                                    |

---

## 11. All Remaining Findings

| ID                   | Severity | Location                                                                                                                                                          | Concrete Evidence & Impact                                                                                                                                                                                                                                              | Required Remediation                                                                                                     | Blocks WE-0 Acceptance?                       |
| -------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| `WE0-REAUDIT-LOW-01` | **LOW**  | [migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000002_we0_immutability_triggers/migration.sql#L73-L121) | `fn_enforce_workout_plan_day_immutability` and `fn_enforce_workout_plan_exercise_immutability` query `workout_plans` without `FOR SHARE`. Under `READ COMMITTED`, concurrent child edits during `DRAFT -> PUBLISHED` commit can succeed against a newly published plan. | Add `FOR SHARE OF wp` to both parent-status `SELECT` queries via a forward-only migration before `WE-2` plan publishing. | No (blocks `WE-2` publishing if left unfixed) |
| `WE0-REAUDIT-LOW-02` | **LOW**  | [migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000002_we0_immutability_triggers/migration.sql#L32-L44)  | `fn_enforce_workout_plan_immutability` omits `AND NEW."id" = OLD."id"` in the `PUBLISHED -> ARCHIVED` branch while FKs specify `ON UPDATE CASCADE`.                                                                                                                     | Add `AND NEW."id" = OLD."id"` to the archival check in the same follow-up migration.                                     | No                                            |
| `WE0-INFO-01`        | **INFO** | [workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts#L136)                          | `createExerciseVideoDownloadUrl` permits `status === 'QUARANTINED'`.                                                                                                                                                                                                    | Restrict `MEMBER` playback to `status === 'READY'` in `WE-1`/`WE-4`.                                                     | No                                            |
| `WE0-INFO-02`        | **INFO** | [workout-storage.service.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.spec.ts)                     | Remote S3/R2 bucket upload/download and multi-connection concurrent trigger races were not executed live.                                                                                                                                                               | Verify in staging with live S3/R2 and concurrent integration test when `WE-1`/`WE-2` are implemented.                    | No                                            |

---

## 12. Final WE-0 Acceptance Recommendation

- **Recommendation:** **Accept WE-0 foundation (`CONDITIONAL PASS`)** and authorize `WE-1` (Exercise Library & Media Pipeline), while scheduling a small forward-only trigger-hardening migration (`FOR SHARE OF wp` + `NEW."id" = OLD."id"`) prior to `WE-2` Workout Plan Publishing.

**Final Status:** `WE-0 FINAL INDEPENDENT RE-AUDIT COMPLETED — OWNER ACCEPTANCE PENDING`
