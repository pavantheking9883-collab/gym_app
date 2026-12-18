# Diet Plans Marketplace & Monetization

## Gym Management & Fitness Platform

**Document Status:** Stage 0 Product Scope Update — Draft for Review  
**Scope Type:** Distinct Revenue-Generating Capability (Separate from Core Nutrition Tracking)  
**Localization:** English (`en`) and Telugu (`te`) from Day 1  
**Multi-Tenancy:** Single-gym initial catalogue; multi-gym shared marketplace expansion-ready

---

## 1. Product Vision

The **Diet Plans Marketplace & Monetization** capability transforms nutrition from a passive tracking utility into a structured, revenue-generating business pillar for gyms. The platform cleanly separates:

1. **Core Diet & Nutrition Tracking (`M7`):** Daily meal logging, Indian/Telugu food search, macro targets, and trainer-assigned member diets.
2. **Diet Plans Marketplace (`M7.1` & `M7.2` + `Future Expansion`):** A curated **Diet Store** where gyms publish free and paid nutrition programs, trainers/nutritionists author versioned plans, admins approve and price offerings, and members purchase, unlock, and follow plans with server-verified entitlements.

---

## 2. Marketplace Catalogue & Categories

Every published plan supports localized metadata (`en`/`te`), clear objective tagging, duration, creator/reviewer attribution, and sample meal previews:

### Supported Categories & Filters

- **Objectives:** Weight Loss, Muscle Gain, Lean Muscle, Body Recomposition, General Fitness.
- **Dietary Preferences:** Vegetarian, Non-Vegetarian, Eggetarian.
- **Regional Cuisine:** Indian Regional Diets including **Telugu Food Options** (e.g., idli/dosa/pesarattu/ragi sangati/millet/traditional home-style balanced plates).
- **Experience Level:** Beginner and Advanced Nutrition Programs.
- **Pricing Tier:** Free vs. Paid (one-time, fixed-duration 30/60/90-day, bundles, future subscriptions).

---

## 3. Role-Based Workflows

### 3.1 Member Experience — Diet Store (Mobile-First PWA)

- **Browse & Discover:** Search and filter free and paid plans by objective, diet preference, regional cuisine, duration, and level.
- **Plan Detail & Sample Preview:** View plan overview, duration, pricing (`INR ₹`), included benefits, creator & reviewer attribution, non-medical disclaimers, and **sample meals** before purchasing.
- **Purchase & Unlock:** Initiate checkout via `PaymentProvider` (Razorpay/Cashfree) with server-side price lookup; unlock access only after server-side payment verification.
- **My Plans & Adherence:** Access all purchased and trainer-assigned plans, follow daily/weekly meal schedules, and track adherence via the Nutrition & Tracker modules.
- **Revisions & History:** View purchase/payment/refund history and receive updates when a purchased plan is revised (governed by entitlement rules).

### 3.2 Trainer & Nutritionist Experience — Diet Plan Creator

- **Authoring:** Create structured plans with daily/weekly meal schedules across `Breakfast`, `Lunch`, `Dinner`, and `Snacks`, portion sizes, estimated calories/macros, food alternatives, veg/non-veg variants, and plan duration.
- **Drafting & Versioning:** Save drafts (`DRAFT`), submit for review (`SUBMITTED`), and publish revisions with immutable version history (`v1`, `v2`, ...).
- **Role & Access Boundaries:** Trainers only view/manage their own created plans and assigned members; **paid marketplace publication requires Admin approval**.

### 3.3 Admin Experience — Diet Business Management

- **Catalogue & Approval Governance:** Review submitted plans, approve (`APPROVED`) or reject (`REJECTED` with feedback), and publish/unpublish (`PUBLISHED` / `ARCHIVED`) free or paid plans.
- **Pricing, Offers & Bundles:** Set plan prices (`INR`), configure discounts/coupons, create **Workout + Diet Bundles**, and assign plans directly to members (complimentary or included in membership tiers).
- **Creator & Commission Management:** Manage approved plan creators/reviewers and configure trainer/marketplace commission rules where applicable.
- **Financial & Entitlement Controls:** Review purchases, process refunds, manage access entitlements, and view sales reports (gross revenue, discounts, refunds, net revenue, creator commissions).
- **Audit Trail:** All pricing changes, approvals/rejections, manual assignments, purchases, and refunds are recorded in immutable `audit_logs`.

---

## 4. Monetization Models (Phased Rollout)

| #   | Monetization Model                      | Description                                                                               | Release Phase                       |
| :-- | :-------------------------------------- | :---------------------------------------------------------------------------------------- | :---------------------------------- |
| 1   | **Individual Diet Plan Purchase**       | One-time payment (`INR`) for lifetime/fixed access to a specific plan                     | **Initial Marketplace (`M7.2`)**    |
| 2   | **30 / 60 / 90-Day Nutrition Programs** | Fixed-duration structured programs with time-bound entitlement                            | **Initial Marketplace (`M7.2`)**    |
| 3   | **Workout + Diet Bundle**               | Combined package pairing a Strength/Recovery program with a Diet Plan                     | **Initial Marketplace (`M7.2`)**    |
| 4   | **Premium Nutrition Subscription**      | Recurring monthly access to a library of premium plans                                    | **Post-M7.2 / Expansion (`M15+`)**  |
| 5   | **Personalized Diet Consultation**      | Paid 1:1 consultation booking with an approved trainer/nutritionist                       | **Post-M7.2 / Expansion (`M15+`)**  |
| 6   | **Future Multi-Gym Marketplace**        | Approved creators publish across participating gyms with configurable platform commission | **Future Multi-Gym SaaS Expansion** |

---

## 5. Payment & Entitlement Architecture

1. **Provider Abstraction:** Reuses the existing `PaymentProvider` interface (Razorpay/Cashfree) from `M3`.
2. **Server-Side Authority:** Never grant paid access from frontend checkout callbacks. Access is granted **only** after HMAC-verified server-side webhook confirmation or verified gateway order query.
3. **Idempotency & Ledger Integrity:** Every checkout order and webhook uses `Idempotency-Key` + database transactions linking `diet_orders`, `payment_transactions`, `refunds`, and `diet_entitlements`.
4. **Access Control:** Members can only read full meal details of plans where they hold an active `diet_entitlement` (`PURCHASED`, `ASSIGNED`, `BUNDLE`, or `FREE_ENROLLED`) within `gym_id`.
5. **Lifecycle Rules:**
   - **Expiry:** Fixed-duration (30/60/90-day) entitlements expire at `expires_at` (with optional renewal prompt).
   - **Refunds & Cancellation:** Approved refunds transition the entitlement to `REVOKED` and record an immutable refund & audit entry.
   - **Plan Revisions:** Minor corrections (`v1.1`) update active entitlements automatically; major new editions (`v2.0`) respect the plan's configured `update_policy` (included vs. separate).

---

## 6. Nutrition Safety, Privacy & Professional Review

- **Attribution:** Every published plan displays its identified **Creator** and **Reviewer/Approver**.
- **Mandatory Approval Gate:** No paid plan can be published without Admin approval.
- **Medical Disclaimers:** Explicit non-medical disclaimers on every plan and preview: plans are general fitness/wellness guides and do **not** diagnose, treat, cure, or prevent medical conditions.
- **Estimated Values:** All calorie and macronutrient figures are clearly labeled as **estimates**.
- **Allergy & Preference Safeguards:** Plans declare common allergens and dietary tags (`VEG`, `NON_VEG`, `EGGETARIAN`); onboarding prompts members to review allergy warnings before starting.
- **Privacy & Consent (DPDP Act 2023):** Personal nutrition logs and dietary preferences are private to the member (and assigned trainer only when permitted by member consent).

---

## 7. Multi-Gym SaaS Readiness

- **Tenant Isolation (`gym_id` + PostgreSQL RLS):** Initial gym maintains its own `diet_plans`, pricing, creators, orders, and entitlements isolated by `gym_id`.
- **Future Shared Marketplace:** Architecture supports an optional `marketplace_scope` (`GYM_ONLY` vs. `PLATFORM_SHARED`) with per-gym pricing overrides and configurable platform/creator/gym revenue-sharing splits without microservices.

---

## 8. Acceptance Criteria (High-Level)

1. Unpurchased paid plans expose only overview metadata and **sample meal previews** — full meal schedules return `403 Forbidden` without a valid server-side entitlement.
2. Client-forged payment success payloads cannot unlock paid plans; only HMAC-verified webhooks/server verification create `ACTIVE` entitlements.
3. Duplicate payment webhooks are idempotent (zero duplicate charges or entitlements).
4. Paid plans cannot transition to `PUBLISHED` without an `APPROVED` admin review record and immutable `audit_logs` entry.
5. All Diet Store UI, categories, and Indian/Telugu meal previews render cleanly in both `en` and `te` across `360px` mobile and `1280px+` desktop.

---

## 9. Dependencies & Unresolved Business Decisions

- **Dependencies:** `M2` (Auth/RBAC/Trainer Scope), `M3` (`PaymentProvider`, coupons, invoices, refunds), `M7` (Food catalogue & core nutrition tracking).
- **UNRESOLVED-DIET-01 (CONDITIONAL):** Exact refund window (e.g., 24–48 hours if unstarted vs. non-refundable digital content) and GST rate applicability on digital diet plans vs. consultations in India.
- **UNRESOLVED-DIET-02 (CONDITIONAL):** Trainer/nutritionist commission percentage split and payout settlement cadence.
- **UNRESOLVED-DIET-03 (CONDITIONAL):** Whether external certified nutritionists (non-staff) can be onboarded as creators in the initial single-gym phase.
