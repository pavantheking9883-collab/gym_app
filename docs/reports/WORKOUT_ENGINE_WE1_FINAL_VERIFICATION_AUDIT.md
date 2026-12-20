# Workout Engine WE-1 — Final Independent Verification Audit Report

**Audit Date:** `2026-12-19`  
**Audit Mode:** STRICTLY READ-ONLY  
**Executive Verdict:** **`CONDITIONAL PASS`** _(all three prior plan-audit findings `WE1-PLAN-MED-01`, `WE1-PLAN-LOW-01`, and `WE1-PLAN-LOW-02` are **CLOSED** in documentation; **1 new `MEDIUM` PostgreSQL enum-transaction migration blocker** `WE1-VERIF-MED-01`, **1 new `LOW` DB-layer media-trigger parity finding** `WE1-VERIF-LOW-01`, and **1 `INFO` staging S3/R2 gate** `WE1-VERIF-INFO-01` identified)_  
**Authorization State:** **`WE-1 IMPLEMENTATION NOT AUTHORIZED — OWNER DECISION REQUIRED`**

---

## 1. Executive Verdict & Prior Findings Status

| Finding ID        | Prior Severity | Verification Status | Notes                                                                                                                                                                                                   |
| ----------------- | -------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WE1-PLAN-MED-01` | MEDIUM         | **CLOSED**          | `DRAFT -> PUBLISHED -> ARCHIVED` immutability + clone-to-new-`DRAFT` + historical boundary documented across all 5 planning docs.                                                                       |
| `WE1-PLAN-LOW-01` | LOW            | **CLOSED**          | `HeadObject` + `CopyObject` promotion to `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`, DB `storageKey` update, retry safety, and `(gymId, exerciseId, mediaId)` download scoping documented. |
| `WE1-PLAN-LOW-02` | LOW            | **CLOSED**          | Forward-only `ExerciseStatus` addition, `ACTIVE -> PUBLISHED` backfill, `@default(DRAFT)`, and legacy `ACTIVE` exclusion documented (see new `WE1-VERIF-MED-01` on migration transaction splitting).    |

---

## 2. Historical Snapshot Integrity Analysis

- **Verified against [schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma#L886-L1028) and [20261219000001_we0_workout_foundation/migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000001_we0_workout_foundation/migration.sql):**
  - `Exercise` fields (`name`, `description`, `mode`, `primaryMuscleGroup`, `secondaryMuscleGroups`, `equipment`, `difficulty`, `instructions`, `postureGuidance`, `commonMistakes`, `safetyInstructions`, `alternativeExercises`) live in `exercises`.
  - Under the remediated WE-1 design, `PUBLISHED` and `ARCHIVED` `exercises` rows are immutable (enforced by API + planned DB trigger), and `gym_app` has no `DELETE` grant. `WorkoutPlanExercise` references `exercises` via `(gym_id, exercise_id)` (`ON DELETE RESTRICT`). Therefore, `WorkoutPlanExercise` cannot silently resolve to altered exercise text.
  - `ExerciseMedia` rows promoted to `READY` are never overwritten in place, and `gym_app` has no `DELETE` grant. Historical `ExerciseMedia` rows remain retrievable for archived exercises/plans without permitting `MEMBER` playback of `QUARANTINED` media or `DRAFT`/`ARCHIVED` exercises outside authorized historical contexts (see `WE1-VERIF-LOW-01` for DB-layer enforcement).
  - `MemberWorkoutAssignment.planSnapshot` (`JSONB` + `assignedPlanVersion`) is currently untyped in `WE-0` (`schema.prisma#L1010-L1011`) and trigger-immutable after creation (`20261219000002`); its full JSON snapshot schema (`WorkoutPlanDay` / `WorkoutPlanExercise` + exercise/media metadata) will be populated in `WE-3` assignment creation, while `WE-1` preserves the underlying `Exercise` and `ExerciseMedia` records.
  - Completed `WorkoutSession` and `WorkoutSetLog` rows retain immutable `ON DELETE RESTRICT` references to `exercises`, `member_workout_assignments`, and `workout_sessions`.

---

## 3. Exercise Immutability Analysis

- `DRAFT` exercises are editable; `PUBLISHED` and `ARCHIVED` exercises reject in-place `PATCH` (`409 Conflict`) and DB `UPDATE`/`DELETE` via the planned `BEFORE UPDATE OR DELETE` trigger on `exercises` (`SET search_path = pg_catalog, public`).
- `POST /api/v1/workouts/exercises/:id/clone` creates a new `DRAFT` with a new UUIDv7 `id`, leaving the source `PUBLISHED`/`ARCHIVED` exercise and all existing `WorkoutPlanExercise` FKs untouched.
- Note: Cloning creates independent media associations rather than sharing mutable `QUARANTINED` rows.

---

## 4. Video Storage Lifecycle & Security Analysis

- **Lifecycle Verified:** `QUARANTINED` (`quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`, `300s` PUT) -> server-side `HeadObject` (`1..104857600` bytes, `video/mp4`) -> `CopyObject` (`media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`, `ACL: 'private'`) -> atomic DB update (`storageKey`, `status = 'READY'`) + `AuditLog` -> best-effort quarantine delete.
- **Failure & Retry Safety:** Copy/DB failures leave `status = 'QUARANTINED'` (retry-safe), and duplicate `confirm` on `READY` returns `409`/idempotent rejection.
- **Download Authorization:** `createExerciseVideoDownloadUrl(gymId, exerciseId, mediaId, expiresInSec)` scopes strictly by `(gymId, exerciseId, mediaId)`, clamps TTL to `30s–600s`, restricts `MEMBER` to `exercise.status === 'PUBLISHED'` + `media.status === 'READY'`, and restricts `GYM_ADMIN` to `media.status === 'READY'`.
- **Unverified Limitation (`WE1-VERIF-INFO-01` / `WE0-INFO-02`):** Remote S3/R2 round-trip has **not** been executed locally and remains an open acceptance gate for WE-1.

---

## 5. Migration Compatibility Analysis (`WE1-VERIF-MED-01`)

### `WE1-VERIF-MED-01` — PostgreSQL Enum `ADD VALUE` Transaction Restriction (MEDIUM)

- **Reference:** [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md) Section 2.1 (`WE-1A Forward-Only Migration`)
- **Technical Explanation:** The plan places Step 1 (`ALTER TYPE "ExerciseStatus" ADD VALUE IF NOT EXISTS 'DRAFT'`, `'PUBLISHED'`), Step 2 (`UPDATE "exercises" SET "status" = 'PUBLISHED' WHERE "status" = 'ACTIVE'`), and Step 3 (`ALTER TABLE "exercises" ALTER COLUMN "status" SET DEFAULT 'DRAFT'`) into a single `WE-1A` migration. Because Prisma Migrate executes each `migration.sql` inside a single transaction block, PostgreSQL will reject Step 2 and Step 3 with `ERROR: unsafe use of new value "PUBLISHED" of enum type "ExerciseStatus" (SQLSTATE 55P04)`.
- **Impact:** `prisma migrate deploy` will fail at runtime during `WE-1A` implementation unless split.
- **Required Remediation:** Split `WE-1A` into **two** sequential forward-only migrations:
  1. `WE-1A-1`: `ALTER TYPE "ExerciseStatus" ADD VALUE IF NOT EXISTS 'DRAFT';` and `'PUBLISHED';` only.
  2. `WE-1A-2`: `UPDATE "exercises" SET "status" = 'PUBLISHED' WHERE "status" = 'ACTIVE';`, `ALTER TABLE "exercises" ALTER COLUMN "status" SET DEFAULT 'DRAFT';`, and the `exercises` (+ `exercise_media`) immutability triggers.

---

## 6. DB-Layer Media Trigger Parity (`WE1-VERIF-LOW-01`)

### `WE1-VERIF-LOW-01` — Add `exercise_media` Parent-Status Immutability Trigger (LOW)

- **Reference:** [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md) Section 2.2 & [20261219000001_we0_workout_foundation/migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000001_we0_workout_foundation/migration.sql#L252-L254)
- **Technical Explanation:** API endpoints restrict `video-upload-url` and `confirm` to `DRAFT` exercises, but `gym_app` has `INSERT, UPDATE` on `exercise_media` with no DB-level trigger checking parent `exercises.status` (unlike `workout_plan_days` / `workout_plan_exercises` which lock parent `workout_plans` `FOR SHARE`).
- **Impact:** Without a trigger on `exercise_media`, direct SQL or future service bugs could insert/modify `exercise_media` on a `PUBLISHED` or `ARCHIVED` exercise.
- **Required Remediation:** Add a `BEFORE INSERT OR UPDATE OR DELETE` trigger on `exercise_media` (`FOR SHARE` on parent `exercises`) permitting mutations only when parent `exercises.status = 'DRAFT'` (except `QUARANTINED -> ARCHIVED` cleanup if needed, or allowing `PUBLISHED -> ARCHIVED` media retirement only under strict rules).

---

## 7. API, RBAC, Tenant Isolation & Test Coverage

- **API / RBAC / Tenant Isolation:** All 10 proposed endpoints (`POST/PATCH/clone/publish/archive/video-upload-url/confirm` + `GET` list/detail/video-url) align with `ROLE_PERMISSION_MATRIX`, `JwtAuthGuard`, `MfaGuard`, `@RequiredAuthLevel('FULL')`, `PermissionsGuard`, `ZodValidationPipe` `.strict()`, `runWithTenantContext`, and `AuditLog` (`String @db.VarChar(120)`).
- **Test Coverage:** `WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md` covers all required unit, RLS, migration backfill, `PUBLISHED` immutability, cloning, historical assignment/session reproducibility, `HeadObject`/`CopyObject` failures, retries, concurrency, staging S3/R2 round-trip, EN/TE localization, and Playwright mobile/desktop E2E cases (all planned, none executed yet).
- **Read-Only Repo Verification:** `pnpm format:check` passed (exit code `0`); no source code, schema, migrations, tests, or database records were modified.

---

## 8. Explicit Authorization Recommendation

- **Recommendation:** Authorize **WE-1 implementation** subject to splitting the `WE-1A` migration into two sequential migrations (`WE1-VERIF-MED-01`) and adding the `exercise_media` DB trigger (`WE1-VERIF-LOW-01`) during `WE-1A`.

**`WE-1 IMPLEMENTATION NOT AUTHORIZED — OWNER DECISION REQUIRED`**
