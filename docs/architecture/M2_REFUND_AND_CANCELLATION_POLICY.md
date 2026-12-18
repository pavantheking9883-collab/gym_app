# M2: Refund & Cancellation Policy (`DEC-M2-05`)

**Document Status:** **`DEC-M2-05 — RESOLVED — OWNER DECISION CONFIRMED`** (`NO IMPLEMENTATION AUTHORIZED`)  
**Milestone:** M2 — Members, Memberships & Payments  
**GST Context (`DEC-M2-04`):** Gym is currently **NOT GST REGISTERED** (`UNREGISTERED`, `GSTIN: NULL`); zero GST is collected or refunded.  
**Manual UPI Context (`DEC-M2-09`):** Preserves resolved partial/excess rules; refunds never count as successful membership payments.

---

## 1. Confirmed Owner Policy Rules (A–I)

### A. Refund Before Membership Start (`now < starts_at`)

- Verified payment is eligible for a **100% refund** if cancellation is requested before `starts_at`.
- **Administrative deduction:** `₹0`.
- Membership remains inactive; refund must follow the authorized refund workflow.

### B. 48-Hour Grace Period

- **100% refund** is permitted within **48 hours** after `starts_at` **only if the member has zero attendance/check-ins**.
- **Administrative deduction:** `₹0`.
- If any check-in exists, the grace-period condition is **not** satisfied.
- **Strict Integrity Rule:** Attendance history must **never** be deleted or manipulated to qualify for a refund.

### C. After the Grace Period

- **No automatic refund** after 48 hours or after any check-in.
- **No automatic pro-rata refund** for unused membership days.
- Exceptional refund requests require explicit **`GYM_OWNER`** approval, a documented reason, and an immutable `audit_logs` record.

### D. Duplicate Payments

- Independently verify both transactions in gateway/bank records.
- Refund **100%** of the verified duplicate payment.
- Never create a second membership entitlement for a duplicate transaction.

### E. Verified Payment Without Membership Activation

- Eligible for a **100% refund** after authorized review; membership remains inactive; refund tracked until actual settlement.

### F. Discounted Memberships & Bundles

- Refund **cannot exceed** the actual verified net amount received (`gross - discount`); promotional discounts are never refunded as cash.
- Prevent double refunds across bundle components; document component-level usage and allocation before calculating any exceptional bundle refund.
- **No Invented Allocation:** Where no documented component price allocation exists, **escalate for `GYM_OWNER` review**.

### G. Administrative Deductions

- Initial administrative deduction: **`₹0`**. No processing fees or cancellation deductions may be introduced without a future explicit owner decision and applicable legal review.

### H. Refund Authorization

- **`GYM_OWNER`:** May approve eligible refunds and all exceptional post-grace-period cases.
- **Explicitly Authorized `GYM_ADMIN`:** May process standard eligible refunds within granted financial permissions (maker-checker applies where initiated by another staff/admin).
- **Post-Grace-Period Exceptions:** Strictly require **`GYM_OWNER`** approval.
- **`TRAINER`:** Strictly denied (`403`) from requesting, initiating, or approving refunds.

### I. Manual UPI Refunds

- Verify original incoming payment first.
- Record outgoing bank/UPI refund transaction reference (**UTR**), refund amount, date, recipient confirmation (where available), approver, and evidence.
- Mark `REFUNDED` **only** after actual bank/UPI settlement is independently confirmed. A screenshot or refund request alone is **not** settlement proof.

---

## 2. Worked Examples (Hypothetical `INR` — Zero GST per `DEC-M2-04`)

| Field                            | Example 1: Pre-Start / 48h Zero-Check-In (Coupon Used) | Example 2: Verified Duplicate Payment |
| :------------------------------- | :----------------------------------------------------: | :-----------------------------------: |
| Gross Membership Price           |                         ₹3,000                         |                ₹2,500                 |
| Discount (Coupon/Promo)          |                         - ₹500                         |                  ₹0                   |
| **Verified Net Amount Received** |                       **₹2,500**                       |      **₹2,500** (duplicate txn)       |
| Approved Deduction               |                           ₹0                           |                  ₹0                   |
| **Final Refund Amount**          |                  **₹2,500 (`100%`)**                   |          **₹2,500 (`100%`)**          |

---

## 3. Financial Integrity, Access Lifecycle & Concurrency

- **Financial Integrity:** Refunds cannot exceed verified net money received; duplicate refunds prevented via `UNIQUE(gym_id, idempotency_key)` + `SELECT ... FOR UPDATE`; refunds never count as successful membership payments; original payment and refund records remain separate; historical payment, membership, and attendance records are never deleted.
- **Membership Access & Refund Lifecycle:**
  - A cancellation request does **not** itself cancel membership.
  - Refund approval does **not** mean refund settlement.
  - Membership cancellation and refund settlement are separate, coordinated operations.
  - **Do not revoke QR/attendance access merely because a refund was requested or approved.** Apply final membership cancellation/access changes (`membership_subscriptions.status -> REFUNDED` / `CANCELLED`) according to the approved cancellation workflow and confirmed refund outcome.
  - `SELECT ... FOR UPDATE` prevents races between activation, attendance check-in, and refund settlement.

---

## 4. Refund State Machine

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: Member/Admin requests refund
    REQUESTED --> UNDER_REVIEW: Admin opens review
    REQUESTED --> CANCELLED: Requester withdraws before approval
    UNDER_REVIEW --> APPROVED: Owner / Authorized Admin approves
    UNDER_REVIEW --> REJECTED: Owner / Authorized Admin rejects (reason required)
    APPROVED --> INITIATED: Gateway Refund API or Manual Bank Transfer started
    INITIATED --> PROCESSING: Awaiting gateway/bank settlement
    PROCESSING --> REFUNDED: Gateway webhook / Bank UTR settlement confirmed
    PROCESSING --> PARTIALLY_REFUNDED: Partial amount settled
    PROCESSING --> FAILED: Transfer/gateway failed (retryable)
    FAILED --> INITIATED: Authorized retry
```

- `REFUNDED` means **actual settlement confirmation** only.

---

## 5. Consumer Protection & Pre-Production Legal Review

- The refund and cancellation policy must be **clearly disclosed to members before purchase**.
- This policy does **not** claim to override applicable Indian consumer protection laws or statutory rights.
- **Pre-Production Requirement:** Legal review of the final customer-facing refund & cancellation terms is required prior to production go-live.
