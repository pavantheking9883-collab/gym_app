# MAB Security Remediation — Round 1 Report

**Date:** 2026-12-22  
**Scope:** Authorized Round 1 HIGH findings only (`MAB-HIGH-01`, `MAB-HIGH-02`, `MAB-HIGH-03`, `MAB-HIGH-04`)  
**Owner Acceptance Status:** **`PENDING — NOT ACCEPTED`** (independent re-audit and live PostgreSQL concurrency tests still required)

---

## 1. Remediation Summary

| Finding ID | Severity | Status | Key Change | Primary File(s) |
|---|---|---|---|---|
| **MAB-HIGH-01** | HIGH | **FIXED (unit/mocked verified; live DB NOT VERIFIED)** | Resolves requesting member inside tenant tx, locks `payment_transactions` row with `FOR UPDATE`, verifies parent `payment_orders.member_id === member.id`, sums all active/settled refund commitments, and rejects over-cap requests | `apps/api/src/modules/billing/billing.service.ts` (`requestRefund`) |
| **MAB-HIGH-02** | HIGH | **FIXED (unit/mocked verified; live DB NOT VERIFIED)** | Locks `manual_upi_submissions` then `payment_orders` with `SELECT ... FOR UPDATE` in consistent order, blocks already-finalized retries (`APPROVED`, `REJECTED`, `CANCELLED`, `PARTIAL_PAYMENT_REVIEW`, `EXCESS_PAYMENT_REVIEW`), and ensures **neither partial nor excess payments** activate membership or issue receipts | `apps/api/src/modules/billing/billing.service.ts` (`verifyManualUpi`) |
| **MAB-HIGH-03** | HIGH | **FIXED (unit/mocked verified; live DB NOT VERIFIED)** | Locks `refund_records` then `payment_transactions` with `SELECT ... FOR UPDATE`, enforces cumulative refund cap inside tx, requires valid `payoutUtr` (>= 6 chars alphanumeric/hyphen) for `REFUNDED`, enforces `GYM_OWNER` (`refund:approve_exception`) when `isException: true`, and supports idempotent retry on matching `payoutUtr` | `apps/api/src/modules/billing/billing.service.ts` (`decideRefund`), `billing.controller.ts`, `packages/validation/src/index.ts` |
| **MAB-HIGH-04** | HIGH | **FIXED (unit verified)** | Added `OnModuleInit` fail-fast validation in `AttendanceService.getQrSecret()`: in `NODE_ENV === 'production'`, throws on missing, `< 32`-char, or placeholder `dev-only` `ATTENDANCE_QR_SECRET` with zero fallback; dev-only fallback remains strictly isolated outside production | `apps/api/src/modules/attendance/attendance.service.ts` (`onModuleInit`, `getQrSecret`) |

---

## 2. Out-of-Scope Findings (Unchanged in Round 1)

Per authorization boundaries, no MEDIUM/LOW findings (`MAB-MED-01` through `MAB-MED-04`, `MAB-LOW-01` through `MAB-LOW-03`) were modified in this round.

---

## 3. Test & Verification Evidence

### A. Unit / Mocked Tests (Executed & Passed)

| Command | Result | Scope |
|---|---|---|
| `pnpm --filter @gym/validation build` | **PASS** | Validates updated `decideRefundSchema` (`payoutUtr` format + optional `isException`) |
| `pnpm --filter @gym/api exec vitest run src/modules/billing src/modules/attendance src/modules/memberships` | **PASS (4/4 files, 22/22 tests)** | Covers: cross-member refund rejection, cumulative refund cap, duplicate UPI verification retry, excess payment flagged without activation/receipt, `refund:approve_exception` gate, missing `payoutUtr` rejection, idempotent settled refund retry, production QR secret fail-fast startup checks, and dev compatibility |
| `pnpm --filter @gym/api build` | **PASS** | `nest build` clean with 0 errors |
| `pnpm exec prettier --write` (6 touched files) | **PASS** | All Round 1 touched files formatted cleanly |

> **Important:** The `BillingService` tests (`billing.service.spec.ts`) use mocked Prisma transactions to verify business rules, locking queries, and authorization paths. They are **unit/mocked tests** and do **not** replace live PostgreSQL concurrency tests.

### B. Live PostgreSQL Integration & Concurrency Tests (`NOT VERIFIED`)

| Check | Status | Reason |
|---|---|---|
| Live PostgreSQL migration / `NOBYPASSRLS` / RLS isolation | **NOT VERIFIED** | Live DB credentials (`DIRECT_MIGRATION_URL` / PostgreSQL host) unavailable in this shell session |
| Multi-connection concurrent `requestRefund` race test | **NOT VERIFIED** | Requires live PostgreSQL |
| Multi-connection concurrent `verifyManualUpi` race test | **NOT VERIFIED** | Requires live PostgreSQL |
| Multi-connection concurrent `decideRefund` race test | **NOT VERIFIED** | Requires live PostgreSQL |

---

## 4. Next Steps

1. Run live PostgreSQL migration and multi-connection concurrency tests against staging to close the `NOT VERIFIED` rows above.
2. Perform independent Round 1 re-audit before accepting the four HIGH remediations.
3. Authorize Round 2 if ready to address remaining MEDIUM/LOW findings (`MAB-MED-01`–`04`, `MAB-LOW-01`–`03`).
