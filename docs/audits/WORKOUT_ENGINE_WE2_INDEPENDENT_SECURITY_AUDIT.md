# Workout Engine WE-2 — Independent Read-Only Security & Architecture Audit

**Audit Date:** 2026-12-23  
**Audit Mode:** Strictly READ-ONLY (no source, schema, migration, test, config, or Git mutations performed)  
**Target:** Workout Engine WE-2 — Workout Schedule Planner & Backend Integration  
**Executive Verdict:** **`FAIL`** (3 `HIGH`, 3 `MEDIUM`, 3 `LOW`, 2 `INFO` — blocking authorization defects must be remediated before live deployment or WE-2 acceptance)  
**Acceptance Status:** **NOT ACCEPTED**

---

## 1. Scope & Files Inspected

- `packages/database/prisma/schema.prisma` (WE-2 enums & 4 new models + existing WE-0/WE-1 relations)
- `packages/database/prisma/migrations/20261223000001_we2_workout_schedules/migration.sql`
- `packages/types/src/index.ts` (WE-2 DTOs)
- `packages/validation/src/index.ts` (WE-2 Zod schemas)
- `packages/api-client/src/index.ts` (WE-2 client methods)
- `apps/api/src/modules/workouts/workout-schedules.service.ts`
- `apps/api/src/modules/workouts/workout-schedules.controller.ts`
- `apps/api/src/modules/workouts/workout-schedules.service.spec.ts`
- `apps/api/src/modules/domain-boundaries.module.ts`
- `apps/member-pwa/src/components/WorkoutSchedulePlannerWorkspace.tsx`
- `apps/member-pwa/src/components/WorkoutPlanBuilderWorkspace.tsx`
- `apps/member-pwa/src/app/app/{trainer/workout-schedule,trainer/workout-plans,member/workout-schedule,admin/workout-schedule,owner/workout-schedule}/page.tsx`
- `docs/audits/WORKOUT_ENGINE_WE2_IMPLEMENTATION_REPORT.md` (treated as unverified claim)

---

## 2. Verification Status & Commands

| Check | Status | Evidence |
|---|---|---|
| Static migration & RLS SQL inspection | **VERIFIED** | `migration.sql` lines 1–158 inspected directly |
| Raw SQL usage check (`$queryRaw` / `$executeRaw`) | **VERIFIED** | Zero matches in `workout-schedules.service.ts` |
| Prisma schema validation (`prisma validate`) | **VERIFIED** | Passed in prior step (no edits since) |
| TypeScript & unit tests (`workout-schedules.service.spec.ts`) | **VERIFIED** | `19/19` API test files (`83/83` tests), `4/4` PWA test files (`26/26` tests), `34/34` static Next.js pages |
| Live PostgreSQL migration apply (`20261223000001_we2_workout_schedules`) | **NOT VERIFIED** | Not deployed; remote DB unreachable via local DNS |
| Live PostgreSQL RLS / `FORCE RLS` / `gym_app` `NOBYPASSRLS` proof | **NOT VERIFIED** | Requires live PostgreSQL execution |
| Live multi-connection concurrency testing | **NOT VERIFIED** | Requires live PostgreSQL execution |
| Live end-to-end API RBAC integration tests for WE-2 | **NOT VERIFIED** | Only pure helper/schema unit tests exist (`workout-schedules.service.spec.ts`) |

---

## 3. RLS & Tenant-Isolation Matrix (Static SQL Inspection)

| Table | `ENABLE RLS` | `FORCE RLS` | Tenant Policy (`current_setting`) | Composite Tenant FKs | `gym_app` Grants | Status |
|---|---|---|---|---|---|---|
| `workout_schedules` | YES (L125) | YES (L126) | `gym_id = NULLIF(current_setting('app.current_gym_id', true), '')::uuid` (L127–129) | `trainer_profiles`, `workout_plans` (L104–107) | `SELECT, INSERT, UPDATE` (no `DELETE`) (L153) | **VERIFIED (static) / NOT VERIFIED (live DB)** |
| `workout_schedule_components` | YES (L131) | YES (L132) | Same tenant isolation policy (L133–135) | `workout_schedules`, `workout_plans` (L109–112) | `SELECT, INSERT` (L154) | **VERIFIED (static) / NOT VERIFIED (live DB)** |
| `workout_schedule_members` | YES (L137) | YES (L138) | Same tenant isolation policy (L139–141) | `workout_schedules`, `member_profiles`, `workout_sessions` (L114–118) | `SELECT, INSERT, UPDATE, DELETE` (L155) | **VERIFIED (static) / NOT VERIFIED (live DB)** |
| `workout_schedule_history` | YES (L143) | YES (L144) | Same tenant isolation policy (L145–147) | `workout_schedules` (L120–122) | `SELECT, INSERT` (append-only, no `UPDATE`/`DELETE`) (L156) | **VERIFIED (static) / NOT VERIFIED (live DB)** |

**Database Integrity Gap:** No `BEFORE UPDATE` immutability trigger prevents `gym_app` from mutating `plan_snapshot`, `scheduled_date`, or `status` on `COMPLETED` `workout_schedules` rows (see `WE2-MED-03`).

---

## 4. Role & Endpoint Authorization Matrix

All endpoints enforce `JwtAuthGuard`, `MfaGuard` (`FULL`), and `PermissionsGuard` (`workout-schedules.controller.ts:42–43`).

| Endpoint | Required Permission | `SUPER_ADMIN` | `GYM_OWNER` / `GYM_ADMIN` | `TRAINER` | `STAFF` | `MEMBER` | Audit Verdict |
|---|---|---|---|---|---|---|---|
| `GET /workouts/plans` | `workout:read` | Blocked (no gym perms) | Full gym | Full gym | Per matrix | **FAIL (`WE2-HIGH-03`)** — can view `DRAFT`/`ARCHIVED` plans | **FAIL** |
| `GET /workouts/plans/:planId` | `workout:read` | Blocked | Full gym | Full gym | Per matrix | **FAIL (`WE2-HIGH-03`)** — can view `DRAFT`/`ARCHIVED` plans | **FAIL** |
| `POST /workouts/plans` | `workout:assign` | Blocked | Allowed | Allowed | Denied | Denied | **VERIFIED (static)** |
| `PATCH /workouts/plans/:planId` | `workout:assign` | Blocked | Draft only | Draft only | Denied | Denied | **VERIFIED (static)** |
| `POST /workouts/plans/:planId/publish` | `workout:assign` | Blocked | Allowed | Allowed | Denied | Denied | **VERIFIED (static)** |
| `POST /workouts/plans/:planId/archive` | `workout:assign` | Blocked | Allowed | Allowed | Denied | Denied | **VERIFIED (static)** |
| `POST /workouts/schedules` | `workout:assign` | Blocked | Full gym | Self + assigned members only | Denied | Denied | **PARTIALLY VERIFIED** (lacks idempotency key `WE2-LOW-03`) |
| `GET /workouts/schedules/:id` | `workout:read` | Blocked | Full gym | **FAIL (`WE2-HIGH-02`)** | **FAIL (`WE2-HIGH-02`)** | **FAIL (`WE2-HIGH-02`)** | **FAIL** |
| `PATCH /workouts/schedules/:id` | `workout:assign` | Blocked | Missing trainer check (`WE2-HIGH-01`) | **FAIL (`WE2-HIGH-01`)** — can assign unassigned members | Denied | Denied | **FAIL** |
| `POST /workouts/schedules/:id/cancel` | `workout:assign` | Blocked | Full gym | Own schedules only | Denied | Denied | **PARTIALLY VERIFIED** (no `FOR UPDATE` lock `WE2-MED-02`) |
| `GET /workouts/calendar` | `workout:read` | Blocked | Full gym | Own schedules | Unscoped if `workout:read` | **LOW (`WE2-LOW-01`)** — sees peer member list in group schedules | **PARTIALLY VERIFIED** |
| `GET /workouts/trainer/members` | `workout:assign` | Blocked | All gym members | Active assigned only | Denied | Denied | **VERIFIED (static)** |

---

## 5. Findings

### `WE2-HIGH-01` — Missing Member Assignment & Trainer Revalidation in `updateSchedule`
- **Severity:** **HIGH**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:1036–1060`
- **Vulnerable Behavior:**
  1. When `input.memberIds` is provided to `PATCH /api/v1/workouts/schedules/:scheduleId`, the service deletes existing rows and inserts the requested `memberIds` without verifying that the members exist, are non-deleted, or are actively assigned to the trainer (`trainer_assignments.is_active = true`).
  2. When an admin passes `input.trainerId`, the service does not pre-validate that the trainer exists in the gym with `deletedAt: null` (relies on FK constraint error → HTTP 500 instead of 400/404).
- **Exploit Scenario:** A `TRAINER` creates a valid schedule for one assigned member, then calls `PATCH /api/v1/workouts/schedules/:id` with `{ memberIds: [unassignedMemberId] }` to assign workouts to any unassigned member in the same gym. (Cross-gym IDs are blocked by PostgreSQL composite FK + RLS.)
- **Affected Roles:** `TRAINER` (privilege/scope bypass), `MEMBER` (unauthorized assignment target), `GYM_ADMIN`/`GYM_OWNER`.
- **Recommended Remediation:** Reuse the exact same member existence + `deletedAt: null` + active `trainerAssignment` validation helper from `createSchedule` (lines 687–711), and validate `input.trainerId` against `trainerProfile` (`deletedAt: null`).

### `WE2-HIGH-02` — Missing Object-Level Authorization (IDOR) in `getSchedule`
- **Severity:** **HIGH**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:988–1002`
- **Vulnerable Behavior:** `GET /api/v1/workouts/schedules/:scheduleId` checks only `gymId` and `workout:read` permission; it performs no ownership check for `MEMBER` (must be in `workout_schedule_members`) or `TRAINER` (must match `trainer.userId`).
- **Exploit Scenario:** Any authenticated `MEMBER` or unassigned `TRAINER` in the same gym who obtains a `scheduleId` can read another member's full name, member code, trainer name, workout components, and cancellation reason.
- **Recommended Remediation:** Enforce the same role-based scoping as `getCalendar` (members may only read schedules where they are enrolled; trainers only their own schedules; admins/owners full gym).

### `WE2-HIGH-03` — `MEMBER` Can Read Unpublished `DRAFT` and `ARCHIVED` Workout Plans
- **Severity:** **HIGH**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:391–452` (`listPlans`, `getPlan`) & `workout-schedules.controller.ts:59–85`
- **Vulnerable Behavior:** Both endpoints require only `workout:read` and never restrict `MEMBER` callers to `status = 'PUBLISHED'`.
- **Exploit Scenario:** A member calls `GET /api/v1/workouts/plans?status=DRAFT` or `GET /api/v1/workouts/plans/:draftPlanId` and views unpublished or archived trainer workout plans.
- **Recommended Remediation:** Pass `actor` roles into `listPlans` and `getPlan`; force `status: 'PUBLISHED'` for `MEMBER` callers (returning `404` on non-published plan detail).

### `WE2-MED-01` — `listSchedules` Truncates Multi-Month Queries to a Single Month
- **Severity:** **MEDIUM**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:964–986`
- **Vulnerable Behavior:** `listSchedules` delegates to `getCalendar({ view: 'month', date: startDate })` and filters afterward, silently dropping any results in subsequent months (e.g., `from=2026-12-28&to=2027-01-05` drops January rows).
- **Recommended Remediation:** Query `scheduledDate: { gte: startDate, lte: endDate }` directly with bounded range validation and DB-level `skip`/`take`.

### `WE2-MED-02` — Missing Row-Level Locking (`SELECT ... FOR UPDATE`) on Schedule Mutations
- **Severity:** **MEDIUM**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:1013–1050` (`updateSchedule`), `1097–1132` (`cancelSchedule`)
- **Failure Scenario:** Concurrent `PATCH` and `POST /cancel` (or future `COMPLETED` transition) read stale `status` and can race, overwriting a cancelled/completed schedule and writing inconsistent `workout_schedule_history`.
- **Recommended Remediation:** Lock the `workout_schedules` row with `SELECT ... FROM workout_schedules WHERE gym_id = $1 AND id = $2 FOR UPDATE` inside `runWithTenantContext` before checking `status`.

### `WE2-MED-03` — Missing PostgreSQL Immutability Trigger on `workout_schedules`
- **Severity:** **MEDIUM**
- **Location:** `packages/database/prisma/migrations/20261223000001_we2_workout_schedules/migration.sql:124–158`
- **Failure Scenario:** `gym_app` has `UPDATE` on `workout_schedules` with no trigger protecting `plan_snapshot`, `scheduled_date`, or `COMPLETED` rows from in-place mutation if an application bug occurs.
- **Recommended Remediation:** Add a `BEFORE UPDATE` `SECURITY INVOKER` trigger preventing mutation of `COMPLETED`/`CANCELLED` schedules and protecting `plan_snapshot` / `gym_id` / `id`.

### `WE2-LOW-01` — Group Schedule Peer Member Data Exposure in `getCalendar`
- **Severity:** **LOW**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:217–225, 935–946`
- **Vulnerable Behavior:** When a `MEMBER` retrieves a shared group workout schedule, `mapSchedule()` includes all other enrolled members' `memberId`, `memberCode`, `fullName`, and completion status.
- **Recommended Remediation:** Filter `members` to only the requesting member's own row when caller is `MEMBER`.

### `WE2-LOW-02` — `updateSchedule` Wipes Per-Member Completion State via `deleteMany`
- **Severity:** **LOW**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:1052–1060`
- **Failure Scenario:** Replacing `memberIds` calls `deleteMany` and recreates all rows as `SCHEDULED`, which would erase `workout_session_id` / `completed_at` links once WE-4 session execution connects.
- **Recommended Remediation:** Diff added vs removed `memberIds`, and refuse removal of members with `status = 'COMPLETED'`.

### `WE2-LOW-03` — Missing Idempotency Key on `createSchedule`
- **Severity:** **LOW**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:764–860`
- **Failure Scenario:** Network retry of a `POST /api/v1/workouts/schedules` request creates duplicate schedule occurrences.
- **Recommended Remediation:** Support an optional unique `(gym_id, idempotency_key)` on schedule creation.

### `WE2-INFO-01` — Synchronous Recurrence Expansion & No Notification Dispatcher
- **Severity:** **INFO**
- **Location:** `apps/api/src/modules/workouts/workout-schedules.service.ts:81–133, 764–770`
- **Detail:** Recurrence expands synchronously at creation time (capped at 60 occurrences). No background BullMQ recurrence generator or outbound notification dispatcher exists yet.

### `WE2-INFO-02` — Live PostgreSQL & Integration Test Verification Pending
- **Severity:** **INFO**
- **Detail:** Migration `20261223000001_we2_workout_schedules` has not been applied to Neon or tested against a live PostgreSQL instance for RLS, `FORCE RLS`, `NOBYPASSRLS`, or concurrency behavior.

---

## 6. Frontend Integration Audit Summary

- All 5 routes (`/app/trainer/workout-schedule`, `/app/trainer/workout-plans`, `/app/member/workout-schedule`, `/app/admin/workout-schedule`, `/app/owner/workout-schedule`) are API-driven via `GymApiClient` with no fabricated member/schedule records.
- Loading, empty, error, and cancellation confirmation states are present.
- Member views hide create/cancel controls (authorization enforced server-side, subject to fixing `WE2-HIGH-01/02/03`).
- No tokens or private schedule records are persisted in `localStorage` or `sessionStorage`.

---

## 7. Prioritized Remediation Order

1. **Immediate (Blocking):** Fix `WE2-HIGH-01` (`updateSchedule` member/trainer revalidation), `WE2-HIGH-02` (`getSchedule` object-level auth), and `WE2-HIGH-03` (`listPlans`/`getPlan` `PUBLISHED`-only filter for `MEMBER`).
2. **Pre-Deployment (High Value):** Fix `WE2-MED-01` (`listSchedules` date range), `WE2-MED-02` (`FOR UPDATE` locking), and `WE2-MED-03` (DB immutability trigger migration).
3. **Hardening:** Fix `WE2-LOW-01`, `WE2-LOW-02`, and `WE2-LOW-03`.
4. **Verification Gate:** Apply migration to staging/test PostgreSQL, execute live RLS + RBAC + concurrency integration tests, and perform a read-only re-audit before WE-2 acceptance.
