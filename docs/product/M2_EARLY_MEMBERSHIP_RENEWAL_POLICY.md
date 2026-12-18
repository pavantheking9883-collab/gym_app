# M2: Early Membership Renewal Policy (`DEC-M2-07`)

**Document Status:** **`DEC-M2-07 — RESOLVED — OWNER DECISION CONFIRMED`** (`NO IMPLEMENTATION AUTHORIZED`)  
**Milestone:** M2 — Members, Memberships & Payments  
**Related Decisions:** `DEC-M2-04` (Zero GST), `DEC-M2-05` (Refunds), `DEC-M2-06` (Model 2 Upgrades / Next-Renewal Downgrades), `DEC-M2-09` (Manual UPI)

---

## 1. Confirmed Owner Policy Decisions (A–D)

### A. Renewal Model — Model 2: Sequential Renewal

- Early renewal is permitted while the current membership is `ACTIVE` or `EXPIRING`.
- Payment is collected and verified immediately; the next membership is created as **`UPCOMING`**.
- **100% Validity Preserved:** The renewed membership starts at `00:00:00 Asia/Kolkata` on the calendar day immediately following the existing membership's final valid day (`next.starts_at = current.ends_at_exclusive`), with zero gap and zero overlap.
- _Example:_ Existing membership valid through `31 March` -> next membership starts `1 April` at `00:00:00 Asia/Kolkata`.

### B. Maximum Queued Renewals — One (1)

- **Maximum one (1)** unresolved `UPCOMING` renewal entitlement per member at a time.
- A second queued renewal is **blocked** while an unresolved `UPCOMING` renewal exists.
- A new renewal may be requested only after the existing `UPCOMING` renewal is activated, cancelled, or otherwise resolved.
- Enforced transactionally (`SELECT ... FOR UPDATE` + partial unique constraint) so simultaneous requests or duplicate payments never create multiple queued renewals or duplicate validity.

### C. Membership Duration — Explicit Duration Types

Every `membership_plans` record must explicitly declare `duration_type` and `duration_value` (never inferred from display labels like `"3 months"`):

- **`CALENDAR_MONTHS`:**
  - `1` calendar month from `1 April` starts `1 April` and ends exclusively at `1 May` (`[1 Apr, 1 May)`).
  - `3` calendar months from `1 April` ends exclusively at `1 July` (`[1 Apr, 1 Jul)`).
  - **Month-End Clamping:** Where the target month lacks the corresponding day (e.g., `31 Jan + 1 month`), clamp to the last day of the target month (`28 Feb`, or `29 Feb` in leap years). Never silently convert calendar months into fixed `30`-day periods.
- **`FIXED_DAYS`:**
  - Exact number of calendar days (e.g., `90` days starting `1 April` covers `90` full IST calendar days, ending exclusively at `30 June 00:00:00+05:30` — valid through `29 June`).

### D. Expired Membership — Manual UPI Renewal

- For an already-expired membership, the new membership starts on the **`Asia/Kolkata` calendar date of successful independent payment verification** (never backdated automatically).
- Original bank-credit/payment date and verification timestamp are preserved separately.
- No membership entitlement is granted before independent verification; failed or rejected payments activate nothing.
- _Example:_ Payment submitted `10 April`, bank credit verified `11 April` -> membership starts `11 April 00:00:00 Asia/Kolkata` and validity is calculated from `11 April`.

---

## 2. Date & Time Integrity

- **Business Timezone:** `Asia/Kolkata` (`UTC+05:30`, zero DST).
- **Canonical Storage:** UTC `TIMESTAMPTZ` in PostgreSQL representing half-open IST intervals `[starts_at, ends_at_exclusive)`.
- Sequential renewals start **exactly** at `previous.ends_at_exclusive` (zero 1-day gaps, zero overlaps). Consistent date arithmetic is shared across API, database, and UI.

---

## 3. Payment & Concurrency Safeguards

- `SELECT ... FOR UPDATE` on `membership_subscriptions` during renewal order creation & activation.
- `Idempotency-Key` on `POST /payments/orders` + `payment_webhook_events` `UNIQUE(provider, provider_event_id)`.
- Maximum **1** unresolved `UPCOMING` renewal and maximum **1** open `PENDING_PAYMENT` renewal order per `(gym_id, member_id)`.
- Payment success arriving after order cancellation/expiry is safely recorded and routed to Admin review / `DEC-M2-05` refund (never creates duplicate entitlements).
- Failed, pending, expired, or rejected payments never create `ACTIVE` or `UPCOMING` entitlements.
- Every renewal writes immutable `membership_history` and `audit_logs`.

---

## 4. Validated `INR` Worked Examples (Zero GST per `DEC-M2-04`)

|  #  | Scenario                                                                                    | Payment Date | Verification Date |              Start Date (IST)              | Exclusive Expiry Date (IST) |          Valid Through (IST)           |
| :-: | :------------------------------------------------------------------------------------------ | :----------: | :---------------: | :----------------------------------------: | :-------------------------: | :------------------------------------: |
|  1  | Active (valid through 31 Mar), early renewal (`₹3,000`, `FIXED_DAYS: 90`) on 15 Mar         |    15 Mar    | 15 Mar (Gateway)  |           **1 Apr** (`UPCOMING`)           |  **30 Jun** (`00:00 IST`)   |               **29 Jun**               |
|  2  | Last valid day renewal on 31 Mar (`₹3,000`, `CALENDAR_MONTHS: 3`)                           |    31 Mar    | 31 Mar (Gateway)  |           **1 Apr** (`UPCOMING`)           |   **1 Jul** (`00:00 IST`)   |               **30 Jun**               |
|  3  | Expired 31 Mar, `MANUAL_UPI` submitted 10 Apr, verified 11 Apr (`₹3,000`, `FIXED_DAYS: 90`) |    10 Apr    |  11 Apr (Admin)   |           **11 Apr** (`ACTIVE`)            |  **10 Jul** (`00:00 IST`)   |               **9 Jul**                |
|  4  | Two simultaneous early renewal requests on 15 Mar                                           |    15 Mar    |      15 Mar       | **1st succeeds (`UPCOMING`); 2nd blocked** |              —              |       Max 1 `UPCOMING` enforced        |
|  5  | Active Basic (through 31 Mar), renews 20 Mar onto Premium (`₹6,000`, `CALENDAR_MONTHS: 3`)  |    20 Mar    |      20 Mar       |       **1 Apr** (`UPCOMING` Premium)       |   **1 Jul** (`00:00 IST`)   | **30 Jun** (Basic active until 31 Mar) |
