# Unified Gym PWA — Workout Engine Implementation Plan

**Status:** `WE-0 ACCEPTED — WE-1 IMPLEMENTATION AUTHORIZED / IN PROGRESS (2026-12-19)`  
**Companion Assessment:** [WORKOUT_ENGINE_READINESS_ASSESSMENT.md](../reports/WORKOUT_ENGINE_READINESS_ASSESSMENT.md)  
**WE-0 Acceptance Record:** [WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md](./WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md)  
**WE-1 Planning Package:** [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](./WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md) | [WORKOUT_ENGINE_WE1_API_CONTRACT.md](./WORKOUT_ENGINE_WE1_API_CONTRACT.md) | [WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md](./WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md) | [WORKOUT_ENGINE_WE1_READINESS_ASSESSMENT.md](../reports/WORKOUT_ENGINE_WE1_READINESS_ASSESSMENT.md)  
**Sequence:** `WE-0` (`ACCEPTED`) → `WE-1` (`IMPLEMENTATION AUTHORIZED / IN PROGRESS`) → `WE-2` → `WE-3` → `WE-4` → `WE-5` → `WE-6`

---

## Milestone Status

| Milestone       | Status                                                       | Authorization        | Reference                                                                                    |
| --------------- | ------------------------------------------------------------ | -------------------- | -------------------------------------------------------------------------------------------- |
| `WE-0`          | **`ACCEPTED`** (`2026-12-19`)                                | Completed            | [WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md](./WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md)         |
| `WE-1`          | **`IMPLEMENTATION AUTHORIZED / IN PROGRESS`** (`2026-12-19`) | Authorized           | [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](./WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md) |
| `WE-2` – `WE-6` | **`NOT STARTED`**                                            | **`NOT AUTHORIZED`** | —                                                                                            |

---

## WE-0: Database, RBAC & Storage Foundation (`ACCEPTED` — `2026-12-19`)

- **Scope:** Add workout Prisma models (`Exercise`, `WorkoutPlan`, `WorkoutPlanDay`, `WorkoutPlanExercise`, `MemberWorkoutAssignment`, `WorkoutSession`, `WorkoutSetLog`, `MemberPersonalRecord`), forward-only PostgreSQL migration with `ENABLE` + `FORCE ROW LEVEL SECURITY` and composite `(gymId, id)` FKs, `S3StorageService` module wiring, and owner-approved `workout:write_self` permission seed.
- **Dependencies:** Owner approval on `DEC-WE-01` (`workout:write_self` + `GYM_ADMIN` scope).
- **Backend APIs:** `WorkoutModule` registration in `DomainBoundariesModule` (no public workout endpoints yet).
- **Frontend Routes/Components:** None.
- **Permissions & Security:** Strict tenant isolation via `runWithTenantContext` and `gym_app` RLS policies; no `SUPER_ADMIN` cross-tenant bypass.
- **Tests:** Prisma schema validation, RLS isolation tests (`gymA` vs `gymB`), permission seed verification.
- **Acceptance Criteria:** Migration applies cleanly; RLS blocks cross-tenant reads/writes; existing tests pass.
- **Exclusions:** No UI, no Nutrition/Diet Engine, no wearables.

---

## WE-1: Exercise Library (Trainer + Media) (`IMPLEMENTATION AUTHORIZED / IN PROGRESS` — `2026-12-19`)

- **Scope:** Gym-scoped Exercise Library CRUD + archive, search/category/muscle/equipment/difficulty filters, instructions, posture, common mistakes, safety notes, alternative exercises, and 9:16 trainer-provided `.mp4` presigned upload/playback via `S3StorageService`.
- **Dependencies:** `WE-0`, configured S3/R2 env vars for video tests.
- **Database Changes:** Two-step forward-only `WE-1A-1` (`ExerciseStatus` enum expansion) + `WE-1A-2` (`ACTIVE -> PUBLISHED` backfill, `@default(DRAFT)`, `exercises` & `exercise_media` immutability triggers).
- **Backend APIs:** `POST/GET/PATCH /api/v1/workouts/exercises`, `POST /api/v1/workouts/exercises/:id/archive`, `POST /api/v1/workouts/exercises/:id/video-upload-url`, `GET /api/v1/workouts/exercises/:id/video-url`.
- **Frontend Routes/Components:** `/app/trainer/exercises` in `apps/member-pwa` (reusing `PortraitExerciseVideoPlayer` from `@gym/ui`), EN/TE localization.
- **Permissions & Security:** `JwtAuthGuard`, `MfaGuard('FULL')`, `PermissionsGuard` (`workout:read`, `workout:assign`); tenant quarantine prefix `quarantine/${gymId}/`; audit logs on create/edit/archive; no external unverified video URLs.
- **Tests:** Unit, RLS integration, MIME/size/prefix validation, presigned URL TTL tests.
- **Acceptance Criteria:** Trainers/Owners can create, edit, archive, search, and preview 9:16 exercises; cross-tenant access blocked.
- **Exclusions:** No workout plan builder or member logging.

---

## WE-2: Workout Plan Builder

- **Scope:** Trainers create/edit/publish/archive multi-day weekly workout plans (`STRENGTH` / `RECOVERY`), exercise ordering, sets, reps, target weight, rest duration, exercise notes, goals/levels, and immutable plan version snapshots upon publish.
- **Dependencies:** `WE-1`.
- **Database Changes:** None beyond `WE-0`/`WE-1`.
- **Backend APIs:** `POST/GET/PATCH /api/v1/workouts/plans`, `POST /api/v1/workouts/plans/:id/publish`, `POST /api/v1/workouts/plans/:id/archive`.
- **Frontend Routes/Components:** `/app/trainer/plans` in `apps/member-pwa` (reusing `WorkoutProgramCard`, `ExerciseListCard`).
- **Permissions & Security:** `workout:read` / `workout:assign`; published plan mutations create a new version or prevent retroactive alteration of assigned historical plans; audit logs on publish/archive.
- **Tests:** Plan lifecycle tests (`DRAFT -> PUBLISHED -> ARCHIVED`), snapshot immutability tests, authorization tests.
- **Acceptance Criteria:** Published plans preserve historical integrity; trainers cannot reference exercises from another gym.
- **Exclusions:** No member assignment or member workout logging.

---

## WE-3: Trainer Assignment

- **Scope:** Assign published workout plans to assigned members with start/end dates, reassignment/plan-change handling, assignment history, and trainer-assigned member progress view.
- **Dependencies:** `WE-2` and existing `TrainerAssignment` (`apps/api/src/modules/members/trainer-assignments.service.ts`).
- **Database Changes:** None beyond `WE-0`/`WE-1`.
- **Backend APIs:** `POST /api/v1/workouts/assignments` (`workout:assign`), `GET /api/v1/workouts/members/:memberId/assignments` (`workout:read` + active `TrainerAssignment` check for `TRAINER`), `PATCH /api/v1/workouts/assignments/:id/end`.
- **Frontend Routes/Components:** `/app/trainer` (assigned members list) & `/app/trainer/assignments` in `apps/member-pwa`.
- **Permissions & Security:** `TRAINER` strictly scoped to members with an active `TrainerAssignment`; `MEMBER` cannot access other members' assignments; audit logs on assign/reassign/end.
- **Tests:** Cross-trainer denial tests, unassigned-member denial tests, overlapping-assignment handling tests.
- **Acceptance Criteria:** Trainers only see/assign their assigned members; assignment history preserved.
- **Exclusions:** No `apps/trainer-portal` retirement; no member workout execution UI.

---

## WE-4: Member Workout Experience

- **Scope:** Member Today's Workout, Weekly Schedule, 9:16 exercise video playback, sets/reps/weight entry, client rest timer, start/pause/resume/skip/complete actions, exercise completion status, workout completion summary, and feedback/difficulty reporting.
- **Dependencies:** `WE-3` (and `P2-A`/`P2-B`/`P2-C` accepted baseline).
- **Database Changes:** None beyond `WE-0`/`WE-1`.
- **Backend APIs:** `GET /api/v1/workouts/me/schedule` (`workout:read_self`), `POST /api/v1/workouts/me/sessions` (`workout:write_self`), `PATCH /api/v1/workouts/me/sessions/:id` (`workout:write_self`), `POST /api/v1/workouts/me/sessions/:id/complete` (`workout:write_self`, idempotent via `idempotencyKey`).
- **Frontend Routes/Components:** `/app/member/workout` (replacing `Not yet available` once live) + `/app/member` Today's Workout card in `apps/member-pwa`, EN/TE localization.
- **Permissions & Security:** `workout:read_self` / `workout:write_self`; server-authoritative `Asia/Kolkata` `workoutDate`; atomic transaction with `idempotencyKey` preventing duplicate completions; M2-C2 consent restrictions preserved; no `localStorage` auth secrets.
- **Tests:** Idempotent completion tests, concurrent session lock tests, offline retry simulation, `401` cleanup, Playwright mobile/desktop E2E.
- **Acceptance Criteria:** Members complete assigned workouts idempotently on mobile/desktop without duplicate records or fake data.
- **Exclusions:** No wearables, no Nutrition Engine, no WebSockets.

---

## WE-5: History, Progress & Personal Records

- **Scope:** Member workout history, exercise-level personal records (`MemberPersonalRecord`), completion streaks/summaries, and trainer view of assigned member workout progress.
- **Dependencies:** `WE-4`.
- **Database Changes:** None beyond `WE-0`/`WE-1`.
- **Backend APIs:** `GET /api/v1/workouts/me/history`, `GET /api/v1/workouts/me/records` (`workout:read_self`), `GET /api/v1/workouts/members/:memberId/progress` (`workout:read` + `TrainerAssignment` scope).
- **Frontend Routes/Components:** `/app/member/workout/history` (or history section on `/app/member/workout`) + `/app/member` Today's Workout/Progress summary + `/app/trainer/members/:memberId` progress view.
- **Permissions & Security:** Historical records remain immutable if plans are later archived/updated; strict tenant + trainer-assignment scoping.
- **Tests:** PR calculation atomicity tests, historical plan-archive preservation tests, cross-tenant/cross-trainer denial tests.
- **Acceptance Criteria:** Real history and PRs render accurately in EN/TE with distinct loading/empty/error states.
- **Exclusions:** No medical/injury diagnosis logic.

---

## WE-6: Integration Testing & Independent Security Audit

- **Scope:** End-to-end PostgreSQL/Redis integration suite, Playwright desktop (`1280x800`) and mobile (`390x844`) verification for Trainer & Member flows, EN/TE localization & accessibility checks, `sw.js` cache-exclusion verification, and strict read-only independent security audit.
- **Dependencies:** `WE-0` through `WE-5`.
- **Acceptance Criteria:** `0` `CRITICAL`/`HIGH`/`MEDIUM` findings in independent read-only security audit; all automated and E2E checks pass; owner acceptance gate.
