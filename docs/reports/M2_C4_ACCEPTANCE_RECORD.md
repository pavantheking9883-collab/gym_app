# M2-C4 — Formal Acceptance Record

**Project:** Gym Management & Fitness Platform  
**Milestone:** M2-C4 — Member Lifecycle & Trainer Assignment  
**Status:** **`M2-C4 — ACCEPTED`** (`2026-12-18`)

---

## 1. Acceptance Basis

The independent M2-C4 final security and implementation re-audit returned **`PASS`**:

- **Independent read-only audit:** `PASS` (`HIGH` findings: **None**; `LOW` findings: **None**).
- **Automated integration & unit tests:** `PASS` (`member-lifecycle-trainer.integration.spec.ts` 10/10, `mfa-staff-auth.integration.spec.ts` 7/7, `rbac.integration.spec.ts` 4/4, `members-admin.integration.spec.ts` 8/8, `members.integration.spec.ts` 3/3; API unit tests 31/31; Admin unit tests 2/2; Trainer Portal unit tests 2/2).
- **Verified controls:**
  - Atomic member lifecycle transactions (`MemberLifecycleService` + `AccountSecurityService.*InTx` holding `SELECT ... FROM member_profiles ... FOR UPDATE` inside a single `runWithTenantContext` transaction).
  - Account security, `tokenEpoch` increment, refresh-token revocation, post-commit Redis sync, durable `redis_sync_outbox` fallback/reconciliation, and fresh-auth requirement on reactivation.
  - Concurrent trainer assignment and revocation serialization (`FOR UPDATE` + conditional `updateMany` + preserved assignment history + `TRAINER_ASSIGNED`/`TRAINER_UNASSIGNED` audit events).
  - Strict tenant isolation and RBAC (`trainer.userId === authenticatedUser.userId AND assignment.isActive === true`).
  - Clean Admin (`localhost:3002`) and Trainer Portal (`localhost:3001`) browser hydration, English/Telugu UI, and responsive layouts (`PASS`, with authenticated mutation workflows not submitted during the read-only audit).

---

## 2. Recorded Limitations & Deferred Items

### `MEDIUM-01` — Deferred Database Constraint

- The existing `trainer_assignments_one_active_idx` in `20261216000001_m2_a_schema_and_rls` (`UNIQUE ("gym_id", "trainer_id", "member_id") WHERE "is_active" = true`) does not enforce one active assignment per member across different trainers at the database level.
- Current API write paths (`TrainerAssignmentsService.assignTrainer` and `revokeAssignment`) use `member_profiles` `FOR UPDATE` row locking inside `runWithTenantContext`, and concurrency tests pass.
- A forward-only migration adding `UNIQUE ("gym_id", "member_id") WHERE "is_active" = true` remains **deferred** until separate explicit owner approval (not created in this task).

### RBAC Scope (`member:suspend`)

- `member:suspend` remains `GYM_OWNER`-only according to the approved `M2-B5` permission matrix (`20261217000004_m2_b5_rbac_seed`) and `AccountSecurityService.assertActorAuthorized`.
- `GYM_ADMIN` is not granted `member:suspend`, and the RBAC seed remains unmodified.

### `INFO` Observations (Non-Blocking)

- `AccountSecurityService.reactivateAccountInTx` does not increment `tokenEpoch` (non-blocking because `suspendAccountInTx` and `deactivateAccountInTx` already incremented `tokenEpoch` and revoked all `RefreshToken` rows).
- Browser `/favicon.ico` returns `404` on `localhost:3002` and `localhost:3001` (cosmetic only).

---

## 3. Acceptance Boundaries

- `M2-C4` is accepted **only** within the audited implementation scope.
- `M2-C2` (consent collection, versioning & activation completion) remains pending.
- `M2-C5` is not implemented by this acceptance.
- `M2-B6` (`TrainerScopeGuard` / WebSocket authorization) remains separate.
- No existing migrations, security decisions, or business rules were altered.
