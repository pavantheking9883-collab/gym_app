# M2: Manual UPI QR Payment, WhatsApp Sharing & Admin Verification

**Document Status:** Architecture & Planning Only (`NO IMPLEMENTATION AUTHORIZED`)  
**Milestone:** M2 — Members, Memberships & Payments  
**GST Context (`DEC-M2-04`):** Gym is currently **NOT GST REGISTERED** (`UNREGISTERED`, `GSTIN: NULL`); ordinary commercial receipts only.  
**Gateway Coexistence (`DEC-M2-01`):** Coexists alongside future `RAZORPAY` / `CASHFREE` gateway adapters (`PENDING OWNER CONFIRMATION`).

---

## 1. End-to-End Workflow Diagram

```mermaid
flowchart TD
    A["Owner/Admin configures Business Name, UPI ID, QR Image, WhatsApp #"] --> B["Member selects Plan (Server computes price_paise)"]
    B --> C["Member views Official QR + UPI ID + Payable Amount"]
    C --> D["Member pays via any UPI App (GPay/PhonePe/Paytm/BHIM)"]
    D --> E["Member submits UTR, Amount Paid, Date, Optional Screenshot in Gym App"]
    E --> F["Optional: Member taps 'Share on WhatsApp' (prefilled msg)"]
    E --> G["Submission enters PENDING_VERIFICATION"]
    G --> H{"Admin independently checks Business Bank/UPI Statement"}
    H -- "Credit Verified" --> I["Atomic Tx: Mark APPROVED, Record Payment, Activate Membership, Issue Ordinary Receipt, Audit Log, Notify Member"]
    H -- "Not Credited / Fraud" --> J["Mark REJECTED / FLAGGED (Reason required, Audit Log, Notify Member)"]
    H -- "Unclear" --> K["Mark NEEDS_INFORMATION (Member notified)"]
```

---

## 2. Business Owner UPI Configuration

- **Fields:** `business_display_name`, `upi_vpa`, `qr_media_asset_id` (uploaded to private/quarantine S3, MIME/extension/size validated, served via signed URL or verified CDN), `whatsapp_number` (E.164 with country code e.g. `+91...`), `status` (`ACTIVE` | `INACTIVE`), `effective_from`, `effective_until`.
- **Controls:**
  1. Only `GYM_OWNER` or explicitly authorized `GYM_ADMIN` can create/activate/deactivate UPI configs.
  2. Never expose bank account numbers, IFSC, or private credentials to members.
  3. Every config change is append-only/versioned and logged in `audit_logs`; historical `manual_upi_submissions` retain a snapshot/FK to the config version active at submission time so config updates never alter past payment records.
  4. **Multi-Tenancy:** Scoped by `gym_id` (and optional `branch_id` for multi-branch gyms) with PostgreSQL `FORCE RLS`.

---

## 3. Member UPI Payment Experience

1. Member selects plan -> server returns authoritative `payable_amount_paise`, `business_display_name`, active `upi_vpa`, and official QR image.
2. Member pays via any UPI app and submits inside the Gym App:
   - `utr_reference` (mandatory, normalized/trimmed, alphanumeric format validated)
   - `submitted_amount_paise` (mandatory)
   - `paid_at` / payment date (mandatory)
   - `screenshot_media_asset_id` (optional supporting evidence; MIME/size validated, stored in tenant S3 quarantine)
3. Server generates unique `submission_id` (UUIDv7) and `submission_code` (human-readable reference).
4. **Amount Mismatch, Partial & Excess Payment Policy:**
   - Never trust client-submitted amount as plan price.
   - **Partial Payment (`submitted < payable`):** Rejected at validation or routed to `NEEDS_INFORMATION` / `FLAGGED` — **never** auto-activates membership.
   - **Excess Payment (`submitted > payable`):** Routed to `FLAGGED` / exception review for Admin reconciliation — **never** auto-activates membership.

---

## 4. WhatsApp Receipt Sharing & PWA Limitations

- **Mechanism:** After in-app submission, Member sees a **Share on WhatsApp** CTA opening `https://wa.me/<business_whatsapp_digits>?text=<url_encoded_message>` with:
  - Member Name, Member ID, Submission ID, Plan Name, Amount (`₹`), UTR, and Payment Date.
  - **Never** include JWTs, internal secrets, or private signed URLs in the WhatsApp text.
- **PWA / Browser Limitations:**
  - `wa.me` links prefill **text only** — browsers/PWAs cannot programmatically attach a screenshot image inside WhatsApp. Sharing a screenshot requires a separate user-initiated action (e.g., Web Share API `navigator.share({ files })` where supported, or manual attachment in WhatsApp).
  - If WhatsApp is not installed, `wa.me` falls back to WhatsApp Web or app-store prompt; the browser cannot detect whether the user actually hit "Send".
- **Strict Non-Verification Rule:** WhatsApp is a **communication channel only**. Opening or sharing on WhatsApp (even if `whatsapp_shared_at` is recorded client-side) **never** marks a payment as verified. In-app submission is mandatory.

---

## 5. Admin Payment Verification Dashboard & Controls

- **Queue Display:** Member Name & ID, Plan, Server Payable Amount, Submitted Amount, UTR, Payment Date, Submission Timestamp, Screenshot preview (short-lived signed S3 URL), WhatsApp share timestamp (if any), and current status.
- **Critical Verification Rule:** Admin **must independently verify actual credit in the official business bank/UPI account statement** before approving. A screenshot, UTR string, or WhatsApp message is **not** proof of payment.
- **Authorization & Maker-Checker:**
  - Only `GYM_OWNER` or authorized `GYM_ADMIN` can approve/reject/flag. **Trainers are strictly denied (`403`)**.
  - Where a `STAFF` user submits/records on behalf of a member, the approver must be a different `GYM_ADMIN`/`GYM_OWNER` (maker-checker).
  - Rejection/Flagging requires a mandatory `reason`. Approver `user_id`, timestamp, and optional bank reconciliation note are recorded immutably.

- **Admin Controls for Partial & Excess Payments (`DEC-M2-09`):**
  - Only `GYM_OWNER` or explicitly authorized `GYM_ADMIN` can review `PARTIAL_PAYMENT_REVIEW` / `EXCESS_PAYMENT_REVIEW`, request remaining balance, approve authorized exceptions, initiate refunds, or apply excess to a future obligation (with recorded member consent). **Trainers are strictly denied (`403`)**.
  - All exception approvals, refunds, and excess adjustments write immutable `audit_logs`.

---

## 6. Manual UPI Payment State Machine

```mermaid
stateDiagram-v2
    [*] --> INITIATED: Member opens UPI checkout
    INITIATED --> SUBMITTED: Member submits UTR + details
    INITIATED --> EXPIRED: Timeout without submission
    INITIATED --> CANCELLED: Member cancels
    SUBMITTED --> PENDING_VERIFICATION: submitted == payable
    SUBMITTED --> PARTIAL_PAYMENT_REVIEW: submitted < payable
    SUBMITTED --> EXCESS_PAYMENT_REVIEW: submitted > payable
    SUBMITTED --> FLAGGED: Suspicious / invalid
    PENDING_VERIFICATION --> APPROVED: Admin verifies bank credit (atomic tx)
    PENDING_VERIFICATION --> REJECTED: Admin rejects (reason required)
    PENDING_VERIFICATION --> NEEDS_INFORMATION: Admin requests clarification
    PENDING_VERIFICATION --> FLAGGED: Suspected duplicate/fraud
    PARTIAL_PAYMENT_REVIEW --> PENDING_VERIFICATION: Remaining balance verified / linked
    PARTIAL_PAYMENT_REVIEW --> APPROVED: Authorized exception approved
    PARTIAL_PAYMENT_REVIEW --> REJECTED: Admin rejects (reason required)
    EXCESS_PAYMENT_REVIEW --> APPROVED: Verified + refund/consent-adjustment recorded
    EXCESS_PAYMENT_REVIEW --> REJECTED: Admin rejects (reason required)
    NEEDS_INFORMATION --> PENDING_VERIFICATION: Member updates info
    FLAGGED --> APPROVED: Owner/Admin resolves & verifies credit
    FLAGGED --> REJECTED: Owner/Admin rejects
```

- **Forbidden Transitions:** Direct member approval, screenshot/WhatsApp auto-approval, duplicate UTR acceptance, membership activation before `APPROVED`, or activation from `REJECTED`.
- **Atomic Approval Transaction (`runWithTenantContext`):** Using `SELECT ... FOR UPDATE` on `manual_upi_submissions`, atomically: (1) transition to `APPROVED` (preventing concurrent double-approval), (2) insert `payment_transactions` (`provider = 'MANUAL_UPI'`), (3) activate/extend `membership_subscriptions`, (4) generate Ordinary Commercial Receipt (`DEC-M2-04`), (5) insert immutable `audit_logs`, and (6) enqueue member notification.

---

## 7. Duplicate, Fraud & Tenant Controls

- **Duplicate UTR:** `UNIQUE(gym_id, provider, external_reference)` (normalized uppercase UTR) + cross-check against `payment_transactions` & active `manual_upi_submissions`.
- **Reused Screenshots:** Optional SHA-256 file hash stored on `media_assets` to flag duplicate screenshot uploads across submissions.
- **Malicious Uploads:** S3 quarantine prefix, MIME + magic-byte + extension + size validation (`S3StorageService`), short-lived signed URLs.
- **Concurrency & Tenant Isolation:** `SELECT ... FOR UPDATE` prevents two admins from approving concurrently; PostgreSQL `FORCE RLS` isolates all submissions, configs, and receipts by `gym_id`.

---

## 8. Ordinary Receipts, Notifications & Coexistence

- **Ordinary Commercial Receipt (`DEC-M2-04`):** Issued on `APPROVED`; contains receipt number, gym business name/contact, member details, plan, amount (`₹`), method (`MANUAL_UPI`), UTR, date, and `VERIFIED` status. **No GST tax invoice label, no GST breakdown.** Available in Member PWA + optional WhatsApp receipt share.
- **Notification Retry:** In-app + Web Push queued via BullMQ with retry/DLQ; notification failure never rolls back a committed payment approval.
- **Coexistence with `PaymentProvider`:** Unified `payment_orders` / `payment_transactions` ledger distinguishes `MANUAL_UPI`, `RAZORPAY`, `CASHFREE`, `CASH`, and `OTHER_APPROVED_OFFLINE_METHODS` without routing manual UPI through gateway webhook handlers.

---

## 9. Database Entity Requirements & Obligation Model (Documentation Only)

- **Payment Obligation vs. Submissions (1-to-Many):** A single `payment_orders` record represents the **membership payment obligation** (`payable_amount_paise`, `verified_amount_paise`, `remaining_due_paise`, `excess_amount_paise`, `refunded_amount_paise`, `adjusted_amount_paise`). Multiple `manual_upi_submissions` (`submitted_amount_paise`, `utr_reference`) may link to one `payment_orders` obligation when a member pays a remaining balance after a partial payment, with `SELECT ... FOR UPDATE` preventing double-counting and concurrent approval races.
- `gym_upi_configs` (`id`, `gym_id`, `branch_id`, `business_display_name`, `upi_vpa`, `qr_media_asset_id`, `whatsapp_number`, `status`, `effective_from`, `effective_until`) — `FORCE RLS`.
- `manual_upi_submissions` (`id`, `gym_id`, `member_id`, `order_id`, `upi_config_id`, `payable_amount_paise`, `submitted_amount_paise`, `verified_amount_paise`, `utr_reference`, `paid_at`, `screenshot_media_asset_id`, `screenshot_sha256`, `whatsapp_shared_at`, `status`, `resolution_type`, `member_consent_recorded_at`, `reviewed_by_user_id`, `reviewed_at`, `rejection_reason`) — `FORCE RLS`, `UNIQUE(gym_id, utr_reference)` where status not `REJECTED`/`CANCELLED`/`EXPIRED`.

---

## 9A. `DEC-M2-09` Owner Decision (`DEC-M2-09 — RESOLVED — OWNER DECISION CONFIRMED`)

- **Exact Payment:** `submitted == payable` -> `PENDING_VERIFICATION` -> Admin bank-credit verification -> atomic approval & activation.
- **Partial Payment:** `submitted < payable` -> `PARTIAL_PAYMENT_REVIEW` (multiple submissions per obligation allowed; remains pending until full payable verified; not auto-activated, not auto-deposit; Admin requests remaining balance or rejects; exceptions require `GYM_OWNER` or authorized `GYM_ADMIN` + audit).
- **Excess Payment:** `submitted > payable` -> `EXCESS_PAYMENT_REVIEW` (not auto-activated, no silent wallet credit; Admin verifies bank credit and chooses Refund, Carry-Forward with explicit member consent + authorized approval, or Hold).
- **Financial Integrity & Roles:** Verified credits, refunds, and adjustments are separately recorded; outstanding balance is computed from verified records; refunds never count as membership payments; `GYM_OWNER` and explicitly authorized `GYM_ADMIN` only; Trainers denied (`403`).

---

## 10. Test Scenarios (17 Required Cases)

1. Correct active UPI QR & payable amount display (`en`/`te`).
2. Invalid UTR format rejection.
3. Duplicate UTR rejection across submissions/transactions.
4. Amount mismatch (partial & excess) blocked from auto-activation.
5. Screenshot MIME/size/extension validation & S3 quarantine enforcement.
6. WhatsApp `wa.me` URL-encoded message generation without tokens/secrets.
7. WhatsApp not installed fallback (app remains functional).
8. Member abandoning WhatsApp still leaves in-app submission in `PENDING_VERIFICATION`.
9. Unauthorized role (`MEMBER`, `STAFF`) approval attempt returns `403`.
10. `TRAINER` financial verification/listing attempt returns `403`.
11. Concurrent admin approval race (`Promise.all`) allows exactly 1 approval and rejects/no-ops the second.
12. `REJECTED` submission never activates membership.
13. `APPROVED` submission atomically records payment, activates membership, creates receipt, and logs audit.
14. Cross-gym tenant isolation (Gym A cannot view/approve Gym B submissions or UPI configs).
15. `audit_logs` immutability (`UPDATE`/`DELETE` denied for `gym_app`).
16. Ordinary commercial receipt generation (no GST fields/labels).
17. Notification dispatch failure retries via BullMQ without affecting committed membership activation.
