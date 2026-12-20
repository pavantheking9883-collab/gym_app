# Unified Gym PWA — P2-B Owner Acceptance Record

**Milestone:** Unified Gym PWA — Phase 2, Work Package `P2-B` (Member Dashboard Integration)  
**Decision:** **`P2-B — ACCEPTED`**  
**Acceptance Date:** `2026-12-19`  
**Execution Order:** `P2-A` (`ACCEPTED`) → `P2-C` (`ACCEPTED`) → `P2-B` (`ACCEPTED`) → `P2-D` (`NOT AUTHORIZED`) → `P2-E` (`NOT AUTHORIZED`) → `P2-F` (`NOT AUTHORIZED`)  
**Subsequent Packages (`P2-D`, `P2-E`, `P2-F`):** `NOT AUTHORIZED` (awaiting separate owner implementation authorization)

---

## 1. Acceptance Basis

- P2-B implementation report reviewed.
- Independent read-only security and implementation audit verdict: **`PASS`**.
- Zero `CRITICAL`, `HIGH`, `MEDIUM`, or `LOW` findings; one `INFO` observation (`P2B-INFO-01`).
- Dashboard integrated strictly using the existing `GET /api/v1/members/me` endpoint (`MembersSelfController.getMyProfile`, `member:read_self`).
- Zero fabricated membership, attendance, workout, nutrition, tracker, or other unavailable data; API failures render `error` + `Retry` without fake fallbacks.
- Account status (`MemberProfile.status`) and membership status (`Not yet available`) remain separate concepts.
- Existing authentication, authorization, in-memory token storage, `HttpOnly` refresh cookie handling, M2-C2 consent restrictions, and tenant isolation remain unchanged.

---

## 2. Implementation Scope & Files Changed

- **Created:**
  - `apps/member-pwa/src/lib/member-dashboard.ts` (`extractMemberDashboardSummary`, `createDeduplicatedProfileFetcher`)
  - `apps/member-pwa/src/lib/member-dashboard.spec.ts` (4 unit tests covering live `GET /members/me`, account-vs-membership separation, deduplication + stale sequence protection, error classification, EN/TE parity, `Not yet available` sections, and QR query-param preservation)
- **Modified:**
  - `apps/member-pwa/src/data/member-preview-data.ts` (EN/TE dashboard copy keys)
  - `apps/member-pwa/src/components/MemberHomeView.tsx` (live `GET /api/v1/members/me` integration, distinct loading/empty/error/retry/loaded states, and `Not yet available` cards for unsupported modules)

---

## 3. Automated Test & Build Results (`task-3435` / `task-3460`, Exit Code `0`)

- `pnpm --filter @gym/member-pwa test`: **PASS** (`4 files, 26/26 tests passed` — `mfa-flow.spec.ts` 5/5, `unified-auth.spec.ts` 12/12, `member-dashboard.spec.ts` 4/4, `member-profile.spec.ts` 5/5; mocked HTTP)
- `pnpm --filter @gym/member-pwa typecheck`: **PASS** (`tsc --noEmit`)
- `pnpm --filter @gym/member-pwa lint`: **PASS** (`eslint src`)
- `pnpm format:check`: **PASS**
- `pnpm --filter @gym/member-pwa build`: **PASS** (Next.js `15.5.29`, all 17 routes built cleanly)
- **Unauthenticated Browser Verification (`http://localhost:3000/app/member`):** Desktop (`1280x800`) and mobile (`390x844`) returned HTTP `200`, `Sign In Required` gate, zero console/hydration errors, zero horizontal overflow, EN/TE toggle, and `?tab=home&qr=checkin` -> `/app/member?qr=checkin` redirect without loops.

---

## 4. Explicitly Preserved Deferred Observations

1. **`P2B-INFO-01`:** Motivation quote carousel dot `aria-label` in `apps/member-pwa/src/components/MemberHomeView.tsx` remains English-only in Telugu mode. Deferred to **`P2-E`**.
2. **Authenticated `MEMBER` Dashboard Browser Verification:** Remains **`PENDING P2-F`** (no live test credentials submitted).
3. **Preserved Prior Deferred Findings:**
   - `P2A-LOW-01`: Mobile `More` drawer active styling and `aria-current` (`AppShell.tsx`) — deferred to **`P2-E`**.
   - `P2C-LOW-01`: Client-side DOB calendar-date validation (`member-profile.ts`) — deferred to **`P2-E`**.
   - `P2C-LOW-02`: Locale-toggle unsaved-edit and post-await cancellation behavior (`MemberProfileView.tsx`) — deferred to **`P2-E`**.
   - `P2C-INFO-01`: Profile-not-found registration-link wording (`MemberProfileView.tsx`) — deferred to **`P2-E` / cleanup**.
   - `P2A-INFO-01` & `P2-C` authenticated verification: Live authenticated `MEMBER` browser verification — **`PENDING P2-F`**.
