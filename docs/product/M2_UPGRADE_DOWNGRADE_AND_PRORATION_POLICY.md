# M2: Membership Upgrade, Downgrade & Proration Policy (`DEC-M2-06`)

**Document Status:** **`DEC-M2-06 — RESOLVED — OWNER DECISION CONFIRMED`** (`NO IMPLEMENTATION AUTHORIZED`)  
**Membership Model:** Prepaid Fixed-Duration Memberships (not recurring auto-debit subscriptions)  
**GST Context (`DEC-M2-04`):** Gym is currently **NOT GST REGISTERED** (`UNREGISTERED`, `GSTIN: NULL`); zero GST is collected or adjusted.

---

## 1. Confirmed Upgrade Policy — Model 2 (Immediate Upgrade, Preserved `ends_at`)

- Eligible `ACTIVE` members may upgrade immediately to a higher-tier plan.
- **Original Expiry Preserved:** The existing membership's `ends_at` is **preserved** (no fresh full membership term is automatically granted).
- **Approved Integer-Paise Daily Proration Formula:**
  - `Unused Credit = round(Verified Net Amount Paid × Remaining Eligible Days / Total Eligible Membership Days)`
  - `Target Period Value = round(Target Plan Price × Remaining Eligible Days / Target Plan Total Days)`
  - `Upgrade Payable = max(0, Target Period Value − Unused Credit)`
- **Calculation & Rounding Rules:**
  - All arithmetic uses integer **paise** (`100 paise = ₹1`) with consistent half-up integer rounding (`Math.round`).
  - Unused credit is always based on the **actual verified net amount paid** (`gross - discount`), never the undiscounted catalogue price.
  - **Consistent Day-Counting:** Eligible days are counted in `Asia/Kolkata` calendar-day boundaries (`remaining_days = max(0, ceil((ends_at - effective_upgrade_at) / 86400s))` or consistent IST date-diff, applied identically to numerator and denominator).
  - `max(0, ...)` ensures payable never becomes negative and never auto-creates cash refunds or wallet balances.
  - Remaining `Upgrade Payable` must be collected and independently verified (`PaymentProvider` or `MANUAL_UPI`) **before** upgraded benefits are activated. If upgrade payment fails, expires, or is rejected, the existing `ACTIVE` membership and benefits remain intact.

---

## 2. Upgrade Credit Restrictions

The calculated `Unused Credit`:

1. Is valid **only** for the specific upgrade transaction.
2. Cannot be withdrawn as cash.
3. Cannot be transferred to another member.
4. Cannot be converted into an automatic wallet balance.
5. Cannot be reused across multiple upgrade requests.
6. Must be consumed atomically when the upgrade completes, and remain unused if the upgrade payment fails or expires.

---

## 3. Confirmed Downgrade Policy

- **Default Timing:** Next renewal, effective at the existing membership's `ends_at`, recorded as an **`UPCOMING`** subscription.
- **No Automatic Mid-Term Refund / Wallet Credit:** No automatic cash refund or silent wallet credit is created for mid-term downgrade requests.
- **Exceptional Immediate Downgrade:** Requires explicit **`GYM_OWNER`** approval with documented reason and immutable `audit_logs`.
- Accepted unpaid `UPCOMING` downgrades may be cancelled before taking effect; membership history preserves effective date and reason.

---

## 4. Payment, Entitlement Safety & Concurrent Operations

- **Atomic Separation:** Upgrade payment records (`payment_orders`, `payment_transactions`) remain separate from original purchase records. Every change records `old_plan_id`, `new_plan_id`, `original_ends_at`, `unused_credit_paise`, `target_period_value_paise`, `payable_paise`, `payment_order_id`, and final status.
- **Concurrency & Race-Condition Protections (`SELECT ... FOR UPDATE` + `Idempotency-Key`):**
  1. **Two Simultaneous Upgrade Requests:** Row lock on `membership_subscriptions` + partial unique index allowing at most one open plan-change order per subscription blocks the second request.
  2. **Upgrade While Renewal Is Pending:** Blocked until the pending renewal order is settled, cancelled, or expired.
  3. **Upgrade While Downgrade Is Scheduled (`UPCOMING`):** Member/Admin must cancel the unpaid `UPCOMING` downgrade (or system supersedes it explicitly with audit log) before initiating an upgrade.
  4. **Payment Succeeds After Request Expires/Cancels:** Recorded safely in `payment_transactions` without activating a second/stale upgrade; routed to Admin review / `DEC-M2-05` refund handling.
  5. **Duplicate Payment Webhooks:** `payment_webhook_events` `UNIQUE(provider, provider_event_id)` + `SELECT ... FOR UPDATE` guarantees a single verified payment never activates two upgrades.
  6. **Membership Expiry During Upgrade Processing:** Server re-validates `status == 'ACTIVE'` and `remaining_days > 0` inside the activation transaction; if expired mid-flight, routes to Admin review / refund rather than activating an expired upgrade.

---

## 5. Authorization & Audit (RBAC)

- **`MEMBER`:** May request eligible upgrades or schedule next-renewal downgrades.
- **Authorized `GYM_ADMIN`:** May process standard upgrades within granted permissions.
- **`GYM_OWNER`:** Controls exceptional immediate downgrades and manual financial adjustments.
- **`TRAINER`:** Strictly denied (`403`) from changing plan pricing, approving financial adjustments, or issuing refunds.
- All plan changes produce immutable `membership_history` and `audit_logs` records, preserving original purchase and financial history.

---

## 6. Validated `INR` Examples (Zero GST per `DEC-M2-04`)

### Example 1 — Standard Upgrade (Model 2)

- Basic plan: `₹3,000` (`300000` paise) for `90` days; Premium plan: `₹6,000` (`600000` paise) for `90` days; Remaining eligible days: `60`.
- `Unused Credit = round(300000 × 60 / 90) = 200000` paise (**`₹2,000`**).
- `Target Period Value = round(600000 × 60 / 90) = 400000` paise (**`₹4,000`**).
- **Upgrade Payable:** `max(0, 400000 - 200000) = 200000` paise (**`₹2,000`**). Original `ends_at` preserved.

### Example 2 — Discounted Membership Upgrade (Model 2)

- Basic catalogue price: `₹3,000`; **Actual verified net amount paid: `₹2,400`** (`240000` paise); Premium plan: `₹6,000` for `90` days; Remaining eligible days: `60`.
- `Unused Credit = round(240000 × 60 / 90) = 160000` paise (**`₹1,600`**).
- `Target Period Value = round(600000 × 60 / 90) = 400000` paise (**`₹4,000`**).
- **Upgrade Payable:** `max(0, 400000 - 160000) = 240000` paise (**`₹2,400`**). Original `ends_at` preserved.
