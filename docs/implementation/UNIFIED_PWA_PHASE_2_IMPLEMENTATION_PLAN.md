# Unified Gym PWA — Phase 2 Implementation Plan

**Document Status:** `P2-A ACCEPTED` | `P2-C ACCEPTED` | `P2-B ACCEPTED` (2026-12-19) | `P2-D`, `P2-E`, `P2-F` NOT AUTHORIZED  
**Baseline:** Unified Gym PWA Phase 1 ACCEPTED (2026-12-19); P2-A ACCEPTED (2026-12-19, [P2-A Record](../reports/UNIFIED_PWA_P2A_ACCEPTANCE_RECORD.md)); P2-C ACCEPTED (2026-12-19, [P2-C Record](../reports/UNIFIED_PWA_P2C_ACCEPTANCE_RECORD.md)); P2-B ACCEPTED (2026-12-19, Independent Audit `PASS`, [P2-B Record](../reports/UNIFIED_PWA_P2B_ACCEPTANCE_RECORD.md))  
**Target Scope:** Member Workspace Consolidation & Live Self-Service API Integration (`P2-A` [ACCEPTED] -> `P2-C` [ACCEPTED] -> `P2-B` [ACCEPTED] -> `P2-D` -> `P2-E` -> `P2-F`)  
**Stop Gate:** Explicit owner authorization required before starting `P2-D` or any subsequent work package.

---

## 1. Executive Summary & Phase 2 Objective

Phase 2 consolidates the unified member experience under `/app/member/*` in `apps/member-pwa`, integrates **only** the verified backend member self-service APIs (`GET /api/v1/members/me`, `POST /api/v1/members/onboarding`, `PATCH /api/v1/members/me`), removes all fictional member identity and financial preview records (`Arjun Reddy`, `IP-2041`, `Quarterly Strength Pass`, `RCPT-2026-0142`, `₹4,500`) from production-facing screens, and replaces unimplemented backend domains with honest `Not yet available` / `Not integrated` readiness states.

---

## 2. Verified Current-State Architecture

1. **Unified PWA Foundation (`apps/member-pwa`):**
   - Public routes: `/`, `/login`, `/register`, `/manifest.webmanifest`, `/favicon.ico`.
   - Role resolver: `/app` (`AppLandingResolverPage`) resolves `GYM_OWNER -> /app/owner`, `GYM_ADMIN -> /app/admin`, `STAFF -> /app/staff`, `TRAINER -> /app/trainer`, `MEMBER -> /app/member`, and blocks `SUPER_ADMIN` from automatic gym-owner workspace access.
   - Session management: `AuthSessionProvider` stores access tokens strictly in React memory (`EMPTY_SESSION`), deduplicates concurrent refresh calls (`refreshInFlightRef`), skips automatic unauthenticated refresh on public routes (`isPublicUnauthenticatedRoute`), and restores `HttpOnly` refresh cookies on `/app` and `/app/*`.
   - Service worker (`public/sw.js`): excludes `/api/`, `/auth/`, `/app`, `/app/*`, and cross-origin requests; clears caches on `LOGOUT_CLEAR_CACHES`.
2. **Current Member Workspace (`/app/member`):**
   - `apps/member-pwa/src/app/app/member/page.tsx` renders `AppShell` and switches between `MemberHomeView`, `MemberWorkoutView`, `MemberNutritionView`, `MemberTrackersView`, and `MemberProfileView` via local `useState<MemberTab>('home')`.
   - **Navigation Gap:** `WORKSPACE_NAV_ITEMS.member` in `apps/member-pwa/src/lib/unified-auth.ts` links to `/app/member?tab=workout`, `/app/member?tab=nutrition`, `/app/member?tab=trackers`, and `/app/member?tab=profile`, but `member/page.tsx` ignores `?tab=` and `/app/member/*` sub-routes do not exist.
   - **Fictional Preview Data:** `MemberHomeView`, `MemberProfileView`, and `src/data/member-preview-data.ts` currently display fictional data (`Arjun Reddy`, `IP-2041`, `Quarterly Strength Pass`, `RCPT-2026-0142`, `₹4,500`, static workouts, static meals, static trackers).
3. **Verified Backend Member APIs (`apps/api/src/modules/members/members-self.controller.ts`):**
   - `POST /api/v1/members/onboarding` (`member:write_self`): initial member onboarding operation only (creates `MemberProfile` in `ONBOARDING` status; `409 MEMBER_ALREADY_ONBOARDED` if profile exists). Must **not** be treated as a profile-update endpoint.
   - `GET /api/v1/members/me` (`member:read_self`): authenticated member self-profile retrieval (`SafeMemberProfileDto`, or `404 MEMBER_PROFILE_NOT_FOUND`).
   - `PATCH /api/v1/members/me` (`member:write_self`): authenticated member self-profile update (`memberSelfProfileUpdateSchema` strict allowlist).
   - `GymApiClient` (`packages/api-client/src/index.ts`) does not yet expose `getMyProfile`, `onboardMember`, or `updateMyProfile`.
4. **Verified Missing Backend Domains (`apps/api/src/modules/`):**
   - No controllers or endpoints exist for membership self-service status/expiry, payment/receipt history, attendance history, QR check-in/check-out, workouts, nutrition/diet store, trackers, or member notifications. Existing Prisma models (`MembershipPlan`, `MembershipSubscription`, `PaymentOrder`, `Receipt`, `MemberConsent`) are **not** available APIs.
5. **Non-Retired Existing Applications:**
   - `apps/trainer-portal` and `apps/admin` remain active and untouched during Phase 2.

---

## 3. Correct Execution Order & Detailed Work Packages

Execution must follow this exact sequence: **`P2-A` -> `P2-C` -> `P2-B` -> `P2-D` -> `P2-E` -> `P2-F`**.

### Step 1: P2-A — Member Workspace Routes and Navigation (`ACCEPTED — 2026-12-19`)

- **Acceptance Status:** **`P2-A — ACCEPTED`** (2026-12-19, Independent Read-Only Audit `PASS`).
- **Documented Limitations:**
  - `P2A-LOW-01`: Mobile `More` overflow drawer links in `apps/member-pwa/src/components/AppShell.tsx` omit active styling / `aria-current="page"` — deferred to `P2-E`.
  - `P2A-INFO-01`: Live authenticated `MEMBER` browser rendering is `PENDING` (verified with an isolated test account in `P2-F`).
- **Scope Completed:**
  - Implemented `/app/member`, `/app/member/workout`, `/app/member/nutrition`, `/app/member/trackers`, and `/app/member/profile` under one `AuthSessionProvider` + `AppShell`, with `?tab=` redirect compatibility and approved `Not yet available` states.

### Step 2: P2-C — Member Profile Integration (`ACCEPTED — 2026-12-19`)

- **Acceptance Status:** **`P2-C — ACCEPTED`** (2026-12-19, Independent Read-Only Audit `PASS`, [P2-C Record](../reports/UNIFIED_PWA_P2C_ACCEPTANCE_RECORD.md)).
- **Scope Completed:**
  - Extended `packages/types` (`SafeMemberProfileDto`, `MemberSelfProfileUpdatePayload`) and `packages/api-client` (`getMyProfile`, `updateMyProfile`).
  - Integrated live `GET /api/v1/members/me` and `PATCH /api/v1/members/me` in `MemberProfileView.tsx` with strict editable-field allowlists, protected-field exclusion, `401` cleanup, `ONBOARDING` M2-C2 notice, and EN/TE parity.
- **Deferred Findings:**
  - `P2C-LOW-01`, `P2C-LOW-02`, `P2C-INFO-01` deferred to `P2-E` / cleanup.
  - Live authenticated `MEMBER` profile loading/editing and error-state browser verification pending for `P2-F`.

### Step 3: P2-B — Member Dashboard Integration (`ACCEPTED — 2026-12-19`)

- **Acceptance Status:** **`P2-B — ACCEPTED`** (2026-12-19, Independent Read-Only Audit `PASS`, [P2-B Record](../reports/UNIFIED_PWA_P2B_ACCEPTANCE_RECORD.md)).
- **Scope Completed:**
  - Integrated live `GET /api/v1/members/me` in `MemberHomeView.tsx` via `GymApiClient` with deduplication (`createDeduplicatedProfileFetcher`), stale-sequence/unmount protection, `Account Status` vs. `Membership Status` separation, `401` cleanup, and localized `Not yet available` states for all unsupported modules.
- **Deferred Observations:**
  - `P2B-INFO-01`: Motivation quote carousel dot `aria-label` localization polish deferred to `P2-E`.
  - Live authenticated `MEMBER` dashboard browser verification remains `PENDING P2-F`.

### Step 4: P2-D — Membership, Attendance, Workout, Nutrition & Trackers Readiness Policy

- **Readiness Assessment Completed (`2026-12-19`):** See [P2-D Readiness Assessment](../reports/UNIFIED_PWA_P2D_READINESS_ASSESSMENT.md) (`NOT AUTHORIZED` for implementation / not accepted).
- **Verified Findings:**
  - Membership (`MembershipPlan`, `MembershipSubscription`, `MembershipHistory`) and Payments/Receipts (`PaymentOrder`, `ManualUpiSubmission`, `PaymentTransaction`, `Receipt`) are **`PARTIALLY_IMPLEMENTED`** (Prisma models exist; zero self-service API controllers/services exist).
  - Attendance & QR check-in/check-out are **`MISSING_BACKEND_API`** (no Prisma models or API controllers exist).
  - M2-C2 consent gating remains **`BLOCKED_BY_POLICY`** for member activation.
  - Existing `MemberHomeView.tsx` and `MemberProfileView.tsx` already comply with `Not yet available` and Account-vs-Membership separation requirements.
- **Scope:**
  - Display verified data only where APIs exist; use honest `Not yet available` states for all unimplemented backend capabilities:
    - Membership status and expiry: `Not yet available`.
    - Payment and receipt history: `Not yet available`.
    - Attendance history: `Not yet available`.
    - QR check-in/check-out: unavailable; no simulated check-in.
    - `/app/member/workout`, `/app/member/nutrition`, `/app/member/trackers`: preserve routes and navigation entries, but display clear `Not yet available` states until real backend APIs exist. Do **not** display fictional workout history, diet plans, calories, water intake, sleep, weight, measurements, or tracker metrics, and do **not** simulate activity or progress.
  - Keep Account Status (`MemberProfile.status`) separate from Membership Status.
  - **Prohibited:** No invented endpoints, no DB models/migrations, no payment/refund/renewal/freeze workflows, no simulated check-ins, and no presenting Prisma models as proof of an available API.
- **Completion Criteria:** All unimplemented sections honestly render `Not yet available` without fictional data, simulated progress, or backend mutations.

### Step 5: P2-E — UX and Localization

- **Scope:**
  - Preserve midnight black/charcoal and athletic-yellow visual direction (no broad visual redesign).
  - Complete English/Telugu localization parity in `packages/localization` (`en.ts`, `te.ts`) for all Phase 2 screens and states.
  - Implement consistent, distinct `loading`, `empty`, `error`, `retry`, `offline`, `permission-denied`, and `unavailable` (`Not yet available`) states across all responsive mobile/desktop views.
- **Completion Criteria:** Zero hardcoded English-only Phase 2 strings; responsive mobile/desktop layout with zero horizontal overflow.

### Step 6: P2-F — Verification and Independent Audit

- **Scope:**
  - Unit, integration, API contract, RBAC, tenant-isolation, PostgreSQL RLS, desktop/mobile Playwright, session refresh/logout/`401`, and PWA cache-clearing verification.
  - Strict read-only independent security and implementation audit prior to owner acceptance.
- **Completion Criteria:** All automated, E2E, and security checks pass; independent audit returns `PASS`.

---

## 4. Mandatory Security & Architecture Invariants

1. One unified installable PWA for every role.
2. One common public homepage and login.
3. Public registration is exclusively for members.
4. Staff, trainers, admins, and owners receive accounts through authorized provisioning workflows.
5. Backend authorization is authoritative.
6. Access tokens remain in React memory only.
7. Refresh tokens remain `HttpOnly` cookies.
8. Never store authentication secrets in `localStorage` or `sessionStorage`.
9. Preserve mandatory TOTP MFA for `STAFF`, `TRAINER`, `GYM_ADMIN`, and `GYM_OWNER`.
10. Preserve PostgreSQL RLS and tenant isolation.
11. Preserve existing role and permission definitions.
12. Preserve Phase 1 route, authentication, refresh, and PWA cache security.
13. Do not bypass the M2-C2 consent gate or fabricate consent acceptance.
14. Do not modify approved M2 governance decisions.
15. Existing `apps/trainer-portal` and `apps/admin` applications must remain operational.

---

## 5. Explicit Exclusions (Not Authorized in Phase 2)

- Trainer workspace migration, Staff workspace migration, Admin workspace migration, Gym Owner workspace migration.
- M2-C2 consent governance/collection/publication/re-consent/withdrawal implementation.
- M2-C5 and other unapproved backend milestones.
- Membership/payment backend implementation (gateway, UPI, refunds, renewals, freezes).
- Attendance/QR backend implementation.
- Workout engine, nutrition/diet engine, tracker engine backend implementations, and wearable integrations.
- Database schema changes, Prisma model edits, and migrations.
- Changes to approved RBAC permissions.
- Production deployment and retirement of `apps/admin` and `apps/trainer-portal`.

---

## 6. Phase 2 Final Acceptance Criteria

1. Execution order `P2-A` -> `P2-C` -> `P2-B` -> `P2-D` -> `P2-E` -> `P2-F` completed within exclusions.
2. `POST /api/v1/members/onboarding`, `GET /api/v1/members/me`, and `PATCH /api/v1/members/me` integrated cleanly and distinctly.
3. Zero fictional identity/financial records (`Arjun Reddy`, `IP-2041`, `Quarterly Strength Pass`, `RCPT-2026-0142`, `₹4,500`) or fictional workout/diet/tracker metrics in production-facing member views, and zero fake fallbacks on API errors.
4. `/app/member/workout`, `/app/member/nutrition`, `/app/member/trackers`, Membership, Receipts, Attendance, and QR Check-In render clear `Not yet available` states without simulating activity or check-ins.
5. Account status and membership status kept separate; M2-C2 consent restrictions intact.
6. Full EN/TE parity and distinct loading/empty/error/retry/offline/permission-denied/unavailable states.
7. All `P2-F` tests pass and independent read-only security audit returns `PASS`.
