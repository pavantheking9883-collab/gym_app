# Workout Engine WE-1 — Implementation Report

**Status:** `WE-1 IMPLEMENTED — INDEPENDENT SECURITY AUDIT AND OWNER ACCEPTANCE PENDING`  
**Date:** `2026-12-19`  
**Scope:** Workout Engine WE-1 (Exercise Library & 9:16 Media Pipeline) only. `WE-2`–`WE-6` were **not** started.

---

## 1. Summary of Implemented Changes

### A. Two-Step Forward-Only Migrations & Schema (`WE-1A-1`, `WE-1A-2`)

- **Schema ([schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma)):** Extended `ExerciseStatus` with `DRAFT` and `PUBLISHED` and updated `Exercise.status` default to `@default(DRAFT)`.
- **WE-1A-1 ([migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000004_we1a1_exercise_status_enum_expansion/migration.sql)):** Enum expansion only (`ALTER TYPE "ExerciseStatus" ADD VALUE IF NOT EXISTS 'DRAFT'`, `'PUBLISHED'`), avoiding `SQLSTATE 55P04` inside Prisma Migrate.
- **WE-1A-2 ([migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000005_we1a2_exercise_backfill_and_triggers/migration.sql)):**
  - Backfilled legacy `ACTIVE` exercises to `PUBLISHED` (`UPDATE "public"."exercises" SET "status" = 'PUBLISHED' WHERE "status" = 'ACTIVE'`), preserving all IDs and FKs.
  - Updated column default to `'DRAFT'`.
  - Installed `fn_enforce_exercise_immutability()` + `trg_exercises_immutable` (`BEFORE UPDATE OR DELETE`, `SECURITY INVOKER`, `SET search_path = pg_catalog, public`) locking `PUBLISHED` and `ARCHIVED` exercises (allowing only `PUBLISHED -> ARCHIVED` with identity/content unchanged).
  - Installed `fn_enforce_exercise_media_immutability()` + `trg_exercise_media_immutable` (`BEFORE INSERT OR UPDATE OR DELETE`, `SECURITY INVOKER`, `SET search_path = pg_catalog, public`) rejecting reparenting/tenant reassignment before locking parent `exercises` row `FOR SHARE OF e` and allowing media mutations only while parent `exercises.status = 'DRAFT'`.

### B. Backend Storage, Service & APIs (`WE-1B`)

- **Types & Validation:** Added Exercise Library DTOs in [packages/types/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/types/src/index.ts) and `.strict()` Zod schemas in [packages/validation/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/validation/src/index.ts).
- **S3 Storage ([storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/infra/storage.service.ts)):** Added `headObject` and `copyObject` (`ACL: 'private'`) and configured `requestChecksumCalculation: 'WHEN_REQUIRED'` / `responseChecksumValidation: 'WHEN_REQUIRED'` for S3/MinIO presigned PUT compatibility.
- **Media Storage ([workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts)):**
  - Restricted `createExerciseVideoUploadUrl` to `DRAFT` exercises.
  - Implemented `confirmExerciseVideoUpload` (`QUARANTINED` check -> `HeadObject` size/MIME check -> `CopyObject` to `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` -> `FOR SHARE` parent check + atomic `READY` DB update + `WORKOUT_EXERCISE_MEDIA_READY` audit log -> best-effort quarantine delete).
  - Scoped `createExerciseVideoDownloadUrl` by `(gymId, exerciseId, mediaId)` with `readyOnly` and `publishedExerciseOnly` enforcement.
- **Exercise Service & Controller ([exercises.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/exercises.service.ts), [exercises.controller.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/exercises.controller.ts), [domain-boundaries.module.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/domain-boundaries.module.ts)):**
  - Trainer/Owner endpoints (`/api/v1/workouts/exercises*`): create `DRAFT`, list/search/filter/paginate, detail, update `DRAFT` only (`409` on `PUBLISHED`/`ARCHIVED`), clone to new `DRAFT`, publish, archive, video upload init, media confirm, and video download URL (`GYM_ADMIN` restricted to `READY` media).
  - Member read-only endpoints (`/api/v1/workouts/me/exercises*`, `workout:read_self`): strictly restricted to `PUBLISHED` exercises and `READY` media.
  - All mutations run inside `runWithTenantContext` and write `AuditLog` entries (`WORKOUT_EXERCISE_*`).

### C. Shared UI, Localization & Frontend (`WE-1C`)

- **UI Component:** Created [PortraitExerciseMediaPlayer.tsx](file:///c:/Users/Administrator/Downloads/GYM/packages/ui/src/components/PortraitExerciseVideoPlayer.tsx) (9:16 portrait player) and exported it from [packages/ui/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/ui/src/index.ts).
- **API Client & Localization:** Added Exercise Library methods to [packages/api-client/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/api-client/src/index.ts) and EN/TE strings to [en.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/localization/src/en.ts) and [te.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/localization/src/te.ts).
- **PWA Views & Routes:** Added `/app/trainer/exercises` ([page.tsx](file:///c:/Users/Administrator/Downloads/GYM/apps/member-pwa/src/app/app/trainer/exercises/page.tsx), [TrainerExerciseLibraryView.tsx](file:///c:/Users/Administrator/Downloads/GYM/apps/member-pwa/src/components/TrainerExerciseLibraryView.tsx)), updated `AppShell` navigation in [unified-auth.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/member-pwa/src/lib/unified-auth.ts), and integrated the published Exercise Library + 9:16 player into [MemberWorkoutView.tsx](file:///c:/Users/Administrator/Downloads/GYM/apps/member-pwa/src/components/MemberWorkoutView.tsx).

---

## 2. Verification Results

- **Migrations:** `prisma validate` and `prisma migrate deploy` (`20261219000004_we1a1_exercise_status_enum_expansion`, `20261219000005_we1a2_exercise_backfill_and_triggers`) — **PASS** (exit code `0`).
- **Database Tests:**
  - `@gym/database build` — **PASS**
  - `@gym/database test` (`src/index.spec.ts`) — **PASS** (`1/1`)
  - `@gym/database test:integration` (M1/M2 RLS & auth regression) — **PASS** (`3` files, `19/19`)
  - `we0-workout-foundation.integration.spec.ts` + [we1-exercise-library.integration.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/database/src/we1-exercise-library.integration.spec.ts) (live PostgreSQL immutability + multi-connection `exercise_media` concurrency) — **PASS** (`2` files, `10/10`)
- **API Unit Tests, Typecheck, Lint & Build:**
  - `storage.service.spec.ts` + `workout-storage.service.spec.ts` + [exercises.service.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/exercises.service.spec.ts) — **PASS** (`3` files, `13/13`)
  - `@gym/api typecheck`, `@gym/api lint`, `@gym/api build` — **PASS**
- **Shared Packages & Frontend Build:**
  - `@gym/types`, `@gym/validation`, `@gym/localization` (`build` + `3/3` tests), `@gym/ui`, `@gym/api-client` — **PASS**
  - `@gym/member-pwa` `typecheck`, `lint`, `next build` (18/18 static routes including `/app/trainer/exercises`) — **PASS**
- **Live MinIO S3 Round-Trip (Local Dev MinIO):**
  - Presigned PUT (`200`), `HeadObject` on `quarantine/...` (`17` bytes, `video/mp4`), `CopyObject` to `media/...`, `HeadObject` on `media/...`, Presigned GET (`200`, `bytesMatch: true`), and `DeleteObject` cleanup — **PASS**.
  - **Limitation Observed:** Unsigned GET on local dev MinIO returned `200`, indicating the local MinIO bucket lacks a private/Block-Public-Access policy; staging S3/R2 `Block Public Access` (`403` on unsigned GET) remains an open verification gate before production.
- **Browser Verification:**
  - **NOT VERIFIED** interactively in Chrome (Chrome DevTools remote debugging `list_pages` timed out awaiting browser approval).
- **Milestone Plan Updated:** [WORKOUT_ENGINE_IMPLEMENTATION_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_IMPLEMENTATION_PLAN.md) updated to `WE-1: IMPLEMENTATION AUTHORIZED / IN PROGRESS`.

---

**Next Step:** Independent read-only security audit of WE-1 prior to owner acceptance. `WE-2`–`WE-6` remain **NOT STARTED / NOT AUTHORIZED**.
