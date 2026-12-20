# Workout Engine WE-1 — Readiness Assessment

**Status:** `WE-1 PLANNING REMEDIATION COMPLETE — FINAL INDEPENDENT VERIFICATION REQUIRED — IMPLEMENTATION NOT AUTHORIZED`  
**Date:** `2026-12-19`  
**Predecessor:** `WE-0` (`ACCEPTED` — `2026-12-19`)  
**Audits Remediated:** [WORKOUT_ENGINE_WE1_FINAL_PLAN_AUDIT.md](./WORKOUT_ENGINE_WE1_FINAL_PLAN_AUDIT.md) & [WORKOUT_ENGINE_WE1_FINAL_VERIFICATION_AUDIT.md](./WORKOUT_ENGINE_WE1_FINAL_VERIFICATION_AUDIT.md)

---

## 1. Verified Readiness Summary

| Component                                   | Current Verified State                                                                                                                         | Planned WE-1 Scope                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database Schema (`WE-0`)                    | 9 tables + 8 enums + RLS + triggers deployed & accepted                                                                                        | Two-step forward-only migrations (`WE-1A-1`: `ADD VALUE 'DRAFT'`, `'PUBLISHED'` only; `WE-1A-2`: `ACTIVE -> PUBLISHED` backfill, `@default(DRAFT)`, `exercises` & `exercise_media` immutability triggers with `FOR SHARE`)                                                                                  |
| Storage Abstraction                         | `S3StorageService` + `WorkoutMediaStorageService` (`createExerciseVideoUploadUrl`, `createExerciseVideoDownloadUrl`, presign-failure archival) | Add `headObject` / `copyObject` in `S3StorageService`, `confirmExerciseVideoUpload` promoting to `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` + updating DB `storageKey`, `(gymId, exerciseId, mediaId)` download scoping, and `READY`-only `MEMBER` playback (`WE1-PLAN-LOW-01`, `WE0-INFO-01`) |
| RBAC Matrix                                 | 6-role workout permissions seeded in DB and `@gym/types`                                                                                       | Reuse `workout:read`, `workout:assign`, `workout:read_self`                                                                                                                                                                                                                                                 |
| Audit Logging                               | `tx.auditLog.create` inside `runWithTenantContext` (`action: String`)                                                                          | Add `WORKOUT_EXERCISE_*` audit events                                                                                                                                                                                                                                                                       |
| Frontend (`apps/member-pwa`, `packages/ui`) | `/app/trainer/page.tsx` and `/app/member/workout/page.tsx` exist                                                                               | Build `/app/trainer/exercises`, `PortraitExerciseVideoPlayer` in `@gym/ui`, `@gym/api-client` methods, EN/TE strings                                                                                                                                                                                        |
| Remote S3/R2 Bucket                         | Mocked unit tests only (`WE0-INFO-02` / `WE1-PLAN-INFO-01`)                                                                                    | Open staging verification gate before WE-1 acceptance                                                                                                                                                                                                                                                       |

---

## 2. Remediated Audit Decisions

1. **`WE1-PLAN-MED-01` (REMEDIATED IN DOCS):** Strict `DRAFT -> PUBLISHED -> ARCHIVED` immutability (`PUBLISHED`/`ARCHIVED` immutable via API + PostgreSQL trigger; corrections via clone-to-new-`DRAFT`).
2. **`WE1-PLAN-LOW-01` (REMEDIATED IN DOCS):** `HeadObject` + `CopyObject` promotion to `media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` with DB `storageKey` update, retry-safe `QUARANTINED` handling, and `(gymId, exerciseId, mediaId)` download scoping.
3. **`WE1-PLAN-LOW-02` & `WE1-VERIF-MED-01` (REMEDIATED IN DOCS):** Split `WE-1A` into two sequential migrations (`WE-1A-1` enum expansion; `WE-1A-2` `ACTIVE -> PUBLISHED` backfill, `@default(DRAFT)`, and triggers) to avoid PostgreSQL `SQLSTATE 55P04` inside Prisma transactions.
4. **`WE1-VERIF-LOW-01` (REMEDIATED IN DOCS):** Added `BEFORE INSERT OR UPDATE OR DELETE` trigger on `exercise_media` (`SECURITY INVOKER`, `SET search_path = pg_catalog, public`, `FOR SHARE` on parent `exercises`) locking media mutations to `DRAFT` parent exercises and preventing `PUBLISHED`/`ARCHIVED` media mutations or publication races.
5. **`WE1-PLAN-INFO-01` / `WE1-VERIF-INFO-01` (OPEN ACCEPTANCE GATE):** Staging S3/R2 round-trip remains an explicit open gate prior to `WE-1` acceptance.

---

## 3. Readiness Verdict

- **Technical Foundation:** **READY** (WE-0 accepted with `PASS`).
- **Authorization State:** **`WE-1 PLANNING REMEDIATION COMPLETE — FINAL INDEPENDENT VERIFICATION REQUIRED — IMPLEMENTATION NOT AUTHORIZED`**.
