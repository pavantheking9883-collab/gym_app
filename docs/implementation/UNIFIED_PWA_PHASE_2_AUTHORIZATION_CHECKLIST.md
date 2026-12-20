# Unified Gym PWA — Phase 2 Authorization Checklist

**P2-A Status:** **`P2-A — ACCEPTED` (2026-12-19)** ([P2-A Record](../reports/UNIFIED_PWA_P2A_ACCEPTANCE_RECORD.md))  
**P2-C Status:** **`P2-C — ACCEPTED` (2026-12-19)** ([P2-C Record](../reports/UNIFIED_PWA_P2C_ACCEPTANCE_RECORD.md))  
**P2-B Status:** **`P2-B — ACCEPTED` (2026-12-19)** ([P2-B Record](../reports/UNIFIED_PWA_P2B_ACCEPTANCE_RECORD.md))  
**Remaining Packages (`P2-D`, `P2-E`, `P2-F`) Authorization Status:** `NOT AUTHORIZED`  
**Execution Order:** `P2-A` (`ACCEPTED`) → `P2-C` (`ACCEPTED`) → `P2-B` (`ACCEPTED`) → `P2-D` (`NOT AUTHORIZED`) → `P2-E` (`NOT AUTHORIZED`) → `P2-F` (`NOT AUTHORIZED`)  
**Note:** `P2-B` acceptance does **not** grant permission to implement `P2-D` or any subsequent work package.

---

## 1. Verified Repository Baseline

- [x] Unified Gym PWA Phase 1 formally accepted by owner on 2026-12-19 (independent remediation re-audit `PASS`).
- [x] `apps/member-pwa` verified: `AuthSessionProvider` (memory-only access tokens, `refreshInFlightRef` deduplication, `isPublicUnauthenticatedRoute` gating), `AppShell`, `/app` role resolver, `/login` (`MFA_ENROLLMENT_REQUIRED` + `MFA_PENDING`), `/register`, `/app/member`, `public/sw.js` (`/api/`, `/auth/`, `/app`, `/app/*` excluded).
- [x] `apps/admin` (`AdminMembersWorkspace.tsx`) and `apps/trainer-portal` (`TrainerAssignedMembersWorkspace.tsx`) verified operational and separate.

## 2. Required API Readiness

- [x] `POST /api/v1/members/onboarding` (`MembersSelfController` -> `MembersService.onboardMember`, `member:write_self`) verified strictly as initial onboarding operation.
- [x] `GET /api/v1/members/me` (`MembersSelfController` -> `MembersService.getMyProfile`, `member:read_self`) verified for self-profile retrieval.
- [x] `PATCH /api/v1/members/me` (`MembersSelfController` -> `MembersService.updateMyProfile`, `member:write_self`, strict `memberSelfProfileUpdateSchema` allowlist) verified for self-profile update.
- [x] Missing backend APIs explicitly classified in `UNIFIED_PWA_PHASE_2_API_CONTRACT_MATRIX.md` (Membership status/expiry, Payment/receipt history, Attendance history, QR check-in/check-out, Workouts, Nutrition, Trackers, Notifications).

## 3. Security Readiness

- [x] Memory-only access tokens and `HttpOnly` refresh cookies preserved.
- [x] Mandatory staff TOTP MFA (`STAFF`, `TRAINER`, `GYM_ADMIN`, `GYM_OWNER`) preserved.
- [x] PostgreSQL RLS (`runWithTenantContext`) and backend `JwtAuthGuard` + `MfaGuard` + `PermissionsGuard` preserved.
- [x] M2-C2 consent gate preserved (no bypass, no fabricated consent acceptance, no invented versions/hashes/dates).
- [x] Account Status (`MemberProfile.status`) kept strictly separate from Membership Status.

## 4. Work-Package Dependencies

- **`P2-A` (Routes & Navigation):** Depends on `unified-auth.ts` route updates, `AppShell` active-route matching, and `?tab=` redirect compatibility.
- **`P2-C` (Member Profile):** Depends on `P2-A`, `SafeMemberProfileDto` in `packages/types`, and `getMyProfile` / `onboardMember` / `updateMyProfile` in `GymApiClient`.
- **`P2-B` (Member Dashboard):** Depends on `P2-A` and `P2-C` (`GET /api/v1/members/me`) to replace fictional identity/financial data with authenticated profile data and `Not yet available` states.
- **`P2-D` (Membership & Attendance Readiness):** Depends on `P2-B` and owner confirmation of `Not yet available` / `Not integrated` display policy.
- **`P2-E` (UX & Localization):** Depends on `P2-A`–`P2-D` UI states and `packages/localization` (`en.ts`, `te.ts`) keys.
- **`P2-F` (Verification & Audit):** Depends on completion of `P2-A`–`P2-E` and isolated PostgreSQL/Redis test fixtures.

## 5. Required Test Environment

- [ ] Isolated PostgreSQL + Redis test instance for `MembersSelfController` integration/RLS checks and Playwright E2E with seeded `MEMBER` test fixtures (`ONBOARDING` and `ACTIVE` states, 18+ DOB).
- [ ] Clean `apps/member-pwa` production build (`next build` + `next start -p 3000`, no concurrent `next dev`).

## 6. Recorded Product Policy & Remaining Owner Gate

- [x] **Policy P2-POL-01 (Fictional Data Removal — Recorded Required Policy):** Remove all fictional member and financial records (`Arjun Reddy`, `IP-2041`, `Quarterly Strength Pass`, `RCPT-2026-0142`, `₹4,500`) from production-facing screens; never use fake records as API failure fallbacks; display authenticated member data only from verified APIs.
- [x] **Policy P2-POL-02 (Workout, Nutrition & Trackers — Recorded Required Policy):** Keep `/app/member/workout`, `/app/member/nutrition`, and `/app/member/trackers` routes and nav entries, and display a clear `Not yet available` state until real backend APIs exist (no fictional workout history, diet plans, calories, water, sleep, weight, measurements, or simulated progress).
- [x] **Policy P2-POL-03 (Membership & Attendance — Recorded Required Policy):** Membership status/expiry, payment/receipt history, attendance history, and QR check-in/check-out display `Not yet available` / unavailable (no simulated check-ins), keeping Account Status separate from Membership Status.
- [x] **P2-A Accepted (2026-12-19):** Independent audit `PASS`; `P2A-LOW-01` deferred to `P2-E`; `P2A-INFO-01` (authenticated `MEMBER` browser verification) marked `PENDING` for `P2-F`.
- [x] **P2-C Accepted (2026-12-19):** Independent audit `PASS`; `P2C-LOW-01`, `P2C-LOW-02`, and `P2C-INFO-01` deferred to `P2-E` / cleanup; live authenticated `MEMBER` profile browser verification marked `PENDING` for `P2-F`.
- [x] **P2-B Accepted (2026-12-19):** Independent audit `PASS`; `P2B-INFO-01` deferred to `P2-E`; live authenticated `MEMBER` dashboard browser verification marked `PENDING P2-F`.
- [ ] **Decision P2-DEC-01 (Explicit Implementation Authorization for `P2-D`+):** Confirm separate owner authorization before starting `P2-D` -> `P2-E` -> `P2-F` strictly within Phase 2 exclusions.

## 7. Explicit Implementation Authorization

- **P2-A Status:** `ACCEPTED` (2026-12-19)
- **P2-C Status:** `ACCEPTED` (2026-12-19)
- **P2-B Status:** `ACCEPTED` (2026-12-19)
- **P2-D, P2-E, P2-F Authorization Status:** `NOT AUTHORIZED`
- **Authorized By:** _Owner accepted P2-A, P2-C, and P2-B on 2026-12-19; P2-D+ pending separate owner authorization_
- **Authorized Work Packages:** `P2-A`, `P2-C`, `P2-B` (Completed & Accepted); `P2-D`, `P2-E`, `P2-F` (`None`)
