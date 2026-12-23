# Workout Engine WE-2 — Implementation Report

**Date:** 2026-12-23  
**Status:** `IMPLEMENTED — PENDING INDEPENDENT AUDIT & LIVE DB MIGRATION VERIFICATION`  
**Accepted:** `NO` (This report is an implementation summary, not an independent security audit or owner acceptance.)

---

## 1. Summary of Implemented Features

Built the Workout Engine WE-2 **Workout Schedule Planner & Plan Builder** across the monorepo (`@gym/database`, `@gym/types`, `@gym/validation`, `@gym/api-client`, `@gym/api`, and `@gym/member-pwa`):

- **Workout Plan Builder** (reuses existing WE-0/WE-1 `workout_plans`, `workout_plan_days`, `workout_plan_exercises`):
  - Create `DRAFT` plans using only `PUBLISHED` WE-1 exercises from the same gym.
  - Supports `STRENGTH` and `RECOVERY` modes.
  - Edit `DRAFT` plans; publish (`DRAFT → PUBLISHED`); archive (`PUBLISHED → ARCHIVED`).
- **Single & Combination Workout Scheduling:**
  - `SINGLE`: requires exactly 1 published workout plan component.
  - `COMBINATION`: requires ≥ 2 distinct published workout plan components, preserving component order and per-component duration (total duration computed server-side).
  - Immutable `plan_snapshot` JSONB captured on both `workout_schedules` and `workout_schedule_components`.
- **Recurrence Support:**
  - `NONE`, `DAILY`, `WEEKLY` (selected weekdays), `MONTHLY` (month-end clamping, e.g. Jan 31 → Feb 28 → Mar 31).
  - Bounded occurrence generation (max 60 occurrences), Asia/Kolkata date math, linked by `recurrence_group_id`.
- **Day / Week / Month Calendar (`Asia/Kolkata`):**
  - Day view, Monday–Sunday Week view, Month view with `countsByDate`.
  - Prev / Today / Next navigation and server-side filtering (`scheduleType`, `mode`, `status`, `trainerId`, `memberId`).
- **Schedule Management & Audit Trail:**
  - Update upcoming `SCHEDULED` workouts (rejects `COMPLETED`/`CANCELLED`).
  - Cancel upcoming schedules with required `cancellationReason`.
  - Appends `WorkoutScheduleHistory` rows and `AuditLog` entries on create, update, and cancel.

---

## 2. Models Reused vs New Models & Migration

### Reused WE-0 / WE-1 Models (No Duplication)
- `Exercise`, `ExerciseMedia`
- `WorkoutPlan`, `WorkoutPlanDay`, `WorkoutPlanExercise`
- `MemberWorkoutAssignment`, `WorkoutSession`, `WorkoutSetLog`, `MemberPersonalRecord`

### New WE-2 Enums & Models
- **Enums:** `WorkoutScheduleType`, `WorkoutScheduleStatus`, `WorkoutRecurrenceFrequency`
- **Tables:**
  - `workout_schedules`
  - `workout_schedule_components`
  - `workout_schedule_members`
  - `workout_schedule_history`
- **Migration:** `packages/database/prisma/migrations/20261223000001_we2_workout_schedules/migration.sql`
  - Composite tenant foreign keys (`(gym_id, ...)`).
  - `CHECK` constraints for `duration_minutes`, `start_time` (`HH:mm`), `ordering`, `plan_version`, `recurrence_count`.
  - `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` + tenant isolation policies on all 4 tables.
  - Least-privilege `gym_app` grants (no `DELETE` on `workout_schedules` or `workout_schedule_history`).

---

## 3. API Endpoints (`apps/api/src/modules/workouts/workout-schedules.controller.ts`)

All endpoints enforce `JwtAuthGuard`, `MfaGuard` (`FULL`), `PermissionsGuard`, strict Zod DTO validation, and `runWithTenantContext`.

| Method | Route | Permission |
|---|---|---|
| `GET` | `/api/v1/workouts/plans` | `workout:read` |
| `POST` | `/api/v1/workouts/plans` | `workout:assign` |
| `GET` | `/api/v1/workouts/plans/:planId` | `workout:read` |
| `PATCH` | `/api/v1/workouts/plans/:planId` | `workout:assign` |
| `POST` | `/api/v1/workouts/plans/:planId/publish` | `workout:assign` |
| `POST` | `/api/v1/workouts/plans/:planId/archive` | `workout:assign` |
| `GET` | `/api/v1/workouts/schedules` | `workout:read` |
| `POST` | `/api/v1/workouts/schedules` | `workout:assign` |
| `GET` | `/api/v1/workouts/schedules/:scheduleId` | `workout:read` |
| `PATCH` | `/api/v1/workouts/schedules/:scheduleId` | `workout:assign` |
| `POST` | `/api/v1/workouts/schedules/:scheduleId/cancel` | `workout:assign` |
| `GET` | `/api/v1/workouts/calendar?view=day\|week\|month` | `workout:read` |
| `GET` | `/api/v1/workouts/me/schedule` | `workout:read` |
| `GET` | `/api/v1/workouts/me/upcoming` | `workout:read` |
| `GET` | `/api/v1/workouts/me/history` | `workout:read` |
| `GET` | `/api/v1/workouts/trainer/schedule` | `workout:assign` |
| `GET` | `/api/v1/workouts/trainer/members` | `workout:assign` |

---

## 4. UI Routes (`apps/member-pwa`)

All 5 routes are API-driven via `GymApiClient` (no fabricated preview records):

- `/app/trainer/workout-schedule`
- `/app/trainer/workout-plans`
- `/app/member/workout-schedule`
- `/app/admin/workout-schedule`
- `/app/owner/workout-schedule`

Shared components:
- `apps/member-pwa/src/components/WorkoutSchedulePlannerWorkspace.tsx`
- `apps/member-pwa/src/components/WorkoutPlanBuilderWorkspace.tsx`

---

## 5. Verification Evidence

### Executed & Passed
- `@gym/database`: `prisma validate` PASS, `prisma generate` PASS.
- `@gym/types`: `tsc -p tsconfig.json` PASS (0 errors).
- `@gym/validation`: `tsc -p tsconfig.json` PASS (0 errors).
- `@gym/api-client`: `tsc -p tsconfig.json` PASS (0 errors).
- `@gym/api`: `tsc --noEmit` PASS (0 errors), Vitest unit tests **`19/19` files (`83/83` tests) PASS** (including new `workout-schedules.service.spec.ts` `4/4` tests).
- `@gym/member-pwa`: `tsc --noEmit` PASS (0 errors), Vitest unit tests **`4/4` files (`26/26` tests) PASS**, `next build` **`34/34` static pages PASS**.

### NOT VERIFIED in This Session
- **Live PostgreSQL migration apply & integration tests:** `20261223000001_we2_workout_schedules` has **not** yet been applied to the remote Neon database or executed against a live PostgreSQL RLS / concurrency test suite.
- **Background notification delivery:** Notification outbox / push delivery for workout assigned, rescheduled, cancelled, and reminder events is pending notification engine integration.

---

## 6. Known Limitations & Remaining Risks

1. **Migration deployment required:** Apply `20261223000001_we2_workout_schedules` before using `/api/v1/workouts/schedules` and `/api/v1/workouts/calendar` in staging/production.
2. **Schedule edit/member replacement:** `updateSchedule` checks trainer ownership for existing schedules, but does not yet re-validate newly passed `memberIds` against `trainer_assignments` inside the `PATCH` path (must be tightened during independent security audit / remediation before production release).
3. **Member workout session completion linking:** Start/Complete Workout actions linking `workout_schedule_members.workout_session_id` to `workout_sessions` belong to WE-4 session execution and are not yet wired.
4. **Notification dispatch:** Schedule events write `audit_logs` and `workout_schedule_history`, but outbound push/email notifications are not dispatched yet.
5. **Independent security audit required:** WE-2 must not be marked accepted until an independent read-only security audit and live PostgreSQL RLS/concurrency tests pass.
