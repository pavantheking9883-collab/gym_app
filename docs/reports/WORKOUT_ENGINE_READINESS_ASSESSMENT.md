# Unified Gym PWA — Workout Engine Readiness Assessment

**Assessment Date:** `2026-12-19`  
**Status:** `ASSESSMENT COMPLETE — NOT AUTHORIZED FOR IMPLEMENTATION`  
**Scope:** Trainer-Managed Workout System inside the Unified Gym PWA (`apps/member-pwa` + `apps/api` + `packages/*`)

---

## 1. Readiness Verdict

**`FOUNDATION READY FOR MILESTONE PLANNING — WORKOUT DOMAIN BACKEND & SCHEMA NOT YET IMPLEMENTED`**

The platform already has the modular monolith (`NestJS` + `PostgreSQL` RLS + `Redis`/`BullMQ`), `S3StorageService` (`video/mp4` presigned upload/download with tenant quarantine), `TrainerProfile`/`TrainerAssignment` APIs, `workout:read`, `workout:assign`, `workout:read_self` RBAC permissions, and `@gym/ui` workout primitives (`WorkoutProgramCard`, `ExerciseListCard`, `PortraitExerciseVideoPlayer`). However, **zero** workout database models, workout API controllers/services, member workout-logging permissions, or live workout UI integrations exist yet.

---

## 2. Verified Existing Capabilities (Repository Evidence)

| Area                              | Verified Artifact & Path                                                                                                                         | Current State                                                                                                                                                                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Workout Mode & Permissions**    | `packages/types/src/index.ts` (lines 23–25, 78–145, 168–170)                                                                                     | Defines `WorkoutMode = 'STRENGTH' \| 'RECOVERY'`, `workout:read` (`GYM_OWNER`, `GYM_ADMIN`, `TRAINER`), `workout:assign` (`GYM_OWNER`, `TRAINER`), `workout:read_self` (`MEMBER`).                                                                                            |
| **Trainer Assignment Foundation** | `apps/api/src/modules/members/trainers.controller.ts`, `trainer-assignments.service.ts`, `schema.prisma` (`TrainerProfile`, `TrainerAssignment`) | `GET /api/v1/trainers` (`trainer:read`), `GET /api/v1/trainers/me/members` (`member:read_assigned`), `POST /api/v1/members/:id/trainer-assignments` (`trainer:assign`), `DELETE ...` (`trainer:assign`). Enforces one active trainer per member.                              |
| **UI Primitives**                 | `packages/ui/src/components/IronPulsePrimitives.tsx`                                                                                             | Exports `WorkoutProgramCard`, `ExerciseListCard`, `PortraitExerciseVideoPlayer` (`PortraitExerciseDetail` supporting 9:16 portrait video), `ProgressRing`, `AthleticButton`, `MobileBottomSheet`.                                                                             |
| **Unified PWA Shells & Routes**   | `apps/member-pwa/src/app/app/member/workout/page.tsx`, `apps/member-pwa/src/app/app/trainer/page.tsx`                                            | `/app/member/workout` renders `Not yet available` (P2-A policy); `/app/trainer` is a Phase 1 shell; `apps/trainer-portal` has `TrainerAssignedMembersWorkspace.tsx`.                                                                                                          |
| **Object Storage & Validation**   | `apps/api/src/infra/storage.service.ts`, `packages/validation/src/index.ts` (`workoutModeSchema`, `uploadMetadataSchema`)                        | `S3StorageService` (`MediaStorageProvider`) supports `video/mp4` (`.mp4`, max `100 MB`, `ACL: 'private'`), tenant quarantine prefix `quarantine/${gymId}/`, `300s` presigned PUT, and `30s–600s` (default `180s`) presigned GET. Not yet wired into `DomainBoundariesModule`. |
| **Worker Infrastructure**         | `apps/worker/src/main.ts`, `queue-conventions.ts`                                                                                                | BullMQ worker infrastructure operational for Redis epoch reconciliation.                                                                                                                                                                                                      |

---

## 3. Missing Capabilities (By Product Area)

- **Database (`packages/database/prisma/schema.prisma`):** Zero workout tables exist (`Exercise`, `WorkoutPlan`, `WorkoutPlanDay`, `WorkoutPlanExercise`, `MemberWorkoutAssignment`, `WorkoutSession`, `WorkoutSetLog`, `PersonalRecord`, `ExerciseMediaAsset`).
- **Backend APIs (`apps/api/src/modules/`):** Zero workout controllers/services exist for Exercise Library CRUD, 9:16 video upload/playback orchestration, Workout Plan Builder, Plan Assignment to members, Member Today's Workout / Weekly Schedule, Set/Rep/Weight logging, Idempotent Workout Completion, History, or Personal Records.
- **RBAC Permissions (`packages/types` + DB seed):** Missing member self-logging permission (e.g., `workout:write_self` or `workout:log_self`) and exercise/plan management distinction if needed beyond `workout:assign`/`workout:read`.
- **Frontend (`apps/member-pwa`):** Trainer workspace inside Unified PWA (`/app/trainer/*`) is not migrated yet; `/app/member/workout` currently renders `Not yet available` (`MemberWorkoutView.tsx`) with zero live API wiring.

---

## 4. Proposed Architecture (Modular Monolith Preserved)

1. **Reusable Models & Services:**
   - Reuse `Gym`, `Branch`, `User`, `MemberProfile`, `TrainerProfile`, `TrainerAssignment` (for trainer-scope enforcement), and `AuditLog`.
   - Reuse `S3StorageService` (`quarantine/{gymId}/exercises/{exerciseId}/...` upload -> verified promotion or tenant-scoped key -> short-lived `createPresignedDownloadUrl` for 9:16 `PortraitExerciseVideoPlayer`).
2. **New Tenant-Scoped Models Required (with Composite `(gymId, id)` Keys & `ENABLE` + `FORCE ROW LEVEL SECURITY`):**
   - `Exercise` (gym-scoped + optional archived/soft-delete, mode `STRENGTH|RECOVERY`, muscle groups, equipment, difficulty, instructions, posture, common mistakes, safety notes, alternative exercise IDs, `videoObjectKey`, `videoMimeType`).
   - `WorkoutPlan` + `WorkoutPlanDay` + `WorkoutPlanExercise` (draft/published/archived lifecycle, version/snapshot preservation so historical assignments remain immutable when a trainer edits a plan).
   - `MemberWorkoutAssignment` (composite FK to `MemberProfile`, `WorkoutPlan`, `TrainerProfile` + `startDate`, `endDate`, `status`, history).
   - `WorkoutSession` + `WorkoutSetLog` (tenant-scoped, `idempotencyKey` unique on `(gymId, memberId, idempotencyKey)` for offline/unreliable mobile retries, `workoutDate` in `Asia/Kolkata`, `IN_PROGRESS|COMPLETED|PAUSED|SKIPPED` status, feedback/RPE).
   - `MemberPersonalRecord` (derived/updated atomically on workout completion).
3. **Authorization & Tenant Boundaries:**
   - `TRAINER` can only assign/view workouts for members with an active `TrainerAssignment` (`trainerId === currentTrainer.id` under `runWithTenantContext`).
   - `GYM_OWNER` (and `GYM_ADMIN` if granted `workout:assign` by owner decision) can manage gym-wide trainer assignments; `MEMBER` can read/log only their own (`member:read_self` / `workout:read_self` + new `workout:write_self`).
   - Audit logs required for exercise archive, plan publish/archive, and workout assignment/reassignment.
4. **Workers & WebSockets:**
   - **BullMQ (`apps/worker`):** Not required for core CRUD (`WE-0`–`WE-4`); optional async job for verifying/promoting uploaded `.mp4` quarantine objects or sending Web Push rest-timer alerts.
   - **WebSockets:** **Not required** and explicitly deferred (REST + idempotent client sync handles intermittent gym connectivity cleanly).

---

## 5. Dependencies & Blockers

1. **Permission Gap (`DEC-WE-01`):** Owner approval required to add `workout:write_self` (for `MEMBER` workout session/set logging) and confirm whether `GYM_ADMIN` remains read-only (`workout:read`) or receives `workout:assign`.
2. **M2-C2 Consent Gate:** `ONBOARDING` members who have not completed mandatory M2-C2 consents must not bypass activation gating to access full active member features unless separately authorized.
3. **Unified PWA Trainer Migration (`apps/member-pwa/src/app/app/trainer/*`):** Trainer workout UI (`Exercise Library`, `Plan Builder`, `Assigned Members`, `Assignment`, `Progress`) requires expanding `/app/trainer` inside `apps/member-pwa` without breaking `apps/trainer-portal` during transition.
4. **S3/R2 Environment Readiness:** `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_ENDPOINT`, and `S3_REGION` must be configured in environments using `S3StorageService` for 9:16 trainer-provided `.mp4` videos.

---

## 6. Recommended Implementation Order

Execute sequentially via **`WE-0` -> `WE-1` -> `WE-2` -> `WE-3` -> `WE-4` -> `WE-5` -> `WE-6`** (detailed in [WORKOUT_ENGINE_IMPLEMENTATION_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_IMPLEMENTATION_PLAN.md)).
