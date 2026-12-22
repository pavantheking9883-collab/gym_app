# MAB Round 1 — Independent Read-Only Security Re-Audit

**Audit Date:** 2026-12-22  
**Audit Mode:** STRICTLY READ-ONLY (no source, migration, test, or database modifications)  
**Basis:** Original audit (`MEMBERSHIP_ATTENDANCE_BILLING_INDEPENDENT_SECURITY_AUDIT.md`), Round 1 report (`MAB_SECURITY_REMEDIATION_ROUND1_REPORT.md`), and direct inspection of current source code & Vitest output  
**Scope:** Four original HIGH findings only (`MAB-HIGH-01` through `MAB-HIGH-04`)  
**Owner Acceptance Status:** **`PENDING — NOT ACCEPTED`**  
**Final Verdict:** **`CONDITIONAL PASS`**

---

## 1. Per-Finding Re-Audit Verdicts

| Finding ID | Verdict | Verification Basis | Remaining Exploitability / Notes |
|---|---|---|---|
| **MAB-HIGH-01** — Refund ownership & cumulative cap | **FIXED** | Source inspection + mocked unit tests (`billing.service.spec.ts`); live PostgreSQL concurrency **`NOT VERIFIED`** | None in application logic. `payment_transactions` locked `FOR UPDATE`, ownership checked via `payment_orders.member_id === member.id`, `idempotencyKey` scoped to `requestedByUserId`, generic `NotFoundException` prevents cross-member/cross-tenant data disclosure, and cumulative active+settled refunds aggregated inside transaction. |
| **MAB-HIGH-02** — Manual UPI verification concurrency & idempotency | **FIXED** | Source inspection + mocked unit tests (`billing.service.spec.ts`); live PostgreSQL concurrency **`NOT VERIFIED`** | None in application logic. Consistent lock order (`manual_upi_submissions` `FOR UPDATE` → `payment_orders` `FOR UPDATE`), all finalized statuses rejected after locking, and **neither partial nor excess payments** activate membership or issue receipts. |
| **MAB-HIGH-03** — Refund decision, settlement, payout UTR & exception auth | **PARTIALLY FIXED** | Source inspection + mocked unit tests (`billing.service.spec.ts`); live PostgreSQL concurrency **`NOT VERIFIED`** | Locking (`refund_records` → `payment_transactions`), cumulative cap, mandatory `payoutUtr` (>= 6 chars), and idempotent retry for matching `payoutUtr` are correctly implemented. **Residual note:** `decideRefund` checks caller-supplied `input.isException` (`billing.service.ts:839`) rather than deriving exception status from a server-side policy window (e.g., post-grace expiry). |
| **MAB-HIGH-04** — Production QR secret | **FIXED** | Source inspection + unit tests (`attendance.service.spec.ts`) | None. `onModuleInit()` fails fast in `NODE_ENV === 'production'` when `ATTENDANCE_QR_SECRET` is missing, `< 32` chars, or contains `'dev-only'`. Dev fallback is strictly unreachable in production. Secret is never logged or returned. |

---

## 2. Verified Source Evidence

- **`MAB-HIGH-01` (`apps/api/src/modules/billing/billing.service.ts:753-829`)**:
  - `memberProfile.findFirst({ where: { gymId, userId: actorUserId } })` resolves caller membership (line 753).
  - `refundRecord.findFirst({ where: { gymId, idempotencyKey, requestedByUserId: actorUserId } })` scopes idempotent replay to caller (line 758).
  - `SELECT "id", "order_id", "amount_paise", "status" FROM "payment_transactions" WHERE "id" = $1::uuid AND "gym_id" = $2::uuid FOR UPDATE` (lines 766–773).
  - `paymentOrder.findFirst({ where: { id: txn.order_id, gymId, memberId: member.id } })` enforces ownership (lines 780–785).
  - `refundRecord.aggregate({ where: { gymId, transactionId: txn.id, status: { in: ACTIVE_REFUND_STATUSES } }, _sum: { amountPaise: true } })` enforces cumulative cap (lines 787–801).
- **`MAB-HIGH-02` (`apps/api/src/modules/billing/billing.service.ts:364-600`)**:
  - Lock 1: `manual_upi_submissions ... FOR UPDATE` (lines 364–371).
  - Finalized status guard includes `APPROVED`, `REJECTED`, `CANCELLED`, `PARTIAL_PAYMENT_REVIEW`, `EXCESS_PAYMENT_REVIEW` (lines 381–389).
  - Lock 2: `payment_orders ... FOR UPDATE` (lines 434–439) + `order.status === 'PAID'` guard (lines 447–449).
  - Partial branch (`totalVerified < order.payableAmountPaise`, lines 470–513): no receipt, no activation.
  - Excess branch (`totalVerified > order.payableAmountPaise`, lines 516–560): no receipt, no activation, no wallet balance.
  - Exact match branch (lines 562–599): atomic ordinary receipt (`gstRegistrationStatus: 'UNREGISTERED'`, `taxPaise: 0n`), activation/queue, order update.
- **`MAB-HIGH-03` (`apps/api/src/modules/billing/billing.service.ts:832-950`)**:
  - Exception check: `if (input.isException && !actorRoles.includes('GYM_OWNER'))` (line 839). **Residual gap:** relies on client-supplied `isException` flag instead of server-derived policy rule; checks role name instead of resolved permission key `refund:approve_exception`.
  - Payout UTR guard: required and `>= 6` chars when `decision === 'REFUNDED'` (lines 845–848).
  - Lock 1: `refund_records ... FOR UPDATE` (lines 852–865); idempotent retry when already `REFUNDED` with matching `payout_utr` (lines 870–878).
  - Lock 2: `payment_transactions ... FOR UPDATE` (lines 884–891); cumulative check excluding current refund row (lines 895–911).
- **`MAB-HIGH-04` (`apps/api/src/modules/attendance/attendance.service.ts:36-62`)**:
  - `onModuleInit()` invokes `getQrSecret()` (lines 36–39).
  - In `NODE_ENV === 'production'`, rejects missing, `< 32`-char, or `'dev-only'` values with zero fallback (lines 45–52).

---

## 3. Test Verification Classification

| Check | Classification | Result |
|---|---|---|
| `src/modules/attendance/attendance-qr.util.spec.ts` | Unit test | **PASS (5/5)** |
| `src/modules/attendance/attendance.service.spec.ts` | Unit test | **PASS (5/5)** |
| `src/modules/memberships/membership-duration.util.spec.ts` | Unit test | **PASS (5/5)** |
| `src/modules/billing/billing.service.spec.ts` | Mocked unit test | **PASS (7/7)** |
| Multi-connection concurrent `verifyManualUpi` | Live PostgreSQL integration test | **`NOT VERIFIED`** (no live DB credentials) |
| Multi-connection concurrent `requestRefund` / `decideRefund` | Live PostgreSQL integration test | **`NOT VERIFIED`** (no live DB credentials) |
| Live RLS / `FORCE RLS` / `gym_app` `NOBYPASSRLS` | Live PostgreSQL security test | **`NOT VERIFIED`** (no live DB credentials) |

---

## 4. Final Verdict & Next Conditions

**Verdict: `CONDITIONAL PASS`** (on the four Round 1 HIGH findings)

Conditions required before full acceptance:
1. Run live PostgreSQL multi-connection concurrency and RLS tests against staging to close all `NOT VERIFIED` rows.
2. Replace caller-supplied `isException` in `decideRefund` with a server-derived refund-exception policy check once the owner approves the exact refund grace-period rule (and resolve via `refund:approve_exception`).
3. Keep overall MAB milestone acceptance **`PENDING`** until Round 2 MEDIUM/LOW findings are also addressed or formally accepted with documented limitations.
