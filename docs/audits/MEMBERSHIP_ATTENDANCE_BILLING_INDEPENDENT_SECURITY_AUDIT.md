# TFC I GYM — Membership, Attendance & Billing Independent Security Audit

**Audit Date:** 2026-12-22  
**Audit Mode:** STRICTLY READ-ONLY (no source code, migration, database, or deployment modifications)  
**Scope:** Newly implemented `MembershipModule`, `AttendanceModule`, `BillingModule`, migration `20261222000001_m3_membership_attendance_payments`, shared packages, and Unified PWA routes  
**Owner Acceptance Status:** **`PENDING — NOT ACCEPTED`**  
**Executive Verdict:** **`FAIL`** (4 HIGH, 4 MEDIUM, 3 LOW findings; live PostgreSQL/RLS/concurrency verification NOT VERIFIED due to missing DB credentials in audit shell)

---

## 1. Executive Summary

An independent, line-by-line read-only security audit of the Membership Management, QR Attendance, and Payment Management implementation identified **four HIGH-severity security/concurrency defects** that block production acceptance:

1. **Cross-member IDOR & cumulative over-refund gap in `requestRefund`** (`billing.service.ts:663-695`).
2. **Missing `FOR UPDATE` row-level locks in `verifyManualUpi` and `decideRefund`** allowing concurrent double-verification, double-receipts, double-activation, and double-refund increments (`billing.service.ts:360-575`, `billing.service.ts:713-762`).
3. **Missing `FOR UPDATE` row-level locks & missing single-active-subscription DB constraint** in `activateOrQueueSubscriptionInTx` and `decideFreezeRequest` (`memberships.service.ts:476-566`, `memberships.service.ts:573-650`).
4. **Hardcoded development QR HMAC secret fallback active even in production** (`attendance.service.ts:39-49`).

Additionally, live PostgreSQL migration execution, `gym_app` / `gym_migrator` `NOBYPASSRLS` checks, RLS isolation tests, and multi-connection concurrency tests could **not** be executed because `DIRECT_MIGRATION_URL` / live DB access was unavailable in this environment.

---

## 2. Findings Summary

| ID | Severity | Area | Summary | File & Line Reference |
|---|---|---|---|---|
| **MAB-HIGH-01** | **HIGH** | Billing / IDOR | `requestRefund` does not verify that `PaymentTransaction` belongs to the requesting member and does not sum prior refunds | `apps/api/src/modules/billing/billing.service.ts:663-695` |
| **MAB-HIGH-02** | **HIGH** | Billing / Concurrency | `verifyManualUpi` lacks `SELECT ... FOR UPDATE` on `manual_upi_submissions` and `payment_orders` (concurrent double-verification, lost updates, duplicate activation/receipts) | `apps/api/src/modules/billing/billing.service.ts:360-575` |
| **MAB-HIGH-03** | **HIGH** | Billing / Concurrency | `decideRefund` lacks `FOR UPDATE` lock, cumulative over-refund guard, mandatory `payoutUtr` on `REFUNDED`, and `refund:approve_exception` enforcement | `apps/api/src/modules/billing/billing.service.ts:713-762` |
| **MAB-HIGH-04** | **HIGH** | Attendance / Crypto | `getQrSecret()` falls back to hardcoded string `'dev-only-attendance-qr-secret-change-in-prod'` regardless of `NODE_ENV` | `apps/api/src/modules/attendance/attendance.service.ts:39-49` |
| **MAB-MED-01** | **MEDIUM** | Membership / Concurrency | `activateOrQueueSubscriptionInTx` and `decideFreezeRequest` lack `FOR UPDATE` locks; no DB partial unique index enforces one `ACTIVE` subscription per member | `apps/api/src/modules/memberships/memberships.service.ts:476-566`, `573-650` |
| **MAB-MED-02** | **MEDIUM** | Billing / DB Integrity | UTR uniqueness checked only via application `findFirst` (TOCTOU race); no DB partial unique index on `(gym_id, upper(utr_reference))` | `apps/api/src/modules/billing/billing.service.ts:293-302` |
| **MAB-MED-03** | **MEDIUM** | Billing / IDOR | `createMembershipOrder` idempotency lookup omits `memberId: member.id`, allowing cross-member order metadata disclosure if key collides/is guessed | `apps/api/src/modules/billing/billing.service.ts:138-144` |
| **MAB-MED-04** | **MEDIUM** | Frontend Coverage | Several requested workflows lack UI actions: receipt print/download, refund request/approval queue, manual attendance correction form, camera QR scanner, plan edit/toggle, plan-level revenue breakdown | `apps/member-pwa/src/components/{MemberPaymentsView,AdminPaymentsWorkspace,AttendanceOperationsWorkspace,AdminMembershipsWorkspace}.tsx` |
| **MAB-LOW-01** | **LOW** | Attendance / Concurrency | `correctAttendance` checks `status !== 'VOIDED_BY_CORRECTION'` without `FOR UPDATE`, allowing concurrent double-corrections | `apps/api/src/modules/attendance/attendance.service.ts:323-336` |
| **MAB-LOW-02** | **LOW** | Billing / RBAC | `GET /api/v1/billing/upi-config` has no `@RequirePermissions` guard beyond `JwtAuthGuard` + `MfaGuard` (`FULL`), allowing `TRAINER`/`STAFF` read access | `apps/api/src/modules/billing/billing.controller.ts:43-46` |
| **MAB-LOW-03** | **LOW** | Membership / Expiry | `UPCOMING` subscriptions do not have a scheduled promotion/expiry job yet; `EXPIRING` notifications are not wired to an active provider | `apps/api/src/modules/memberships/memberships.service.ts:609-615` |
| **MAB-INFO-01** | **INFO** | Verification | Live PostgreSQL migration, RLS isolation, and multi-connection concurrency tests were not run (`NOT VERIFIED`) | Environment limitation |

---

## 3. Detailed Security Analysis

### 3.1 Membership Security & Business Logic
- **Verified Correct:**
  - `calculateEndsAtExclusive` (`membership-duration.util.ts`) handles `FIXED_DAYS` and `CALENDAR_MONTHS` with Asia/Kolkata month-end clamping (Jan 31 + 1 month → Feb 28 in 2026 / Feb 29 in 2028).
  - Non-positive `durationValue` rejected.
  - Early renewals queue as `UPCOMING` anchored to `latestQueued ?? activeSub` `endsAtExclusive`.
  - Plan creation/update requires `membership:write`.
- **Defects Found:**
  - `MAB-MED-01`: Missing `FOR UPDATE` locks in `decideFreezeRequest` (concurrent double-approval extends `endsAtExclusive` twice) and `activateOrQueueSubscriptionInTx` (concurrent full payments can create two `ACTIVE` subscriptions).
  - `MAB-LOW-03`: No automated transition from `UPCOMING` → `ACTIVE` or `ACTIVE` → `EXPIRING` → `EXPIRED`.

### 3.2 QR Attendance Security
- **Verified Correct:**
  - HMAC-SHA256 signing and `timingSafeEqual` comparison (`attendance-qr.util.ts`).
  - Short-lived 60s TTL with server-side expiration check.
  - Cross-gym token rejection (`payload.gid !== gymId`).
  - Single-use SHA-256 nonce registry (`attendance_qr_nonces`) with `UNIQUE (gym_id, nonce_hash)` prevents sequential and concurrent replay.
  - Partial unique index `attendance_records_one_active_checkin_per_day_key` enforces at most one active `CHECKED_IN` record per member per day.
  - Active member status (`ACTIVE`) and active membership window (`startsAt <= now < endsAtExclusive`) enforced server-side.
  - Manual corrections mark the original record `VOIDED_BY_CORRECTION` and append a new row linked via `correctedFromId` with an audit log entry.
- **Defects Found:**
  - `MAB-HIGH-04`: `getQrSecret()` silently falls back to a hardcoded string if env vars are missing/short, even in production.
  - `MAB-LOW-01`: `correctAttendance` lacks `FOR UPDATE` locking on the original record.

### 3.3 Payment & Billing Security
- **Verified Correct:**
  - Server-authoritative pricing (`plan.promoPricePaise ?? plan.pricePaise`).
  - Manual UPI submissions always enter `PENDING_VERIFICATION` and never auto-activate memberships.
  - Partial payments record `PARTIAL_PAYMENT_REVIEW` and never activate memberships.
  - Excess payments record `EXCESS_PAYMENT_REVIEW` and never create wallet balance.
  - Ordinary receipts use `gstRegistrationStatus: 'UNREGISTERED'`, `taxPaise: 0`, and atomic per-gym `INSERT ... ON CONFLICT DO UPDATE` receipt numbering (`gym_receipt_sequences`).
  - No Razorpay/Cashfree SDK or unapproved gateway integrations.
- **Defects Found:**
  - `MAB-HIGH-01` (`requestRefund` cross-member IDOR & missing cumulative cap).
  - `MAB-HIGH-02` (`verifyManualUpi` missing `FOR UPDATE` locks).
  - `MAB-HIGH-03` (`decideRefund` missing `FOR UPDATE`, `payoutUtr` enforcement, cumulative cap, and `refund:approve_exception` segregation).
  - `MAB-MED-02` (UTR uniqueness race — missing DB partial unique index).
  - `MAB-MED-03` (`createMembershipOrder` idempotency lookup missing `memberId` scope).

---

## 4. Database & RLS Audit (Static Migration Inspection)

Inspected `packages/database/prisma/migrations/20261222000001_m3_membership_attendance_payments/migration.sql`:
- `membership_freeze_requests`, `attendance_records`, `attendance_qr_nonces`, `gym_receipt_sequences`:
  - `ENABLE ROW LEVEL SECURITY`: **Present (4/4 tables)**
  - `FORCE ROW LEVEL SECURITY`: **Present (4/4 tables)**
  - Tenant policy using `NULLIF(current_setting('app.current_gym_id', true), '')::uuid`: **Present (4/4 tables)**
  - Composite tenant foreign keys `(gym_id, member_id)` / `(gym_id, subscription_id)`: **Present**
  - `gym_app` grants: `SELECT, INSERT, UPDATE` on freeze/attendance/receipt sequence; `SELECT, INSERT` on QR nonces; **no `DELETE` granted**
  - Missing DB constraints noted:
    - Partial unique index on `manual_upi_submissions(gym_id, upper(utr_reference))` for non-rejected/cancelled statuses (`MAB-MED-02`).
    - Partial unique index preventing duplicate `ACTIVE` `membership_subscriptions` per member (`MAB-MED-01`).
- **Live PostgreSQL Verification:** **`NOT VERIFIED`** — `gym_app` / `gym_migrator` `NOBYPASSRLS`, migration apply/rollback safety, and live RLS enforcement were not executed against a running database in this session.

---

## 5. RBAC Matrix Verification

| Endpoint | Required Permission | Allowed Roles (per approved seed) | Notes |
|---|---|---|---|
| `GET /memberships/plans` | Authenticated (`FULL`) | All gym roles | Inactive plans gated to `GYM_OWNER`/`GYM_ADMIN`/`STAFF` |
| `POST/PATCH /memberships/plans` | `membership:write` | `GYM_OWNER`, `GYM_ADMIN`, `STAFF` | OK |
| `GET /memberships/me` | `membership:read_self` | `MEMBER` | OK |
| `GET /memberships/subscriptions` | `membership:read` | `GYM_OWNER`, `GYM_ADMIN`, `STAFF` | OK |
| `POST /memberships/freeze-requests` | `membership:freeze_request_self` | `MEMBER` | OK |
| `GET/POST /memberships/freeze-requests*` | `membership:freeze_approve` | `GYM_OWNER`, `GYM_ADMIN` | OK |
| `GET /attendance/me*` | `attendance:read_self` | `MEMBER` | OK |
| `POST /attendance/scan`, `/staff-assist` | `attendance:checkin_assist` | `GYM_OWNER`, `GYM_ADMIN`, `STAFF` | OK |
| `POST /attendance/corrections` | `attendance:correct` | `GYM_OWNER`, `GYM_ADMIN` | OK |
| `GET /attendance/report` | `attendance:read` | `GYM_OWNER`, `GYM_ADMIN`, `TRAINER`, `STAFF` | OK |
| `GET /billing/upi-config` | Authenticated (`FULL`) | All gym roles | **LOW-02**: Consider scoping to `payment:read_self`/`payment:verify`/`gym:upi_config_write` |
| `PUT /billing/upi-config` | `gym:upi_config_write` | `GYM_OWNER` | OK |
| `GET /billing/me`, `POST /billing/orders`, `POST /billing/manual-upi/submissions` | `payment:read_self` / `payment:submit_self` | `MEMBER` | OK |
| `GET/POST /billing/manual-upi/submissions*` | `payment:verify` | `GYM_OWNER`, `GYM_ADMIN` | `STAFF`/`TRAINER` blocked (zero financial permissions) |
| `POST /billing/refunds` | `refund:request_self` | `MEMBER` | **HIGH-01**: Missing ownership check! |
| `POST /billing/refunds/:id/decide` | `refund:approve` | `GYM_OWNER`, `GYM_ADMIN` | **HIGH-03**: Missing exception check & `FOR UPDATE` |
| `GET /billing/reports/revenue` | `report:read_financial` | `GYM_OWNER` | `GYM_ADMIN`/`STAFF`/`TRAINER` blocked |

---

## 6. Test & Verification Evidence

| Check | Result | Evidence |
|---|---|---|
| `@gym/api` M3 unit tests (`membership-duration.util.spec.ts`, `attendance-qr.util.spec.ts`) | **PASS (10/10)** | Ran via Vitest in read-only audit |
| `@gym/member-pwa` unit tests | **PASS (26/26)** | Ran via Vitest in read-only audit |
| Live PostgreSQL migration / RLS / `NOBYPASSRLS` | **NOT VERIFIED** | Live DB credentials unavailable in audit shell |
| Concurrent payment verification / QR replay DB tests | **NOT VERIFIED** | Live DB unavailable in audit shell |
| Payment idempotency integration tests | **NOT VERIFIED** | Live DB unavailable in audit shell |

---

## 7. Required Remediation Before Owner Acceptance

1. **Fix `MAB-HIGH-01`:** Verify `PaymentOrder.memberId === requestingMember.id` in `requestRefund` and enforce cumulative refund cap `SUM(active/settled refunds) + amountPaise <= txn.amountPaise`.
2. **Fix `MAB-HIGH-02` & `MAB-HIGH-03`:** Acquire `SELECT ... FOR UPDATE` row locks on `manual_upi_submissions`, `payment_orders`, `refund_records`, and `payment_transactions`; require `payoutUtr` when transitioning to `REFUNDED`; enforce cumulative refund cap and `refund:approve_exception` segregation where required.
3. **Fix `MAB-HIGH-04`:** Throw a startup/runtime error in `AttendanceService.getQrSecret()` when `NODE_ENV === 'production'` and no strong secret is configured.
4. **Fix `MAB-MED-01`, `MAB-MED-02`, `MAB-MED-03`:** Add `FOR UPDATE` locks in `decideFreezeRequest` and `activateOrQueueSubscriptionInTx`, add partial unique indexes for active UTRs and single active subscription per member, and scope `createMembershipOrder` idempotency lookup by `memberId`.
5. **Fix `MAB-LOW-01` & `MAB-LOW-02`:** Lock original row in `correctAttendance` with `FOR UPDATE` and add explicit permission checks on `GET /billing/upi-config`.
6. **Execute live PostgreSQL verification:** Apply migration to staging DB, verify `NOBYPASSRLS`, run RLS isolation and concurrent transaction tests, and complete remaining UI actions (`MAB-MED-04`).
