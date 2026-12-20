# Workout Engine WE-1 — Exercise Library Implementation Plan

**Status:** `WE-1 PLANNING REMEDIATION COMPLETE — FINAL INDEPENDENT VERIFICATION REQUIRED — IMPLEMENTATION NOT AUTHORIZED`  
**Date:** `2026-12-19`  
**Predecessor:** `WE-0` (`ACCEPTED` — `2026-12-19`, [WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md](./WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md))  
**Audits Remediated:** [WORKOUT_ENGINE_WE1_FINAL_PLAN_AUDIT.md](../reports/WORKOUT_ENGINE_WE1_FINAL_PLAN_AUDIT.md) (`WE1-PLAN-MED-01`, `WE1-PLAN-LOW-01`, `WE1-PLAN-LOW-02`) & [WORKOUT_ENGINE_WE1_FINAL_VERIFICATION_AUDIT.md](../reports/WORKOUT_ENGINE_WE1_FINAL_VERIFICATION_AUDIT.md) (`WE1-VERIF-MED-01`, `WE1-VERIF-LOW-01`)

---

## 1. Verified Existing Foundation (Codebase Facts)

- **Prisma Schema (`packages/database/prisma/schema.prisma`):**
  - `Exercise` (`exercises`) and `ExerciseMedia` (`exercise_media`) exist with `gymId`, composite `(gymId, id)` unique constraints, composite tenant FKs (`ON DELETE RESTRICT` on `WorkoutPlanExercise`/`WorkoutSetLog`/`MemberPersonalRecord`), `WorkoutMode` (`STRENGTH`, `RECOVERY`), `ExerciseDifficulty` (`BEGINNER`, `INTERMEDIATE`, `ADVANCED`), and `ExerciseMediaStatus` (`QUARANTINED`, `READY`, `ARCHIVED`).
  - `ExerciseStatus` currently defines only `ACTIVE` and `ARCHIVED` (`@default(ACTIVE)`).
- **Database Security (WE-0 Accepted):**
  - All 9 workout tables enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` with `gym_app` and `gym_migrator` as `NOBYPASSRLS`.
  - `gym_app` has `SELECT, INSERT, UPDATE` only on `exercises` and `exercise_media` (no `DELETE`).
- **Storage Foundation (`apps/api/src/infra/storage.service.ts` & `apps/api/src/modules/workouts/workout-storage.service.ts`):**
  - `S3StorageService` (`MEDIA_STORAGE_PROVIDER_TOKEN`) lazy-initializes `S3Client` and fails closed via `ConfigService.getOrThrow`.
  - `WorkoutMediaStorageService` implements `createExerciseVideoUploadUrl` (`video/mp4`, `.mp4`, `1B–100MB`, `300s` TTL, server-derived `quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`, `QUARANTINED` archival cleanup on presign failure) and `createExerciseVideoDownloadUrl` (`30s–600s` TTL).
  - **Open WE-0 INFO Gates:** `createExerciseVideoDownloadUrl` currently permits `QUARANTINED` media (`WE0-INFO-01`) and queries only by `(gymId, id)` (`WE1-PLAN-LOW-01`); remote S3/R2 round-trip has **not** been executed locally (`WE0-INFO-02`).
- **RBAC (`packages/types/src/index.ts` & `role_permissions`):**
  - `workout:read` (`GYM_OWNER`, `GYM_ADMIN`, `TRAINER`), `workout:assign` (`GYM_OWNER`, `TRAINER`), `workout:read_self` / `workout:write_self` (`MEMBER`), `SUPER_ADMIN` & `STAFF` (None).
- **Frontend (`apps/member-pwa` & `packages/ui`):**
  - `/app/trainer/page.tsx` and `/app/member/workout/page.tsx` exist; `/app/trainer/exercises` and `PortraitExerciseVideoPlayer` do **not** exist yet.

---

## 2. Required Schema Changes & Two-Step Forward-Only Migration Strategy (`WE1-VERIF-MED-01`, `WE1-VERIF-LOW-01`)

> **Why Two Migrations Are Mandatory (`SQLSTATE 55P04`):** Prisma Migrate executes each `migration.sql` inside a single transaction block. In PostgreSQL, `ALTER TYPE "ExerciseStatus" ADD VALUE ...` cannot be followed by SQL statements that reference the newly added enum values (`UPDATE ... SET status = 'PUBLISHED'`, `ALTER TABLE ... SET DEFAULT 'DRAFT'`, or triggers referencing `'DRAFT'`/`'PUBLISHED'`) in the same transaction; doing so fails with `ERROR: unsafe use of new value "PUBLISHED" of enum type "ExerciseStatus" (SQLSTATE 55P04)`. Splitting into `WE-1A-1` and `WE-1A-2` guarantees `WE-1A-1` commits before `WE-1A-2` executes. Neither migration has been implemented or executed yet.

### A. Migration `WE-1A-1` — Enum Expansion Only

- Add `DRAFT` and `PUBLISHED` to `ExerciseStatus`:
  - `ALTER TYPE "ExerciseStatus" ADD VALUE IF NOT EXISTS 'DRAFT';`
  - `ALTER TYPE "ExerciseStatus" ADD VALUE IF NOT EXISTS 'PUBLISHED';`
- Preserve existing `ACTIVE` and `ARCHIVED` enum values.
- **Strictly prohibited in `WE-1A-1`:** No `UPDATE` backfill, no `SET DEFAULT 'DRAFT'`, no trigger installation, and no SQL references to `'DRAFT'` or `'PUBLISHED'`.

### B. Migration `WE-1A-2` — Backfill, Default & Database Enforcement (Runs Only After `WE-1A-1` Commits)

1. **Safe Backfill:** `UPDATE "exercises" SET "status" = 'PUBLISHED' WHERE "status" = 'ACTIVE';` — preserves all existing `id`s, `gym_id`s, and foreign-key references without deleting or recreating rows.
2. **Column Default & Prisma Schema:** `ALTER TABLE "exercises" ALTER COLUMN "status" SET DEFAULT 'DRAFT';` and update `schema.prisma` `@default(DRAFT)`. Application DTOs, `@gym/validation` schemas, and service queries reject/exclude legacy `ACTIVE` after backfill.
3. **`exercises` Immutability Trigger (`BEFORE UPDATE OR DELETE`, `SECURITY INVOKER`, `SET search_path = pg_catalog, public`):**
   - `DRAFT` exercises are editable.
   - `PUBLISHED` exercises cannot be deleted or edited in place; only `status -> 'ARCHIVED'` with all identity and content columns (`id`, `gym_id`, `name`, `description`, `mode`, `primary_muscle_group`, `secondary_muscle_groups`, `equipment`, `difficulty`, `instructions`, `posture_guidance`, `common_mistakes`, `safety_instructions`, `alternative_exercises`, `created_by`, `created_at`) unchanged is permitted.
   - `ARCHIVED` exercises are completely immutable.
4. **`exercise_media` Immutability Trigger (`WE1-VERIF-LOW-01` — `BEFORE INSERT OR UPDATE OR DELETE`, `SECURITY INVOKER`, `SET search_path = pg_catalog, public`):**
   - On `UPDATE`, reject reparenting (`NEW."exercise_id" <> OLD."exercise_id"`) and tenant reassignment (`NEW."gym_id" <> OLD."gym_id"`) before locking.
   - Resolve the parent `exercises` row via `(gym_id, exercise_id)` and acquire `FOR SHARE OF e` before checking `e."status"`.
   - Allow `INSERT`, `UPDATE`, and `DELETE` only when `e."status" = 'DRAFT'` (note: `gym_app` retains no `DELETE` grant on `exercise_media`).
   - Reject all `exercise_media` mutations when the parent exercise is `PUBLISHED` or `ARCHIVED`, or if the parent row is missing.
   - **Concurrency Guarantee (`READ COMMITTED`):** `UPDATE exercises SET status = 'PUBLISHED'` acquires `FOR NO KEY UPDATE` on `exercises`, which conflicts with `FOR SHARE OF e` in the `exercise_media` trigger. Concurrent media `INSERT`/`UPDATE`/`DELETE` transactions block until publication commits, then re-read the newly committed `PUBLISHED` status and abort cleanly; conversely, an in-progress `DRAFT` media transaction holding `FOR SHARE` serializes publication until the media transaction commits. Because `SECURITY INVOKER` is used, `ENABLE` + `FORCE ROW LEVEL SECURITY` and composite `(gym_id, exercise_id)` FKs remain fully enforced inside the trigger.

---

## 3. Lifecycle, Historical Integrity & Media Pipeline (`WE1-PLAN-MED-01`, `WE1-PLAN-LOW-01`)

### A. Exercise Lifecycle (`DRAFT → PUBLISHED → ARCHIVED`)

- **`DRAFT`:** Editable by `GYM_OWNER` / `TRAINER` (`workout:assign`); invisible to `MEMBER`.
- **`PUBLISHED`:** **Strictly immutable** (no in-place content edits). Visible to `GYM_OWNER`, `GYM_ADMIN`, `TRAINER` (`workout:read`), and `MEMBER` (`workout:read_self`).
- **`ARCHIVED`:** **Strictly immutable** and unavailable for new workout plans or new assignments.
- **Corrections via Clone (`POST /api/v1/workouts/exercises/:id/clone`):** Corrections to a `PUBLISHED` (or `ARCHIVED`) exercise require creating a **new** `DRAFT` exercise with a **new `id`**, copied content, and normal validation + publication workflow. Existing `WorkoutPlanExercise` rows retain their original `exerciseId` pointing to the immutable `PUBLISHED` (or `ARCHIVED`) exercise row.

### B. Historical Content Preservation Boundary

- `WorkoutPlanExercise` references `exercises` by composite FK `(gym_id, exercise_id)` (`ON DELETE RESTRICT`). Because `PUBLISHED` and `ARCHIVED` `exercises` rows and their `exercise_media` rows are database-immutable (enforced by triggers + `gym_app` having no `DELETE` grant), `WorkoutPlanExercise` references never resolve to silently altered exercise content or overwritten `READY` media.
- At assignment time (`WE-3`), `MemberWorkoutAssignment.planSnapshot` freezes the complete plan and exercise/media snapshot (`WE-0` trigger-immutable), guaranteeing that both `WorkoutPlan` definitions and completed `WorkoutSession` / `WorkoutSetLog` records remain historically reproducible.

### C. 9:16 Portrait Video Upload, Confirmation & Playback (`WE1-PLAN-LOW-01`)

1. **Quarantine Upload Init:** `POST /api/v1/workouts/exercises/:id/video-upload-url` (`workout:assign`) validates `.mp4`, `video/mp4`, `1B–100MB`, creates `ExerciseMedia` (`status: 'QUARANTINED'`, `storageKey: quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`), and returns a `300s` presigned PUT URL. Presign failure archives the `QUARANTINED` row cleanly.
2. **Trusted Server-Side Confirmation (`POST /api/v1/workouts/exercises/:id/media/:mediaId/confirm`):**
   - Runs inside `runWithTenantContext` and locks `ExerciseMedia` by `(gymId, exerciseId, mediaId)` in `QUARANTINED` status (`DRAFT` parent exercise required).
   - Calls `S3StorageService.headObject(quarantineKey)` to verify object existence, `1 <= ContentLength <= 104857600`, and `ContentType === 'video/mp4'`.
   - Calls `S3StorageService.copyObject(quarantineKey, finalKey)` where `finalKey = media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` (`ACL: 'private'`).
   - Updates `ExerciseMedia` in PostgreSQL: `storageKey = finalKey`, `status = 'READY'`.
   - Best-effort deletes `quarantineKey` after DB commit. Failures leave `status = 'QUARANTINED'` (retry-safe).
3. **Scoped Playback (`GET /api/v1/workouts/exercises/:id/video-url`):**
   - `WorkoutMediaStorageService.createExerciseVideoDownloadUrl(gymId, exerciseId, mediaId, expiresInSec)` scopes strictly by `(gymId, exerciseId, mediaId)`, verifies `storageKey` prefix, and restricts `MEMBER` (`workout:read_self`) to `exercise.status === 'PUBLISHED'` + `media.status === 'READY'`, and `GYM_ADMIN` to `media.status === 'READY'`.

---

## 4. UI Route & Component Plan (`apps/member-pwa` & `packages/ui`)

- **Shared UI (`packages/ui`):** Build `PortraitExerciseVideoPlayer` (9:16 aspect ratio, accessible controls, loading/error/unavailable states, no `localStorage` URL caching).
- **Trainer/Owner Workspace (`/app/trainer/exercises`):** Search, `STRENGTH`/`RECOVERY` filter, muscle/equipment/difficulty/status (`DRAFT`/`PUBLISHED`/`ARCHIVED`) filters, pagination, create/edit `DRAFT`, clone `PUBLISHED`/`ARCHIVED` to new `DRAFT`, publish, archive, 9:16 `.mp4` upload + confirm + preview.
- **Member Experience:** Read-only view of `PUBLISHED` exercises and `READY` media only; zero fabricated exercises or third-party video URLs; full EN/TE localization.

---

## 5. Exact Implementation Sequence & Stop Gates

1. **WE-1A-1:** Enum expansion migration (`ADD VALUE 'DRAFT'`, `'PUBLISHED'` only).
2. **WE-1A-2:** Backfill (`ACTIVE -> PUBLISHED`), `@default(DRAFT)`, `exercises` & `exercise_media` immutability triggers, Zod schemas, DTOs.
3. **WE-1B:** `S3StorageService` (`headObject`, `copyObject`), `WorkoutMediaStorageService` (`confirmExerciseVideoUpload`, `(gymId, exerciseId, mediaId)` scoping, `READY`-only `MEMBER` playback), `ExercisesService` + `ExercisesController` + `AuditLog` writes.
4. **WE-1C:** `PortraitExerciseVideoPlayer` + `/app/trainer/exercises` + `@gym/api-client` + EN/TE localization.
5. **Stop Gate:** Full unit/integration/RLS/concurrency/browser tests + staging S3/R2 round-trip (`WE0-INFO-02`) + independent read-only security audit before `WE-2`.
