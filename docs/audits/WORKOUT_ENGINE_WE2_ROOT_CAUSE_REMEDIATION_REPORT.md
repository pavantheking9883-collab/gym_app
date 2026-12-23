# Workout Engine WE-2 — Root-Cause Security Remediation Report

**Date:** 2026-12-23  
**Audit Reference:** `docs/audits/WORKOUT_ENGINE_WE2_INDEPENDENT_SECURITY_AUDIT.md`  
**Scope:** Architecture-level remediation of `WE2-HIGH-01`, `WE2-HIGH-02`, and `WE2-HIGH-03`  
**Status:** `REMEDIATION IMPLEMENTED — AWAITING INDEPENDENT READ-ONLY RE-AUDIT`  
**Accepted:** `NO` *(This report does not constitute an independent security audit verdict or owner acceptance.)*

---

## 1. Root-Cause Analysis (Supported by Source Evidence)

All three `HIGH` findings shared a single architectural defect inside the WE-2 workout module:

1. **Permission checks vs. resource/relationship authorization were conflated:**  
   `RbacAuthorizationService` (`apps/api/src/modules/identity/rbac/rbac-authorization.service.ts`) evaluates only role-level permissions (`workout:read`, `workout:assign`) from PostgreSQL. It intentionally does not express resource ownership, plan lifecycle visibility, or active trainer-to-member assignment relationships.
2. **No centralized WE-2 authorization policy layer existed:**
   - `listPlans` and `getPlan` accepted only `gymId` from `WorkoutSchedulesController` — caller `roles` and `userId` were never passed into the service (`WE2-HIGH-03`).
   - `getSchedule` ran `tx.workoutSchedule.findFirst({ where: { gymId, id: scheduleId } })` with no caller-relationship predicate (`WE2-HIGH-02`).
   - `createSchedule` contained inline `trainerProfile` / `memberProfile` / `trainerAssignment` checks, while `updateSchedule` bypassed them entirely and called `deleteMany` + `create` on unvalidated `memberIds` (`WE2-HIGH-01`).

---

## 2. Architectural Correction

Created a centralized, injectable **`WorkoutAuthorizationPolicy`** (`apps/api/src/modules/workouts/workout-authorization.policy.ts`) registered in `WorkoutModule` (`apps/api/src/modules/domain-boundaries.module.ts`).

It cleanly enforces all five authorization layers inside `runWithTenantContext()`:

1. **Authentication:** Actor identity derived exclusively from `JwtAuthGuard` (`req.user`).
2. **Permission Authorization:** Existing `PermissionsGuard` (`workout:read` / `workout:assign`).
3. **Tenant Scope:** Every generated Prisma `WhereInput` anchors to `scope.gymId`.
4. **Resource Ownership & Visibility:**
   - `planVisibilityWhere(scope, requestedStatus?)` forces `status: 'PUBLISHED'` for `MEMBER` (and returns `null` if `DRAFT`/`ARCHIVED` is requested or caller lacks an active profile).
   - `scheduleReadWhere(scope, opts)` scopes `MEMBER` strictly to `members: { some: { memberId } }`, `TRAINER` strictly to `trainerId`, and fails closed (`null`) for `SUPER_ADMIN`, `STAFF`, or deactivated profiles.
5. **Relationship Authorization:**
   - `assertTrainerAuthorized(tx, scope, requestedTrainerId?)` rejects trainer cross-assignment and validates admin-selected trainers are active (`deletedAt: null`) in the same gym.
   - `assertMembersAuthorized(tx, scope, trainerId, rawMemberIds)` validates **every** member ID against `gymId`, `deletedAt: null`, `status NOT IN ('SUSPENDED', 'INACTIVE')`, and active `trainer_assignments` (`isActive: true`) for trainers — rejecting the entire request atomically before any write or `deleteMany`.
   - `assertCanMutateSchedule(scope, scheduleTrainerId)` guards both `updateSchedule` and `cancelSchedule`.

---

## 3. Complete WE-2 Endpoint Authorization Matrix (Post-Remediation)

| Method & Route | Permission | Centralized Policy Call | `MEMBER` | `TRAINER` | `GYM_ADMIN` / `GYM_OWNER` | `STAFF` / `SUPER_ADMIN` |
|---|---|---|---|---|---|---|
| `GET /workouts/plans` | `workout:read` | `planVisibilityWhere` | `PUBLISHED` only (empty on `DRAFT`/`ARCHIVED`) | All gym plans (active profile) | All gym plans | Fail closed (empty) |
| `GET /workouts/plans/:planId` | `workout:read` | `planVisibilityWhere` | `PUBLISHED` only (`404` otherwise) | All gym plans | All gym plans | Fail closed (`404`) |
| `POST /workouts/plans` | `workout:assign` | `workout:assign` + `PUBLISHED` exercises | Denied | Allowed | Allowed | Denied |
| `PATCH /workouts/plans/:planId` | `workout:assign` | `DRAFT` only | Denied | Allowed | Allowed | Denied |
| `POST /workouts/plans/:planId/publish` | `workout:assign` | `DRAFT → PUBLISHED` | Denied | Allowed | Allowed | Denied |
| `POST /workouts/plans/:planId/archive` | `workout:assign` | `PUBLISHED → ARCHIVED` | Denied | Allowed | Allowed | Denied |
| `POST /workouts/schedules` | `workout:assign` | `assertTrainerAuthorized` + `assertMembersAuthorized` | Denied | Self + assigned active members only | Any active trainer & valid gym members | Denied |
| `GET /workouts/calendar` | `workout:read` | `scheduleReadWhere` | Own enrolled schedules only | Own trainer schedules only | Full gym | Fail closed (empty) |
| `GET /workouts/schedules` | `workout:read` | Delegates to `getCalendar` | Own enrolled only | Own trainer only | Full gym | Fail closed (empty) |
| `GET /workouts/schedules/:id` | `workout:read` | `scheduleReadWhere` | Own enrolled only (`404` otherwise) | Own trainer only (`404` otherwise) | Full gym | Fail closed (`404`) |
| `PATCH /workouts/schedules/:id` | `workout:assign` | `assertCanMutateSchedule` + `assertTrainerAuthorized` + `assertMembersAuthorized` | Denied | Own + active assigned members only | Valid active trainer & members | Denied |
| `POST /workouts/schedules/:id/cancel` | `workout:assign` | `assertCanMutateSchedule` | Denied | Own schedules only | Full gym | Denied |
| `GET /workouts/trainer/members` | `workout:assign` | `resolveActorScope` | Denied | Active assigned only | All gym members | Denied |

---

## 4. Files Changed

- **Created:** `apps/api/src/modules/workouts/workout-authorization.policy.ts`
- **Created:** `apps/api/src/modules/workouts/workout-authorization.policy.spec.ts`
- **Modified:** `apps/api/src/modules/workouts/workout-schedules.service.ts`
- **Modified:** `apps/api/src/modules/workouts/workout-schedules.controller.ts`
- **Modified:** `apps/api/src/modules/domain-boundaries.module.ts`

---

## 5. Verification Evidence

### Mock / Unit-Test & Build Verified
- `@gym/api` `tsc --noEmit`: **PASS** (0 errors)
- `@gym/api` Vitest unit suite: **`20/20` files (`91/91` tests) PASS**
  - Includes new `workout-authorization.policy.spec.ts` (`8/8` tests covering all 6 roles, `DRAFT`/`ARCHIVED` blocking, IDOR scoping, revoked/unassigned/mixed-validity `memberIds`, soft-deleted/suspended/cross-gym `memberIds`, trainer self-escalation, inactive admin `trainerId`, and deactivated trainer profile fail-closed behavior).
- `@gym/api` `nest build`: **PASS** (0 errors)

### NOT VERIFIED (Live Infrastructure Required)
- Live PostgreSQL migration deployment (`20261223000001_we2_workout_schedules`).
- Live PostgreSQL `ENABLE/FORCE RLS` & `gym_app` `NOBYPASSRLS` enforcement proof.
- Live multi-connection concurrency testing (e.g., assignment revocation racing with `updateSchedule`).
- Full HTTP guard-stack integration tests against live PostgreSQL.

---

## 6. Remaining Unremediated MEDIUM / LOW / INFO Findings (Out of Scope for This Round)

- `WE2-MED-01`: `listSchedules` single-month truncation.
- `WE2-MED-02`: Missing `SELECT ... FOR UPDATE` row locking on `updateSchedule` / `cancelSchedule`.
- `WE2-MED-03`: Missing PostgreSQL `BEFORE UPDATE` immutability trigger on `workout_schedules`.
- `WE2-LOW-01`: Peer member list visibility inside shared group schedules on `MEMBER` `getCalendar`.
- `WE2-LOW-02`: `updateSchedule` `deleteMany` replacing `workout_schedule_members` (will need diffing once WE-4 links `workout_session_id`).
- `WE2-LOW-03`: Missing idempotency key on `createSchedule`.
- `WE2-INFO-01` & `WE2-INFO-02`: Synchronous recurrence expansion / no notification dispatcher / live DB verification pending.

---

## 7. Explicit Confirmations

- **Migration deployed:** `NO`
- **Git commit / push performed:** `NO`
- **WE-3 started:** `NO`
- **WE-2 marked accepted:** `NO`
