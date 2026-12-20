# Unified Gym PWA — Phase 2 Test Strategy

**Document Status:** PLANNING ONLY — IMPLEMENTATION NOT AUTHORIZED  
**Execution Status:** `NOT EXECUTED` (Phase 2 tests will run only after Phase 2 implementation authorization)  
**Target Package:** `P2-F` (Verification & Independent Security Audit)  
**Execution Order Alignment:** `P2-A` -> `P2-C` -> `P2-B` -> `P2-D` -> `P2-E` -> `P2-F`

---

## 1. Unit Testing Plan (`vitest`)

- **`apps/member-pwa/src/lib/`:**
  - Verify `WORKSPACE_NAV_ITEMS.member` routes (`/app/member`, `/workout`, `/nutrition`, `/trackers`, `/profile`), permission filtering, and `?tab=` redirect resolution (`P2-A`).
  - **Onboarding vs. Profile Update Separation:** Verify `onboardMember()` targets `POST /api/v1/members/onboarding` only for initial onboarding, while `updateMyProfile()` targets `PATCH /api/v1/members/me` only; onboarding and profile update operations cannot be confused.
  - **Protected Member Fields:** Verify `PATCH /api/v1/members/me` payload builder strips/rejects `id`, `gymId`, `branchId`, `userId`, `memberCode`, `status`, `createdAt`, `updatedAt` so protected fields cannot be modified through frontend payload manipulation.
  - **No Fictional Identity, Financial, or Activity Data:** Verify production-facing authenticated views (`MemberHomeView`, `MemberProfileView`, `MemberWorkoutView`, `MemberNutritionView`, `MemberTrackersView`) contain zero fictional member/financial records (`"Arjun Reddy"`, `"IP-2041"`, `"Quarterly Strength Pass"`, `"RCPT-2026-0142"`, `"₹4,500"`) and zero fictional workout history, diet plans, calories, water intake, sleep, weight, measurements, or tracker metrics.
  - **Unavailable States for Missing APIs:** Verify `/app/member/workout`, `/app/member/nutrition`, `/app/member/trackers`, Membership status/expiry, Payment/receipt history, Attendance history, and QR check-in display `Not yet available` when their backend APIs are absent, with zero simulated activity or check-ins.
  - **No Fake Fallbacks & Distinct UI States:** Verify API failures (`500`, network error) transition to explicit `error` + `retry` states and never silently fall back to fake/preview records; verify `loading`, `empty`, `error`, and `unavailable` (`Not yet available`) states remain distinct.
  - **No False Membership/Payment/Attendance Info:** Verify no false membership, payment, or attendance information is displayed anywhere in the member workspace.
  - **Account vs. Membership Separation:** Verify `MemberProfile.status` is rendered strictly as Account Status and never as Membership Status.
- **`packages/api-client/`:**
  - Unit tests for `getMyProfile()`, `onboardMember()`, and `updateMyProfile()` (`Authorization`, `Accept-Language`, `credentials: 'include'`, `ApiClientError` handling).
- **`packages/localization/`:**
  - Assert English/Telugu key parity for all Phase 2 strings, including `Not yet available`, `loading`, `empty`, `error`, `retry`, `offline`, `permission-denied`, and M2-C2 blocked/pending consent notices.

---

## 2. API Contract, Integration, RBAC & PostgreSQL RLS Tests (`apps/api`)

- Execute existing & regression tests against isolated PostgreSQL + Redis:
  - `GET /api/v1/members/me` (`member:read_self`), `POST /api/v1/members/onboarding` (`member:write_self`), `PATCH /api/v1/members/me` (`member:write_self`).
  - Under-18 `dob` rejected (`400 AGE_ELIGIBILITY_FAILED`).
  - Protected fields (`memberCode`, `status`, `gymId`, `branchId`, `userId`) rejected by `memberSelfProfileUpdateSchema.strict()`.
  - `POST /api/v1/members/onboarding` returns `409 MEMBER_ALREADY_ONBOARDED` when profile already exists (confirming onboarding cannot overwrite an existing profile).
  - **Consent Restrictions Preserved:** `ONBOARDING` members remain in `ONBOARDING` status; no unauthorized consent acceptance or activation is possible.
  - **RBAC & Tenant Isolation / RLS:** Non-`MEMBER` or cross-tenant tokens blocked by `JwtAuthGuard`, `MfaGuard('FULL')`, `PermissionsGuard`, and PostgreSQL RLS (`runWithTenantContext`).

---

## 3. Security, Session & PWA Cache Tests

- **Service Worker Cache Isolation:** Verify `public/sw.js` never caches `/api/`, `/auth/`, `/app`, `/app/*`, or `/api/v1/members/me` responses; no private authenticated data is stored in service-worker caches.
- **Logout, Revocation & `401` Cleanup:** Verify `logout()`, session revocation, and `401` API responses clear in-memory React state (`EMPTY_SESSION`), post `LOGOUT_CLEAR_CACHES` to the service worker, and prevent access to authenticated views.
- **No Persistent Auth Secrets:** Assert zero `localStorage`/`sessionStorage` token or profile persistence.

---

## 4. Playwright E2E Scenarios & Responsive Viewports

- **Viewports:** Mobile (`390x844`) and Desktop (`1280x800`).
- **Scenarios:**
  1. Authenticated `MEMBER` routes cleanly across `/app/member`, `/app/member/workout`, `/app/member/nutrition`, `/app/member/trackers`, `/app/member/profile`, and legacy `?tab=` redirects.
  2. `/app/member` and `/app/member/profile` display live `fullName`, `memberCode`, and Account Status from `GET /api/v1/members/me` with zero fictional PII or receipts.
  3. Profile self-edit (`PATCH /api/v1/members/me`) persists across page reload via `HttpOnly` refresh cookie; protected fields remain read-only.
  4. `/app/member/workout`, `/app/member/nutrition`, `/app/member/trackers`, Membership, Receipts, Attendance, and QR Check-In display honest `Not yet available` states without fictional metrics, simulated progress, or fake check-ins.
  5. Simulated API failure shows explicit error + retry UI without falling back to preview data.
  6. English/Telugu toggle updates all Phase 2 UI labels and states; zero horizontal overflow on `390x844` and `1280x800`; accessible labels/focus order verified.
  7. Existing `apps/admin` and `apps/trainer-portal` smoke checks confirm both applications remain unaffected.

---

## 5. Exact Acceptance Thresholds (`P2-F`)

- `100%` pass rate on `@gym/localization`, `@gym/api-client`, `@gym/member-pwa` unit tests, and `apps/api` `MembersSelfController` integration/RLS tests.
- `0` ESLint errors, `0` TypeScript errors (`apps/member-pwa`, `apps/admin`, `apps/trainer-portal`), `0` Prettier formatting errors, clean `next build`.
- `100%` pass rate on desktop + mobile Playwright scenarios with `0` console errors and `0` horizontal overflow.
- Independent read-only security audit verdict: **`PASS`** (`0` `CRITICAL`/`HIGH`/`MEDIUM` findings).
