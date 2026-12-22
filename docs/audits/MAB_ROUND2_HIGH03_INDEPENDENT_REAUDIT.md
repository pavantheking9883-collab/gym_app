# MAB Round 2 — Independent Read-Only Verification of HIGH-03

**Audit Date:** 2026-12-22  
**Audit Mode:** STRICTLY READ-ONLY (no source, migration, test, or database modifications)  
**Scope:** Complete closure verification of `MAB-HIGH-03` against `MEMBERSHIP_ATTENDANCE_BILLING_INDEPENDENT_SECURITY_AUDIT.md`, `MAB_ROUND1_INDEPENDENT_REAUDIT.md`, and `MAB_SECURITY_REMEDIATION_ROUND2_REPORT.md`  
**Owner Acceptance Status:** **`PENDING — NOT ACCEPTED`**  
**Final Verdict:** **`CONDITIONAL PASS`** (all 8 code-level `MAB-HIGH-03` requirements **FIXED**; live PostgreSQL concurrency/RLS tests remain **`NOT VERIFIED`**)

---

## 1. Requirement-by-Requirement Verification

| # | Requirement | Source Evidence | Test Evidence | Remaining Risk | Verdict |
|---|---|---|---|---|---|
| 1 | Client-controlled `isException` removed from authoritative DTO/schema and service | `packages/validation/src/index.ts:610-621`; `billing.controller.ts:126-133`; `billing.service.ts:906-911` | `billing.service.spec.ts` (`decideRefundSchema` rejects `isException`) | None | **FIXED** |
| 2 | Strict validation rejects unexpected `isException` input | `.strict()` on `decideRefundSchema` (`packages/validation/src/index.ts:621`) | Unit test confirms `isException: true` and `false` both fail `safeParse` | None | **FIXED** |
| 3 | `classifyRefundInTx` derives eligibility from authoritative server-side evidence | `billing.service.ts:838-904` (queries `paymentOrder`, `membershipSubscription`, `attendanceRecord` inside tenant tx) | Mocked unit tests cover unactivated, post-grace + check-in, and missing-order branches | Live DB consistency `NOT VERIFIED` | **FIXED** |
| 4 | DEC-M2-05 policy preserved | `billing.service.ts:855-903`: unactivated/duplicate (`!order.subscriptionId`), before `startsAt`, within 48h (`48 * 60 * 60 * 1000` ms) with 0 non-voided check-ins → standard; otherwise → exception | Mocked unit tests verify unactivated vs post-grace/check-in | Minor note: compares decision-time `now` vs `startsAt` (fails safely toward requiring exception approval if review lags past 48h) | **FIXED** |
| 5 | Missing/inconsistent evidence fails closed | `billing.service.ts:848-853` (`MISSING_ORDER_EVIDENCE_FAIL_CLOSED`) and `867-872` (`MISSING_SUBSCRIPTION_EVIDENCE_FAIL_CLOSED`) both return `requiresExceptionApproval: true` | Mocked unit test confirms missing order throws `ForbiddenException` for `refund:approve`-only caller | None | **FIXED** |
| 6 | `refund:approve_exception` enforced via authoritative RBAC permission service | `billing.service.ts:972-991` calls `rbacAuthorizationService.getUserAuthoritativeRbac(gymId, actorUserId)` and checks `rbac.permissions.has('refund:approve_exception')` | Mocked unit tests cover denied (`refund:approve` only) and allowed (`refund:approve_exception`) paths | None (no role-name shortcut remains) | **FIXED** |
| 7 | Ordinary refund approval cannot authorize exceptional refund | `billing.controller.ts:124` requires `refund:approve`; `billing.service.ts:971-992` additionally requires `refund:approve_exception` for `APPROVED`/`REFUNDED` when `requiresExceptionApproval === true` | Unit test verifies `ForbiddenException` + `recordAuthorizationFailure` invoked once | None | **FIXED** |
| 8 | Existing locking, cumulative cap, payout UTR & idempotency preserved | `billing.service.ts:912-915` (`payoutUtr`), `919-932` (refund `FOR UPDATE`), `937-949` (idempotent `REFUNDED` retry), `951-960` (txn `FOR UPDATE`), `994-1008` (cumulative cap) | Mocked unit tests confirm missing `payoutUtr` rejected and matching retry skips `paymentOrder.update` | Live PostgreSQL multi-connection concurrency `NOT VERIFIED` | **FIXED** |

---

## 2. Specific Edge-Case Inspection

- **Exact 48-hour boundary:** Computed with UTC epoch milliseconds (`elapsedMs = now.getTime() - subscription.startsAt.getTime()`, `graceWindowMs = 48 * 60 * 60 * 1000`, `elapsedMs <= graceWindowMs`), immune to local timezone/DST drift.
- **Voided vs valid attendance records:** `attendanceRecord.count` filters `status: { not: 'VOIDED_BY_CORRECTION' }` (`billing.service.ts:883-889`), so voided historical rows do not falsely block a grace-period refund while corrected/active rows do require exception approval.
- **Permission denial & audit-log durability:** `recordAuthorizationFailure` (`billing.service.ts:977-987`) executes in its own `runWithTenantContext` transaction before throwing `ForbiddenException`, so the `RBAC_PERMISSION_DENIED` audit log persists even when the outer refund transaction rolls back.
- **Duplicate/unactivated payments:** Orders with `subscriptionId === null` classify as `UNACTIVATED_OR_DUPLICATE_PAYMENT` (`requiresExceptionApproval: false`).
- **Missing relationships:** Missing `paymentOrder` or missing `membershipSubscription` both fail closed (`requiresExceptionApproval: true`).

---

## 3. Verification Evidence Classification

| Check | Classification | Result |
|---|---|---|
| `apps/api/src/modules/billing/billing.service.spec.ts` | Unit / mocked test | **PASS (11/11)** |
| `apps/api/src/modules/attendance/attendance.service.spec.ts` | Unit test | **PASS (5/5)** |
| `apps/api/src/modules/attendance/attendance-qr.util.spec.ts` | Unit test | **PASS (5/5)** |
| `apps/api/src/modules/memberships/membership-duration.util.spec.ts` | Unit test | **PASS (5/5)** |
| Live PostgreSQL transaction consistency, RLS & concurrency | Live DB integration | **`NOT VERIFIED`** (no live DB credentials available in shell) |

---

## 4. Final Verdict

**Verdict: `CONDITIONAL PASS`** — `MAB-HIGH-03` is **closed at the source and unit/mocked-test level** with no bypasses remaining. Full production acceptance remains **`PENDING`** until live PostgreSQL concurrency, RLS, and `NOBYPASSRLS` checks are executed against staging.
