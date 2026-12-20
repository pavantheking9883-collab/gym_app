# Workout Engine WE-1 — Security & Verification Test Plan

**Status:** `WE-1 PLANNING REMEDIATION COMPLETE — FINAL INDEPENDENT VERIFICATION REQUIRED — IMPLEMENTATION NOT AUTHORIZED`  
**Date:** `2026-12-19`  
**Note:** All tests below are **planned tests only** (not yet implemented or executed).

---

## 1. Unit Tests (`@gym/api` & `@gym/validation`)

- **Zod Strict Validation:** Reject unknown fields (`gymId`, `storageKey`, `status`, `createdBy`), legacy `ACTIVE` status in requests, invalid `mode`/`difficulty`, >100 MB or <=0 byte sizes, non-`.mp4` filenames, non-`video/mp4` MIME types, and self-referencing `alternativeExerciseIds`.
- **Published Exercise Immutability (`WE1-PLAN-MED-01`):**
  - Reject in-place `PATCH` on `PUBLISHED` and `ARCHIVED` exercises (`409 Conflict`).
  - Verify `clone` creates a new `DRAFT` exercise with a new `id` while preserving the original `PUBLISHED` exercise unchanged.
- **Media Storage, Promotion & Scoped Playback (`WE1-PLAN-LOW-01`):**
  - `createExerciseVideoUploadUrl`: server-derived `quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`, `300s` TTL, presign failure archives `QUARANTINED` row without leaking secrets; rejects `PUBLISHED`/`ARCHIVED` exercises.
  - `confirmExerciseVideoUpload`:
    - Unverified upload promotion denial (`HeadObject` missing object, wrong size, wrong `ContentType`).
    - `HeadObject` and `CopyObject` failure handling (`ExerciseMedia` remains `QUARANTINED`, safe error thrown, no secrets leaked).
    - Successful promotion updates DB `storageKey` to `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` and `status` to `READY`.
    - Duplicate confirmation / retry safety (second confirm on `READY` returns `409`/idempotent rejection without re-copying).
  - `createExerciseVideoDownloadUrl(gymId, exerciseId, mediaId, ttl)`:
    - Wrong exercise/media association denial (`mediaId` belongs to a different `exerciseId` in same gym -> `404`).
    - Cross-gym media access denial (`404`).
    - Quarantined media playback denial for `MEMBER` and `GYM_ADMIN`.
    - `DRAFT` / `ARCHIVED` exercise playback denial for `MEMBER`.
    - `TTL` clamped `30s–600s`.
- **RBAC Guard Metadata:** Verify `SUPER_ADMIN` and `STAFF` receive `403` on all endpoints; `GYM_ADMIN` and `MEMBER` receive `403` on create/patch/clone/publish/archive/upload/confirm.

---

## 2. Live PostgreSQL RLS, Migration & Concurrency Tests

- **Two-Step Migration Backfill Correctness (`WE1-VERIF-MED-01`, `WE1-PLAN-LOW-02`):** Verify `WE-1A-1` commits `DRAFT` and `PUBLISHED` enum values cleanly without `SQLSTATE 55P04`, and `WE-1A-2` backfills pre-existing `ACTIVE` rows to `PUBLISHED` without deleting/recreating rows or breaking FKs, sets default to `DRAFT`, and installs both triggers.
- **Published Exercise & ExerciseMedia Immutability Triggers (`WE1-PLAN-MED-01`, `WE1-VERIF-LOW-01`):**
  - `DRAFT` exercise `UPDATE` and `DRAFT` `exercise_media` `INSERT`/`UPDATE`/`DELETE` succeed.
  - `PUBLISHED` exercise in-place `UPDATE` rejected by PostgreSQL trigger; `PUBLISHED -> ARCHIVED` with unchanged metadata/identity succeeds.
  - `ARCHIVED` exercise `UPDATE` rejected.
  - Post-publication `exercise_media` `INSERT`/`UPDATE`/`DELETE` rejected by `exercise_media` trigger.
  - Archived exercise `exercise_media` `INSERT`/`UPDATE`/`DELETE` rejected by `exercise_media` trigger.
  - Cross-tenant `exercise_media` mutation attempts rejected by RLS + composite FKs.
- **Multi-Connection Concurrency Tests (Separate PostgreSQL Connections, Bounded Timeouts):**
  - Media `INSERT` versus exercise publication (`FOR SHARE OF e` serializes cleanly).
  - Media `UPDATE` versus exercise publication.
  - Media `DELETE` versus exercise publication (via `gym_migrator` or trigger test).
  - Media reparenting (`exercise_id` / `gym_id` change) rejected before parent lock.
  - Concurrent `confirmExerciseVideoUpload` calls on the same `QUARANTINED` media row serialize cleanly without double promotion.
  - Concurrent `publish` and `archive` on the same exercise serialize cleanly.
- **Historical Workout Plan, Assignment & Session Integrity (`WE1-PLAN-MED-01`):**
  - Verify `WorkoutPlanExercise` referencing a `PUBLISHED` exercise retains exact original content after cloning & editing a new `DRAFT` version.
  - Verify `MemberWorkoutAssignment` (`planSnapshot`) and completed `WorkoutSession` / `WorkoutSetLog` remain historically reproducible even after the source exercise is archived and replaced by a cloned version.
- **Tenant Isolation:**
  - Cross-gym read/write/clone/publish/archive/media denial; cross-gym `alternativeExerciseIds` rejected.

---

## 3. Staging Remote S3/R2 Round-Trip Gate (`WE0-INFO-02` — Open Gate Before WE-1 Acceptance)

- Configure non-production S3/R2 bucket with `Block Public Access` enabled and verify:
  1. Presigned PUT uploads a real 9:16 `.mp4` to `quarantine/${gymId}/...` (`300s` expiry).
  2. Unsigned public GET returns `403 Access Denied`.
  3. `confirm` verifies via `HeadObject`, promotes via `CopyObject` to `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`, updates DB `storageKey` + `READY`, and removes quarantine object.
  4. Presigned GET streams the `READY` `.mp4` with `30s–600s` TTL.

---

## 4. Browser & E2E Verification (`apps/member-pwa`)

- **Desktop (`1280x800`) & Mobile (`390x844`):**
  - Trainer `/app/trainer/exercises`: create `DRAFT`, upload 9:16 `.mp4`, confirm `READY`, preview in `PortraitExerciseVideoPlayer`, publish, clone to new `DRAFT`, search/filter/paginate, archive.
  - Member: sees only `PUBLISHED` exercises and `READY` media; zero `localStorage`/`sessionStorage` tokens or signed URLs; EN/TE toggle; no horizontal overflow; `sw.js` does not cache authenticated API responses or presigned media URLs.
