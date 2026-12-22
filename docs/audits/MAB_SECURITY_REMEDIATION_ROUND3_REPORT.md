# MAB Security Remediation — Round 3 Report

**Date:** 2026-12-22  
**Scope:** Authorized Round 3 MEDIUM findings only (`MAB-MED-01`, `MAB-MED-02`, `MAB-MED-03`)  
**Owner Acceptance Status:** **`PENDING — NOT ACCEPTED`** (live PostgreSQL migration/concurrency/RLS tests remain pending)

---

## 1. Remediation Summary

| Finding ID | Status | Files & Migrations Changed | Database Constraint / Lock Strategy |
|---|---|---|---|
| **MAB-MED-01** — Membership concurrency & overlap | **FIXED (code + unit/mocked verified; live DB `NOT VERIFIED`)** | `packages/database/prisma/migrations/20261222000002_mab_round3_integrity_constraints/migration.sql`, `apps/api/src/modules/memberships/memberships.service.ts` | Partial unique index `membership_subscriptions_one_active_per_member_key` on `("gym_id", "member_id") WHERE "status" IN ('ACTIVE', 'EXPIRING')` (allows unlimited `UPCOMING`, `PENDING_PAYMENT`, and historical rows). `FOR UPDATE` locks in consistent order: `decideFreezeRequest` (`membership_freeze_requests` → `membership_subscriptions`); `activateOrQueueSubscriptionInTx` (`member_profiles` first). |
| **MAB-MED-02** — UTR uniqueness | **FIXED (code + unit/mocked verified; live DB `NOT VERIFIED`)** | `packages/database/prisma/migrations/20261222000002_mab_round3_integrity_constraints/migration.sql`, `apps/api/src/modules/billing/billing.service.ts` | Partial unique index `manual_upi_submissions_active_utr_key` on `("gym_id", upper(btrim("utr_reference"))) WHERE "status" NOT IN ('REJECTED', 'CANCELLED', 'EXPIRED')`. Keeps friendly app check and maps `P2002` to `ConflictException`. |
| **MAB-MED-03** — Membership order idempotency | **FIXED (code + unit/mocked verified; live DB `NOT VERIFIED`)** | `apps/api/src/modules/billing/billing.service.ts` (`createMembershipOrder`) | Uses existing DB `@@unique([gymId, idempotencyKey])`, verifies `existing.memberId === member.id` (rejecting cross-member reuse with `ConflictException` without disclosing another member's order), verifies `planId` & `orderType` match, and handles concurrent `P2002` races safely. |

No `MAB-MED-04`, `MAB-LOW-*`, or unrelated findings were modified. No owner-approved rules (including `DEC-M2-05`) were altered.

---

## 2. Test & Verification Evidence

| Check | Classification | Result |
|---|---|---|
| `pnpm --filter @gym/database exec prisma validate` | Schema validation | **PASS** |
| `pnpm exec prettier --write` (4 modified/new API files) | Formatting | **PASS** |
| `pnpm --filter @gym/api exec vitest run src/modules/billing src/modules/attendance src/modules/memberships` | Unit / mocked tests | **PASS (5/5 files, 30/30 tests)** — includes new `memberships.service.spec.ts` (2/2) and updated `billing.service.spec.ts` (13/13) |
| `pnpm --filter @gym/api build` | NestJS build | **PASS** (exit code 0) |
| Live PostgreSQL migration apply (`20261222000002_mab_round3_integrity_constraints`) | Live DB migration | **`NOT VERIFIED`** (no live DB credentials in shell) |
| Multi-connection concurrent activation / freeze / UTR / order tests | Live DB concurrency | **`NOT VERIFIED`** (no live DB credentials in shell) |

---

## 3. Remaining Risks & Next Steps

1. Apply migrations `20261222000001_m3_membership_attendance_payments` and `20261222000002_mab_round3_integrity_constraints` to staging PostgreSQL and run live RLS + multi-connection concurrency tests.
2. Complete `MAB-MED-04` UI actions (receipt print/download, refund request/approval UI, manual attendance correction form, camera QR scanner, plan edit/toggle, revenue plan breakdown) when authorized.
3. Address `MAB-LOW-01`–`03` when authorized.
