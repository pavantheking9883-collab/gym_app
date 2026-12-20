# Workout Engine WE-1 — Independent Final Security & Implementation Audit Report

**Audit Date:** `2026-12-19`  
**Audit Mode:** STRICTLY READ-ONLY  
**Executive Verdict:** **`CONDITIONAL PASS`** _(zero `CRITICAL` or `HIGH` findings; 1 `MEDIUM` staging private-bucket acceptance blocker `WE1-AUDIT-MED-01`, 2 `LOW` hardening findings `WE1-AUDIT-LOW-01` and `WE1-AUDIT-LOW-02`, and 2 `INFO` observations `WE1-AUDIT-INFO-01` and `WE1-AUDIT-INFO-02`)_  
**Final Status:** `WE-1 IMPLEMENTED — INDEPENDENT AUDIT PENDING — OWNER ACCEPTANCE PENDING`

---

## 1. Scope & Inspected Evidence

- **Implementation & Planning Docs:**
  - [WORKOUT_ENGINE_WE1_IMPLEMENTATION_REPORT.md](./WORKOUT_ENGINE_WE1_IMPLEMENTATION_REPORT.md)
  - [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](../implementation/WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md)
  - [WORKOUT_ENGINE_WE1_API_CONTRACT.md](../implementation/WORKOUT_ENGINE_WE1_API_CONTRACT.md)
  - [WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md](../implementation/WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md)
  - [WORKOUT_ENGINE_WE1_FINAL_SECURITY_AUDIT.md](./WORKOUT_ENGINE_WE1_FINAL_SECURITY_AUDIT.md)
  - WE-0 acceptance and audit records
- **Actual Source & Migrations Inspected:**
  - [20261219000004_we1a1_exercise_status_enum_expansion/migration.sql](../../packages/database/prisma/migrations/20261219000004_we1a1_exercise_status_enum_expansion/migration.sql)
  - [20261219000005_we1a2_exercise_backfill_and_triggers/migration.sql](../../packages/database/prisma/migrations/20261219000005_we1a2_exercise_backfill_and_triggers/migration.sql)
  - [storage.service.ts](../../apps/api/src/infra/storage.service.ts)
  - [workout-storage.service.ts](../../apps/api/src/modules/workouts/workout-storage.service.ts)
  - [exercises.service.ts](../../apps/api/src/modules/workouts/exercises.service.ts)
  - [exercises.controller.ts](../../apps/api/src/modules/workouts/exercises.controller.ts)
  - Live PostgreSQL `gym_platform` catalog (`_prisma_migrations`, `pg_enum`, `information_schema.columns`, `pg_proc`, `pg_trigger`, `pg_class`, `pg_roles`, `information_schema.role_table_grants`)

---

## 2. Database & Migration Verification (Live PostgreSQL)

- **Migrations Applied (`_prisma_migrations`):**
  - `20261219000001_we0_workout_foundation` (`applied: true`, `rolled_back: false`)
  - `20261219000002_we0_immutability_triggers` (`applied: true`, `rolled_back: false`)
  - `20261219000003_we0_trigger_concurrency_and_id_hardening` (`applied: true`, `rolled_back: false`)
  - `20261219000004_we1a1_exercise_status_enum_expansion` (`applied: true`, `rolled_back: false` — enum `ADD VALUE` only, preventing `SQLSTATE 55P04`)
  - `20261219000005_we1a2_exercise_backfill_and_triggers` (`applied: true`, `rolled_back: false`)
- **Enum & Backfill State:**
  - `ExerciseStatus` values: `ACTIVE` (1), `ARCHIVED` (2), `DRAFT` (3), `PUBLISHED` (4).
  - `exercises.status` column default: `'DRAFT'::"ExerciseStatus"`.
  - Remaining legacy `ACTIVE` rows in `public.exercises`: `0`.
- **Triggers & Security Definer Check:**
  - `fn_enforce_exercise_immutability` (`owner: gym_migrator`, `prosecdef: false`, `search_path=pg_catalog, public`) + `trg_exercises_immutable` (`tgenabled: 'O'`).
  - `fn_enforce_exercise_media_immutability` (`owner: gym_migrator`, `prosecdef: false`, `search_path=pg_catalog, public`) + `trg_exercise_media_immutable` (`tgenabled: 'O'`, rejects reparenting/tenant reassignment before locking parent `exercises` row `FOR SHARE OF e`).
- **RLS & Grants:**
  - `exercises` and `exercise_media`: `relrowsecurity = true`, `relforcerowsecurity = true`.
  - `gym_app` and `gym_migrator`: `rolsuper = false`, `rolbypassrls = false`.
  - `gym_app` grants on both tables: `INSERT,SELECT,UPDATE` only (no `DELETE`).

---

## 3. API, Authorization & Tenant Isolation Audit

- **Guards:** `ExercisesController` applies `@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)` and `@RequiredAuthLevel('FULL')` at class level.
- **RBAC Enforcement:**
  - Write/lifecycle/media-write endpoints (`POST /exercises`, `PATCH /exercises/:id`, `POST /exercises/:id/clone`, `publish`, `archive`, `video-upload-url`, `media/:mediaId/confirm`) require `workout:assign` (`GYM_OWNER`, `TRAINER` only).
  - Trainer/Admin read endpoints (`GET /exercises`, `GET /exercises/:id`, `GET /exercises/:id/video-url`) require `workout:read` (`GYM_OWNER`, `GYM_ADMIN`, `TRAINER`); `getExerciseVideoUrl` checks authoritative RBAC so `GYM_ADMIN` (without `workout:assign`) is forced to `readyOnly: true`.
  - Member read-only endpoints (`GET /me/exercises`, `GET /me/exercises/:id`, `GET /me/exercises/:id/video-url`) require `workout:read_self` (`MEMBER` only) and strictly enforce `publishedOnly: true` / `readyOnly: true`.
- **Server-Derived Identity & Validation:** `gymId` and `actorUserId` are taken exclusively from `req.user!` inside `runWithTenantContext`. All body/query DTOs use `ZodValidationPipe` with `.strict()` schemas; path IDs use `ParseUUIDPipe`.
- **Audit Logging:** `WORKOUT_EXERCISE_CREATED`, `WORKOUT_EXERCISE_UPDATED`, `WORKOUT_EXERCISE_CLONED`, `WORKOUT_EXERCISE_PUBLISHED`, `WORKOUT_EXERCISE_ARCHIVED`, and `WORKOUT_EXERCISE_MEDIA_READY` are written transactionally inside `runWithTenantContext`.

---

## 4. Storage & Video Security Audit

- Upload initialization (`createExerciseVideoUploadUrl`) enforces `.mp4`, `video/mp4`, `1B–100MB`, `DRAFT` parent exercise, server-derived `quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` key, `300s` TTL, and archives `QUARANTINED` rows safely on presign failure.
- Confirmation (`confirmExerciseVideoUpload`) verifies `HeadObject` (`contentLength`, `contentType === 'video/mp4'`), copies to `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` (`ACL: 'private'`), acquires `FOR SHARE` on parent `exercises`, atomically updates `ExerciseMedia` (`status = 'READY'`, `storageKey = finalKey`) via conditional `updateMany({ where: { ..., status: 'QUARANTINED' } })`, writes `WORKOUT_EXERCISE_MEDIA_READY`, and best-effort deletes the quarantine object.
- Download URL generation (`createExerciseVideoDownloadUrl`) scopes strictly by `(gymId, exerciseId, mediaId)`, validates key prefix, clamps TTL to `30s–600s`, and restricts `MEMBER` to `PUBLISHED` exercise + `READY` media.
- `S3StorageService` configures `requestChecksumCalculation: 'WHEN_REQUIRED'` and `responseChecksumValidation: 'WHEN_REQUIRED'`, fixing S3/MinIO presigned PUT `BadDigest` errors without weakening auth or TLS.

---

## 5. Audit Findings

### `WE1-AUDIT-MED-01` — Staging Private Bucket / Block Public Access Not Verified (MEDIUM — Blocks Final WE-1 Acceptance)

- **Location:** Storage infrastructure / `.env` local MinIO (reported in [WORKOUT_ENGINE_WE1_IMPLEMENTATION_REPORT.md](./WORKOUT_ENGINE_WE1_IMPLEMENTATION_REPORT.md))
- **Technical Explanation:** Local dev MinIO returned HTTP `200` on an anonymous unsigned GET against the object URL, indicating the local dev bucket lacks a private / Block-Public-Access policy. Staging S3/R2 bucket policy and public-access settings were not available to verify in this environment.
- **Impact:** Local round-trip success does **not** prove bucket privacy. Deploying with a publicly readable bucket would bypass presigned-URL authorization and expose exercise videos.
- **Required Remediation:** Configure private bucket policy / Block Public Access on staging S3/R2 (and local MinIO if used for security testing) and record live evidence that anonymous unsigned GET returns HTTP `403`, authorized presigned GET returns `200` and expires, and cross-tenant access fails.
- **Blocks WE-1 Acceptance:** **Yes** (operational acceptance gate `WE0-INFO-02`).

### `WE1-AUDIT-LOW-01` — `copyObject` Runs Outside DB Lock Without Compensating Cleanup on Conflict (LOW — Non-Blocking)

- **Location:** [workout-storage.service.ts](../../apps/api/src/modules/workouts/workout-storage.service.ts#L174-L204)
- **Technical Explanation:** `confirmExerciseVideoUpload` calls `this.storage.copyObject(initial.storageKey, finalKey)` between the initial DB read and the final `FOR SHARE` DB transaction. If the exercise is published/archived or a second concurrent `confirm` request wins during that window, the losing request throws `ConflictException` after already writing `finalKey` in S3 without deleting it (and if a non-conflict DB failure occurs after `copyObject`, `finalKey` becomes an orphaned object).
- **Impact:** Minor risk of orphaned objects in `media/` under concurrent publication/confirmation or transient DB failure. Does **not** expose `READY` state in PostgreSQL or allow member playback of unverified media.
- **Required Remediation:** Wrap the post-`copyObject` DB transaction in `try/catch` to best-effort delete `finalKey` when the DB transaction fails (taking care not to delete when a concurrent winner already committed `READY`).
- **Blocks WE-1 Acceptance:** No.

### `WE1-AUDIT-LOW-02` — `fn_enforce_exercise_immutability` Does Not Block `DRAFT -> ACTIVE` Raw SQL Transition (LOW — Non-Blocking)

- **Location:** [20261219000005_we1a2_exercise_backfill_and_triggers/migration.sql](../../packages/database/prisma/migrations/20261219000005_we1a2_exercise_backfill_and_triggers/migration.sql#L31-L33)
- **Technical Explanation:** `IF OLD."status" = 'DRAFT' THEN RETURN NEW; END IF;` permits any `NEW."status"` value in the `ExerciseStatus` enum, including legacy `'ACTIVE'`. Application DTOs and services never emit `'ACTIVE'`, and `exercises.status` defaults to `'DRAFT'`.
- **Impact:** Raw SQL under `gym_app` could set a `DRAFT` exercise to legacy `'ACTIVE'`, which is excluded from `listExercises` and `getExercise`.
- **Required Remediation:** In a future forward-only hardening migration, add `IF NEW."status" = 'ACTIVE' THEN RAISE EXCEPTION ...; END IF;` inside `fn_enforce_exercise_immutability()`.
- **Blocks WE-1 Acceptance:** No.

### `WE1-AUDIT-INFO-01` — Interactive Browser Verification Not Completed (INFO)

- **Note:** Chrome DevTools MCP (`list_pages`) previously timed out awaiting remote debugging approval. Frontend compilation (`@gym/member-pwa typecheck`, `lint`, `next build` 18/18 routes) passed, but interactive desktop (`1280x800`) and mobile (`390x844`) browser verification remains **NOT VERIFIED**.

### `WE1-AUDIT-INFO-02` — Dedicated Member Endpoint Paths (INFO)

- **Note:** Member read-only endpoints are exposed at `/api/v1/workouts/me/exercises`, `/api/v1/workouts/me/exercises/:id`, and `/api/v1/workouts/me/exercises/:id/video-url` with `@RequirePermissions('workout:read_self')`, cleanly separating member access from trainer/admin `/api/v1/workouts/exercises*` routes.

---

## 6. Independent Verification Results (Executed 2026-12-19, Read-Only)

| Command                                                                                                                                                                        | Result   | Count              | Exit Code |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------ | --------- |
| `pnpm --filter @gym/database exec prisma validate`                                                                                                                             | **PASS** | —                  | `0`       |
| `pnpm --filter @gym/database test`                                                                                                                                             | **PASS** | `1/1`              | `0`       |
| `pnpm --filter @gym/database test:integration`                                                                                                                                 | **PASS** | `3` files, `19/19` | `0`       |
| `pnpm --filter @gym/database exec vitest run src/we0-workout-foundation.integration.spec.ts src/we1-exercise-library.integration.spec.ts`                                      | **PASS** | `2` files, `10/10` | `0`       |
| `pnpm --filter @gym/api exec vitest run src/infra/storage.service.spec.ts src/modules/workouts/workout-storage.service.spec.ts src/modules/workouts/exercises.service.spec.ts` | **PASS** | `3` files, `13/13` | `0`       |
| `pnpm --filter @gym/api typecheck`                                                                                                                                             | **PASS** | —                  | `0`       |
| `pnpm --filter @gym/api lint`                                                                                                                                                  | **PASS** | —                  | `0`       |
| `pnpm --filter @gym/api build`                                                                                                                                                 | **PASS** | —                  | `0`       |
| `pnpm --filter @gym/localization test`                                                                                                                                         | **PASS** | `1` file, `3/3`    | `0`       |
| `pnpm format:check`                                                                                                                                                            | **PASS** | —                  | `0`       |

**Not Re-Run in This Read-Only Audit:** Staging S3/R2 private bucket test (`NOT VERIFIED`), interactive Chrome browser check (`NOT VERIFIED`), `@gym/member-pwa` production build (previously reported passing 18/18 static routes).

---

## 7. Final Acceptance Blockers

1. **`WE1-AUDIT-MED-01`:** Verify private bucket / Block Public Access on staging S3/R2 (anonymous unsigned GET returns HTTP `403`, authorized presigned GET returns `200` and expires).
2. **`WE1-AUDIT-INFO-01`:** Complete interactive desktop (`1280x800`) and mobile (`390x844`) browser verification when Chrome DevTools access is approved.

**Final Status:** `WE-1 IMPLEMENTED — INDEPENDENT AUDIT PENDING — OWNER ACCEPTANCE PENDING` (`WE-2`–`WE-6` remain **NOT AUTHORIZED**).
