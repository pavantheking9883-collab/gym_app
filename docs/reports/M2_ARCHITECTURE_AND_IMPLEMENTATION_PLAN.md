# M2 — Members, Memberships & Payments

## Architecture, Security & Implementation Plan (Refined)

**Project:** Gym Management & Fitness Platform  
**M1 Status:** `CONDITIONALLY ACCEPTED` (per [M1_INDEPENDENT_REAUDIT_REPORT.md](./M1_INDEPENDENT_REAUDIT_REPORT.md))  
**M2-A Status:** `ACCEPTED` (Database schema, `FORCE RLS`, composite tenant FKs, and `payment_webhook_events` isolation verified)  
**M2-B1 Status:** `ACCEPTED` (`20261216000004_m2_b1_auth_foundation` & `RedisOtpChallengeStore` verified)  
**M2-B2 Status:** `ACCEPTED` (`POST /api/v1/auth/otp/request` & `/verify` + `IdentityResolutionService`)  
**M2-B3 Status:** `IMPLEMENTED — AWAITING INDEPENDENT SECURITY AUDIT` (`EdDSA` JWT, `JwtAuthGuard`, rotating refresh sessions, staff OTP denial, authenticated `PHONE_CHANGE`)  
**M2-B4–F Status:** `PLANNING ONLY — IMPLEMENTATION NOT AUTHORIZED` (See [M2_B_IDENTITY_AUTHENTICATION_ARCHITECTURE.md](../architecture/M2_B_IDENTITY_AUTHENTICATION_ARCHITECTURE.md), [M2_B_AUTHENTICATION_THREAT_MODEL.md](../security/M2_B_AUTHENTICATION_THREAT_MODEL.md), [M2_B_AUTHENTICATION_TEST_MATRIX.md](../testing/M2_B_AUTHENTICATION_TEST_MATRIX.md), and [M2_B_IMPLEMENTATION_PLAN.md](../implementation/M2_B_IMPLEMENTATION_PLAN.md))  
**Decision Register:** [M2_PRE_IMPLEMENTATION_DECISION_REGISTER.md](./M2_PRE_IMPLEMENTATION_DECISION_REGISTER.md)  
**Scope Alignment Note:** M2 consolidates **Identity/Auth, Member Lifecycle, Membership Engine, and Payment Processing/Reconciliation**. **Freeze Requests & Guest Passes** remain in `M13`; **Diet Plans Marketplace & Monetization** remains in `M7.1`/`M7.2`.

---

## 1. Executive Summary

M2 delivers the identity, member lifecycle, membership, and payment foundation across `apps/api`, `packages/database`, `packages/validation`, `packages/api-client`, `apps/member-pwa`, `apps/admin`, and `apps/trainer-portal`. This refinement separates the **Member Account Lifecycle** from the **Membership Lifecycle**, defines distinct **Order / Transaction / Refund / Activation** state machines, specifies **Offline Cash & UPI Controls**, clarifies **`OtpProvider`** as an unimplemented M2 abstraction, and establishes clean non-redundant database boundaries.

---

## 2. Existing Repository Baseline

- **Database (`packages/database/prisma/schema.prisma`):** Contains only `Gym` (`gyms`), `TenantIsolationProbe` (`tenant_isolation_probes`), and `AuditLog` (`audit_logs`), with migrations `20261215000001_m1_rls_foundation` and `20261215000002_m1_revoke_migrations_grants` applied.
- **API (`apps/api`):** Contains `HealthModule`, `RedisService`, `S3StorageService`, `RealtimeGateway` (origin check only), `ThrottlerGuard`, Pino redaction, `AllExceptionsFilter`, `CorrelationAndEnvelopeInterceptor`, and 13 empty module placeholders in `domain-boundaries.module.ts`.
- **Not Yet Implemented in M1:** `OtpProvider`, `PaymentProvider`, JWT/Auth guards, MFA, and all M2 domain tables.

---

## 3. Reusable M1 Components

| Component                | Location                                  | Reuse in M2                                                                                 |
| :----------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------------ |
| Tenant Context & UUIDv7  | `packages/database/src/tenant-context.ts` | `generateUuidV7()` for PKs; `runWithTenantContext()` for all tenant-scoped transactions     |
| Core Types & Roles       | `packages/types/src/index.ts`             | `RoleCode` (6 roles), `AuthenticatedPrincipal`, `ApiResponse`, `ApiErrorResponse`, `Locale` |
| Shared Validation        | `packages/validation/src/index.ts`        | Zod schemas for OTP, profiles, plans, orders, offline payments                              |
| Localization (`en`/`te`) | `packages/localization/src/*`             | Extend dictionaries + `formatInr(amountPaise, locale)`                                      |
| UI Design System         | `packages/ui/src/*`                       | `SurfaceCard`, `LoadingState`, `EmptyState`, `ErrorState`, Light/Dark tokens                |
| API Client               | `packages/api-client/src/index.ts`        | Typed M2 endpoints + `getAccessToken` & `Accept-Language`                                   |
| Redis & Rate Limiting    | `apps/api/src/infra/redis.service.ts`     | OTP hash storage, brute-force/SMS rate limits, idempotency locks                            |
| Audit Log Table          | `audit_logs` (PostgreSQL RLS)             | Append-only `INSERT` for auth, lifecycle, plans, payments, refunds                          |

---

## 4. Authentication & Member Lifecycle Design

### 4.1 Authentication Architecture (`OtpProvider` Is Planned, Not Yet Implemented)

> **DEC-M2-02 — OWNER DECISION CONFIRMED: PHONE + OTP PRIMARY MEMBER AUTHENTICATION; PASSWORD OPTIONAL FUTURE CAPABILITY.**  
> **DEC-M2-03 — OWNER DECISION CONFIRMED: MANDATORY TOTP MFA FOR GYM_OWNER, GYM_ADMIN AND TRAINER.**

M1 does **not** implement authentication. M2 introduces the single unified authentication system:

- **`OtpProvider` Abstraction (Planned M2 Component):** Provider-independent interface (`sendOtp(phone, code, templateId)`) — **not yet implemented in M1**. Exact SMS/DLT vendor selection and credentials remain a separate pending owner decision.
- **Phone OTP Member Auth (`DEC-M2-02`):**
  1. Member enters registered phone number (E.164); server initiates OTP via `OtpProvider` with **uniform anti-enumeration responses**.
  2. 6-digit CSPRNG OTP stored exclusively as salted SHA-256 hash in Redis (`5-min` TTL, max `3` attempts, single-use replay prevention; never stored/logged in plaintext).
  3. **Brute-Force & SMS-Bombing Protection:** Redis sliding-window rate limits per phone (`max 3 OTPs / 10 min`, `60s` resend cooldown) and per IP, plus `15-min` lockout on repeated failures.
  4. **Sessions & Revocation:** Short-lived JWT Access Token (`15 min`) + rotating `HttpOnly; Secure; SameSite=Lax` Refresh Token (`refresh_tokens` with `family_id` reuse revocation). Supports per-device and `Revoke All` session revocation (triggers `clearPwaCachesOnLogout()`).
  5. **Optional Password / Passkey:** Deferred as future capability; when introduced, must never bypass OTP verification, recovery controls, or device policies.
  6. **Phone Change & Account Recovery:** Changing a phone number requires fresh authenticated session + OTP verification on the **new** phone (plus existing-channel/admin verification where needed); unauthenticated users can never take over an account by entering another phone number.
- **Mandatory Staff TOTP MFA (`DEC-M2-03`):**
  1. **Scope:** Mandatory TOTP MFA for `GYM_OWNER`, `GYM_ADMIN`, and `TRAINER`. Members are **not** forced to configure TOTP MFA in the initial release.
  2. **2-Step Flow:** Primary credential verification issues a **restricted session** (`MFA_PENDING` or `MFA_ENROLLMENT_REQUIRED`) that **cannot** access any protected application endpoints. Full authorized access is granted only after TOTP verification (with a defined first-time enrollment deadline).
  3. **TOTP Security:** Standard authenticator-app compatibility (RFC 6238), CSPRNG secret generation, **encrypted at rest** (never logged), TOTP replay prevention within the accepted time window, rate-limited failed MFA attempts, hashed single-use recovery codes, and authorized `GYM_OWNER`/`GYM_ADMIN` MFA reset (never silent bypass). All enrollment, verification, recovery, and reset events are written to `audit_logs`.

### 4.2 Member Account Lifecycle (Decoupled from Membership Expiry)

**Crucial Rule:** Membership expiry does **not** deactivate or suspend the member's account. A member with an `EXPIRED` membership keeps an `ACTIVE` account so they can log in, view history/reports, and purchase a renewal.

| State        | Meaning                                               | Allowed Transitions & Triggers                                                | Authorization                        | Audit Event                         |
| :----------- | :---------------------------------------------------- | :---------------------------------------------------------------------------- | :----------------------------------- | :---------------------------------- |
| `LEAD`       | Prospective visitor/trial inquiry                     | `-> REGISTERED` (Admin/Staff converts lead or member registers)               | `ADMIN` / `STAFF`                    | `MEMBER_LEAD_CREATED` / `CONVERTED` |
| `REGISTERED` | Auth account created, OTP verified                    | `-> ONBOARDING` (first login / profile init)                                  | `MEMBER` / `ADMIN`                   | `MEMBER_REGISTERED`                 |
| `ONBOARDING` | Completing profile, emergency contact & DPDP consents | `-> ACTIVE` (required profile + consent submitted)                            | `MEMBER` / `ADMIN`                   | `MEMBER_ONBOARDED`                  |
| `ACTIVE`     | Normal standing account                               | `-> INACTIVE` (member/admin deactivation), `-> SUSPENDED` (admin policy hold) | `ADMIN` / `MEMBER` (self-deactivate) | `MEMBER_DEACTIVATED` / `SUSPENDED`  |
| `INACTIVE`   | Voluntarily deactivated / dormant                     | `-> REACTIVATED` (`-> ACTIVE` on return)                                      | `ADMIN` / `MEMBER`                   | `MEMBER_REACTIVATED`                |
| `SUSPENDED`  | Admin-blocked account (abuse/chargeback)              | `-> REACTIVATED` (`-> ACTIVE` after review)                                   | `GYM_OWNER` / `GYM_ADMIN`            | `MEMBER_UNSUSPENDED`                |

Duplicate detection enforced via `UNIQUE(gym_id, phone)` and `UNIQUE(gym_id, email)` on `users`.

---

## 5. Membership Engine & Business Rules

### 5.1 Plan Configuration (`membership_plans`)

Supports explicit `duration_type` (`CALENDAR_MONTHS` with month-end clamping, or `FIXED_DAYS` exact days) and `duration_value` (never inferred from display labels) across `MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `ANNUAL`, and `CUSTOM` plans, with `price_paise` (`BIGINT`), optional `promo_price_paise`, `effective_from`/`effective_until`, `is_active`, and localized (`en`/`te`) descriptions & benefits. **Plan Price Changes:** Modifying a plan's price applies only to new orders; existing `ACTIVE` or `UPCOMING` subscriptions remain grandfathered at their purchased price.

### 5.2 Membership Lifecycle State Machine

| State             | Triggering Event                                                | Allowed Next States                                                        | Authorization                       | Audit Event                    |
| :---------------- | :-------------------------------------------------------------- | :------------------------------------------------------------------------- | :---------------------------------- | :----------------------------- |
| `PENDING_PAYMENT` | Order created; awaiting payment                                 | `-> ACTIVE`, `-> UPCOMING`, `-> CANCELLED` (timeout/fail)                  | System (Webhook) / `ADMIN`          | `SUBSCRIPTION_CREATED`         |
| `UPCOMING`        | Early renewal paid while current is `ACTIVE`                    | `-> ACTIVE` (at prior `ends_at`), `-> CANCELLED`, `-> REFUNDED`            | System (Scheduler) / `ADMIN`        | `SUBSCRIPTION_QUEUED`          |
| `ACTIVE`          | Payment verified (or admin manual grant)                        | `-> EXPIRING`, `-> EXPIRED`, `-> CANCELLED`, `-> SUSPENDED`, `-> REFUNDED` | System / `ADMIN`                    | `SUBSCRIPTION_ACTIVATED`       |
| `EXPIRING`        | Within configurable window (e.g., `<= 7 days` before `ends_at`) | `-> ACTIVE` (renewed), `-> EXPIRED`, `-> CANCELLED`, `-> SUSPENDED`        | System                              | `SUBSCRIPTION_EXPIRING_NOTICE` |
| `EXPIRED`         | `now() >= ends_at`                                              | Terminal (new purchase creates new subscription)                           | System                              | `SUBSCRIPTION_EXPIRED`         |
| `CANCELLED`       | Member/Admin cancels before/during term                         | Terminal                                                                   | `ADMIN` / `MEMBER` (pending policy) | `SUBSCRIPTION_CANCELLED`       |
| `SUSPENDED`       | Admin administrative hold                                       | `-> ACTIVE` (reinstated), `-> CANCELLED`                                   | `GYM_OWNER` / `GYM_ADMIN`           | `SUBSCRIPTION_SUSPENDED`       |
| `REFUNDED`        | Approved refund settled                                         | Terminal                                                                   | `GYM_OWNER` / authorized `ADMIN`    | `SUBSCRIPTION_REFUNDED`        |

### 5.3 Membership Business Rules

- **Early Renewal (`DEC-M2-07 — RESOLVED — OWNER DECISION CONFIRMED`):** **Model 2 (Sequential Renewal)** queued as `UPCOMING` starting at `current.ends_at_exclusive` (`00:00:00 Asia/Kolkata` half-open interval `[starts_at, ends_at_exclusive)`, zero gap/overlap), max **1** unresolved `UPCOMING` renewal per member, explicit `CALENDAR_MONTHS`/`FIXED_DAYS` duration types. See [M2_EARLY_MEMBERSHIP_RENEWAL_POLICY.md](../product/M2_EARLY_MEMBERSHIP_RENEWAL_POLICY.md).
- **Renewal After Expiry:** Starts on the `Asia/Kolkata` calendar date of independent payment verification (for `MANUAL_UPI`, verification date, not submission date; never backdated automatically).
- **Overlapping Subscriptions:** At most one `ACTIVE` primary subscription per `(gym_id, member_id)` enforced via partial unique index; early renewals queue as `UPCOMING`.
- **Upgrade / Downgrade (`DEC-M2-06 — RESOLVED — OWNER DECISION CONFIRMED`):** Immediate upgrade under **Model 2** (preserving original `ends_at`, integer-paise daily proration on verified net paid, transaction-specific credit, payable verified before benefits) and next-renewal-only downgrade (`UPCOMING` at `ends_at`, `GYM_OWNER`-only exceptional immediate override, no silent wallet credit). See [M2_UPGRADE_DOWNGRADE_AND_PRORATION_POLICY.md](../product/M2_UPGRADE_DOWNGRADE_AND_PRORATION_POLICY.md).
- **Cancellation:** Stops future auto-renewal/reminders; access policy (immediate vs. end-of-term) governed by refund/cancellation decision (`DEC-M2-05`).
- **Excluded:** Freeze requests & guest passes remain in `M13`.

---

## 6. Payment Architecture & Offline Controls

> **DEC-M2-01 — PENDING — AWAITING EXPLICIT OWNER PROVIDER SELECTION** _(Provisional Recommendation: Razorpay `8.525/10` vs. Cashfree `8.175/10`, pending unregistered-GST KYC & written pricing confirmation)._  
> Provider-independent `PaymentProvider` interface with isolated adapters (`RazorpayPaymentProvider` / `CashfreePaymentProvider`) and zero provider SDK leakage into domain services. `MANUAL_UPI` remains completely independent of either gateway. See [DEC_M2_01_PAYMENT_PROVIDER_COMPARISON.md](../architecture/DEC_M2_01_PAYMENT_PROVIDER_COMPARISON.md).

### 6.1 Separate Payment State Machines

1. **Orders (`payment_orders`):** `CREATED` -> `PENDING` -> `PAID` | `FAILED` | `EXPIRED` (timeout, e.g., 30 min) | `CANCELLED`.
2. **Payment Transactions (`payment_transactions`):** `INITIATED` -> `AUTHORIZED` -> `CAPTURED` | `FAILED` | `DISPUTED`.
3. **Refunds (`refund_records`):** `REQUESTED` -> `UNDER_REVIEW` -> `APPROVED` -> `INITIATED` -> `PROCESSING` -> `REFUNDED` (plus `REJECTED`, `FAILED`, `PARTIALLY_REFUNDED`, `CANCELLED`; **`DEC-M2-05 — RESOLVED — OWNER DECISION CONFIRMED`** — see [M2_REFUND_AND_CANCELLATION_POLICY.md](../architecture/M2_REFUND_AND_CANCELLATION_POLICY.md)). Marked `REFUNDED` only after gateway settlement or Manual UPI bank payout UTR confirmation; refund request/approval alone does not prematurely revoke QR/attendance access.
4. **Membership Activation:** Triggered **exclusively** inside the same PostgreSQL `runWithTenantContext` transaction (`SELECT ... FOR UPDATE` on `payment_orders`) that transitions `payment_orders` to `PAID` after trusted server-side verification.

### 6.2 Edge Cases, Concurrency & Idempotency

- **Duplicate Webhooks:** `payment_webhook_events` stores `UNIQUE(provider, provider_event_id)`; duplicate deliveries return `200 OK` without re-processing.
- **Invalid Webhook Signatures:** Rejected immediately with `401/400` using raw-body HMAC-SHA256 verification and logged as security alert.
- **Concurrent Confirmations:** Row-level lock (`FOR UPDATE`) on `payment_orders` serializes webhook vs. server-poll confirmation; second transaction observes `PAID` and exits cleanly.
- **Reconciliation Discrepancies:** Nightly/on-demand reconciliation job compares gateway settlements against `payment_transactions` and flags mismatches (`RECONCILIATION_MISMATCH`) in `audit_logs` for Admin review.

### 6.3 Offline & Manual UPI QR Payment Controls (`MANUAL_UPI`, `CASH`)

- **Member Manual UPI QR + WhatsApp Flow (`MANUAL_UPI`):** Members view active gym UPI ID / QR, pay via any UPI app, submit `utr_reference` + amount + date (+ optional screenshot) in-app, and optionally share prefilled details via WhatsApp. **WhatsApp is strictly a communication channel, never a verification source.** Amount mismatches route to `PARTIAL_PAYMENT_REVIEW` / `EXCESS_PAYMENT_REVIEW` (`DEC-M2-09 — RESOLVED — OWNER DECISION CONFIRMED`). See [M2_MANUAL_UPI_PAYMENT_AND_ADMIN_VERIFICATION.md](../architecture/M2_MANUAL_UPI_PAYMENT_AND_ADMIN_VERIFICATION.md).
- **Coexistence:** Payment methods are cleanly separated (`MANUAL_UPI`, `RAZORPAY`, `CASHFREE`, `CASH`, `OTHER_APPROVED_OFFLINE_METHODS`) on the shared ledger without forcing `MANUAL_UPI` through gateway webhooks.
- **Who Can Record / Verify:** `GYM_OWNER`, `GYM_ADMIN`, or authorized `STAFF` may record desk `CASH` (`PENDING_VERIFICATION` requiring `GYM_ADMIN`/`GYM_OWNER` maker-checker approval). Only `GYM_OWNER` / authorized `GYM_ADMIN` can approve `MANUAL_UPI` submissions **after independently verifying actual bank/UPI credit**. **Trainers are strictly denied (`403 Forbidden`)** from all payment/verification/refund actions.
- **Evidence & Duplicate Prevention:** Mandatory `receipt_number` or normalized `utr_reference` with `UNIQUE(gym_id, provider, external_reference)` and `SELECT ... FOR UPDATE` concurrency lock.
- **Refund Authorization:** Only `GYM_OWNER` or explicitly permitted `GYM_ADMIN` may approve/initiate refunds (`audit_logs` recorded).

### 6.4 Receipts, GST Configuration & Turnover Monitoring (`DEC-M2-04` Confirmed)

> **DEC-M2-04 — OWNER DECISION CONFIRMED: CURRENTLY UNREGISTERED; GST COLLECTION DISABLED; ORDINARY RECEIPTS ONLY.**

- **Approved Current Configuration:**
  - `gst_registration_status`: `UNREGISTERED` | `gstin`: `NULL`
  - GST collection, GST tax calculation, GST rate, GST tax breakdown display, and GST tax invoice generation: **Disabled / Inactive**.
- **Ordinary Commercial Payment Receipts (`M2`):**
  - Customer document is an **Ordinary Commercial Payment Receipt** (never labeled "GST Tax Invoice" and never showing GST as a separately collected amount).
  - Required fields: Gym legal/business name, business contact details, receipt number, customer/member details, purchased membership plan, amount received (`INR`), payment method, payment reference, payment date, and payment status.
- **Future GST Registration Readiness (Inactive Until Authorized):**
  - Schema & gym tax settings preserve dormant configuration fields (`gst_registration_status`, `gstin`, `registration_effective_date`, tax config & applicable rates without hardcoding 18%, inclusive/exclusive pricing flag, tax invoice numbering sequence, credit notes & refund adjustments, and `audit_logs` on tax config changes) so future registration requires zero payment architecture redesign.
- **PAN-Basis Turnover Compliance Monitoring:**
  - System tracks aggregate gross receipts on a PAN basis against a configurable internal monitoring reference (using the generally applicable **₹20 lakh** threshold for service businesses in Andhra Pradesh, subject to statutory exceptions and current professional verification) with configurable warning alerts (e.g., **70%**, **85%**, **100%** of threshold). Alerts are informational only and never auto-register the gym or auto-charge GST.

---

## 7. Database Design Refinement (Planning Only — No Migrations)

All tenant-owned tables below include `id UUID PRIMARY KEY` (UUIDv7), `gym_id UUID NOT NULL REFERENCES gyms(id)`, `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and `app.current_gym_id` RLS policy. Redundant state is avoided: `payment_orders.status` is derived/updated atomically with `payment_transactions`, and `member_profiles.status` tracks account standing independently of `membership_subscriptions.status`.

| Entity                                                                      | Purpose & Tenant Ownership                                           | Key Constraints & Indexes                                                         | Concurrency / Audit                      |
| :-------------------------------------------------------------------------- | :------------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :--------------------------------------- |
| `branches`, `users`, `roles`, `permissions`, `user_roles`, `refresh_tokens` | Identity & 6-role RBAC (`gym_id`)                                    | `UNIQUE(gym_id, phone)`, `UNIQUE(gym_id, email)`, `UNIQUE(token_hash)`            | Family revocation on refresh reuse       |
| `member_profiles`, `trainer_profiles`, `trainer_assignments`                | Profiles & trainer isolation (`gym_id`)                              | `UNIQUE(gym_id, member_code)`, partial unique active assignment                   | Account status decoupled from membership |
| `member_consents`                                                           | DPDP Act 2023 consent (`gym_id`, `member_id`)                        | `(gym_id, member_id, consent_type)`                                               | Immutable append-only                    |
| `membership_plans`                                                          | Plan definitions (`gym_id`, `branch_id`)                             | `(gym_id, is_active, effective_from)`                                             | Price edits do not mutate past orders    |
| `membership_subscriptions`                                                  | Purchased/assigned memberships (`gym_id`, `member_id`, `plan_id`)    | Partial unique `(gym_id, member_id) WHERE status = 'ACTIVE'`, `(gym_id, ends_at)` | Row-locked during activation/renewal     |
| `membership_history`                                                        | Immutable lifecycle transitions (`gym_id`, `subscription_id`)        | `(gym_id, subscription_id, created_at DESC)`                                      | Append-only                              |
| `payment_orders`                                                            | Server-initiated checkout (`gym_id`, `member_id`, `subscription_id`) | `UNIQUE(gym_id, idempotency_key)`                                                 | `SELECT ... FOR UPDATE` on settlement    |
| `payment_transactions`                                                      | Gateway/offline settlements (`gym_id`, `order_id`)                   | `UNIQUE(gym_id, provider, external_reference)`                                    | Immutable ledger                         |
| `payment_webhook_events`                                                    | Raw webhook deduplication (`provider`, optional `gym_id`)            | `UNIQUE(provider, provider_event_id)`                                             | Prevents replay & duplicate processing   |
| `refund_records`                                                            | Partial/full refunds (`gym_id`, `transaction_id`)                    | `(gym_id, status)`                                                                | Immutable; `GYM_OWNER`/`ADMIN` only      |
| `invoices`                                                                  | Tax/payment receipts (`gym_id`, `order_id`)                          | `UNIQUE(gym_id, invoice_number)`                                                  | Immutable PDF/metadata                   |

---

## 8. API Endpoint Contracts (`/api/v1`)

- **Auth (`/auth`):** `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/mfa/verify`, `DELETE /auth/sessions/:id`.
- **Members (`/me`, `/admin/members`, `/trainer/members`):** `GET/PATCH /me`, `POST /admin/members`, `GET /admin/members`, `GET/PATCH /admin/members/:id`, `POST /admin/members/:id/status`, `GET /trainer/members`.
- **Memberships (`/memberships`):** `GET /memberships/plans`, `POST/PATCH /admin/memberships/plans`, `GET /memberships/current`, `GET /memberships/history`, `POST /admin/memberships/assign`, `POST /memberships/:id/cancel`.
- **Payments (`/payments`, `/admin/payments`):** `POST /payments/orders`, `POST /payments/webhooks/:provider`, `POST /admin/payments/offline`, `PATCH /admin/payments/offline/:id/verify`, `GET /payments/history`, `GET /admin/payments`, `POST /admin/payments/:id/refund`, `GET /invoices/:id`.

---

## 9. RBAC, Auth & Tenant-Isolation Matrix (6 Roles)

| Capability / Control           |   `SUPER_ADMIN`   |      `GYM_OWNER`      |       `GYM_ADMIN`       |       `TRAINER`        |             `STAFF`             |      `MEMBER`      |
| :----------------------------- | :---------------: | :-------------------: | :---------------------: | :--------------------: | :-----------------------------: | :----------------: |
| **Primary Auth Method**        | Email + Password  |   Email + Password    |    Email + Password     |    Email + Password    |        Email + Password         |  **Phone + OTP**   |
| **TOTP MFA Required**          |      **Yes**      |  **Yes (Mandatory)**  |   **Yes (Mandatory)**   |  **Yes (Mandatory)**   |          Optional (M2)          |  **No** (initial)  |
| **Initiate MFA Reset**         |   Owners/Admins   | Admins/Trainers/Staff | Trainers/Staff (policy) |         **No**         |             **No**              |        N/A         |
| **Revoke User Sessions**       |        Any        |     Own Gym Users     |   Non-Owner Gym Users   |   Own Sessions Only    |        Own Sessions Only        | Own Sessions Only  |
| **Fresh Auth Required**        | Sensitive Config  |  Refunds, MFA Reset   |   Refunds, MFA Reset    |  Password/MFA Change   |                —                |    Phone Change    |
| Manage all gym members         | Cross-gym (admin) |     Read / Write      |      Read / Write       | **Assigned Read Only** |         Register / Read         |  Own Profile Only  |
| Create/Edit membership plans   |         —         |     Read / Write      |      Read / Write       |       Read Only        |            Read Only            | Read Active Plans  |
| Assign/Cancel memberships      |         —         |     Read / Write      |      Read / Write       |         **No**         |             **No**              | Renew / Cancel Own |
| Record offline cash/UPI        |         —         |    Record & Verify    |     Record & Verify     |    **DENIED (403)**    | Record (`PENDING_VERIFICATION`) |       **No**       |
| View payment/financial records |         —         |   Read / Reconcile    |    Read / Reconcile     |    **DENIED (403)**    |        Own Desk Entries         |  Own History Only  |
| Approve/Process refunds        |         —         |        **Yes**        |     Authorized Only     |    **DENIED (403)**    |        **DENIED (403)**         |  **DENIED (403)**  |

- **Immediate Access Revocation:** When employment ends or a role changes, all `refresh_tokens` are revoked and active session/role caches in Redis are invalidated immediately so stale JWTs/sessions cannot persist. Trainers remain strictly scoped to assigned members; MFA never expands financial or member-data permissions.

---

## 10. Frontend UI Scope

- **Member PWA (`360–430px`, `en`/`te`, Light/Dark):** OTP Login & Onboarding, Profile & Emergency Contact, Active Plans & Checkout, Payment Status, Digital Membership Card, Renewal CTA, Payment & Invoice History.
- **Admin Dashboard (`1280px+`):** Member Directory & Lifecycle drawer, Plan Builder, Membership Assignment/Expiry console, Offline Payment Verification queue (maker-checker), Payment Reconciliation table, Refund workflow, Financial KPIs.
- **Trainer Portal (`1280px+` / tablet):** Assigned Member Directory with permitted membership validity badge only (zero financial/payment UI).

---

## 11. Security Threat Model & 12. Security Testing Plan

- **Threats:** OTP brute-force/SMS bombing, phone enumeration/account takeover, TOTP replay/MFA bypass, client price/callback tampering, webhook spoofing/replay, concurrent double-activation, offline duplicate UTR/receipt fraud, Trainer financial escalation, cross-tenant leakage.
- **Mandatory Auth & MFA Verification Cases (Real API + Redis + PostgreSQL Evidence Required):**
  1. Valid OTP login & expired OTP rejection (`5-min` TTL).
  2. Invalid OTP rejection & repeated-attempt lockout (`max 3` attempts).
  3. OTP replay rejection (single-use consumption).
  4. SMS bombing protection (per-phone & per-IP Redis sliding-window rate limits).
  5. Phone-number enumeration protection (uniform response timing/shape).
  6. Refresh token rotation & refresh token reuse detection (entire `family_id` revoked).
  7. Session/device revocation (`DELETE /auth/sessions/:id` & `Revoke All`).
  8. Staff MFA enrollment (`MFA_ENROLLMENT_REQUIRED` -> TOTP bound) & **access blocked (`403`) before MFA completion**.
  9. Invalid TOTP rejection & TOTP replay rejection within the accepted time window.
  10. Recovery-code single-use enforcement (hashed at rest; second use rejected).
  11. Authorized MFA reset (`GYM_OWNER`/`GYM_ADMIN` only; Trainers/Members denied `403`, audit-logged).
  12. Role change & employment termination immediate session/token invalidation.
- **Membership, Payment & RLS Tests:** State machines, expiry/proration math, real PostgreSQL RLS across all M2 tables, concurrent webhook & offline maker-checker tests, `403` Trainer denial on payments, Playwright Mobile (`390x844`) & Desktop (`1280x800`) E2E in `en`/`te`.

---

## 13. Phased Implementation Sequence

1. **M2-A (Database & RLS):** M2 Prisma models, migrations, `FORCE RLS` policies, RLS isolation tests.
2. **M2-B (Auth, `OtpProvider` & RBAC):** `OtpProvider`, Argon2id, **`EdDSA` (`Ed25519`)** JWT + rotating refresh (with 5s same-device grace + PG outage fallback), MFA, `JwtAuthGuard`, `PermissionsGuard`, `TrainerScopeGuard`, `RealtimeGateway` JWT auth. Each sub-phase (`M2-B1`–`M2-B8`) has an independent owner authorization gate.
3. **M2-C (Member Lifecycle & Profiles):** Phased execution: `M2-C1` (Onboarding & Profile Foundation) -> `M2-C2` (Consent Collection & Versioning) -> `M2-C1 Activation Completion` (Adult + All 3 Mandatory Consents Gate) -> `M2-C3` (Admin/Staff Directory & Lead Intake) -> `M2-C4` (Lifecycle Transitions & Trainer Assignment) -> `M2-C5` (Frontend Integration). See [M2_C_IMPLEMENTATION_AND_AUTHORIZATION_PLAN.md](./M2_C_IMPLEMENTATION_AND_AUTHORIZATION_PLAN.md).
4. **M2-D (Membership Engine):** Plans CRUD, activation, expiry, early renewal, upgrade/downgrade, overlap prevention.
5. **M2-E (Payments & Offline Controls):** `PaymentProvider`, raw-body HMAC webhooks, idempotency, maker-checker offline cash/UPI, refunds, invoices.
6. **M2-F (Frontend Experiences):** Member PWA, Admin Dashboard, Trainer Portal M2 views (`en`/`te`, Light/Dark).

---

## 14. M1 Risk Carry-Forward & Dependencies

1. **`deepmerge-ts@7.1.5` HIGH advisory (`GHSA-ggr8-5vv4-36mx`)** in `@prisma/config@6.19.3`: **OPEN** (CLI-only, non-blocking for M2 runtime, causes `pnpm audit --audit-level=high` in CI to exit `1`).
2. **Hosted GitHub Actions execution:** **PENDING / NOT VERIFIED** (Git repository not yet initialized).

---

## 15. Performance, 16. Rollback, 17. Acceptance & 18. Decisions

- **Performance:** Auth/Profile p95 `< 200ms`; Order creation p95 `< 500ms`; idempotent webhook processing under concurrency.
- **Rollback:** Forward-only Prisma migrations via `gym_migrator`; pre-migration DB snapshots; feature flag per gym for online checkout.
- **Acceptance:** All 6 phases (`M2-A`–`M2-F`) pass unit, real PG RLS, payment tamper/idempotency, and Playwright E2E tests; Trainers receive `403` on all financial endpoints; no M3+ / Diet Marketplace / Freeze / Guest Pass features included.
- **Owner Decisions:** See [M2_PRE_IMPLEMENTATION_DECISION_REGISTER.md](./M2_PRE_IMPLEMENTATION_DECISION_REGISTER.md).
