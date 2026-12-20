# Unified Gym PWA — P2-C Owner Acceptance Record

**Milestone:** Unified Gym PWA — Phase 2, Work Package `P2-C` (Member Profile Integration)  
**Decision:** **`P2-C — ACCEPTED`**  
**Acceptance Date:** `2026-12-19`  
**Execution Order:** `P2-A` (`ACCEPTED`) → `P2-C` (`ACCEPTED`) → `P2-B` (`NOT AUTHORIZED`) → `P2-D` (`NOT AUTHORIZED`) → `P2-E` (`NOT AUTHORIZED`) → `P2-F` (`NOT AUTHORIZED`)  
**Subsequent Packages (`P2-B`, `P2-D`, `P2-E`, `P2-F`):** `NOT AUTHORIZED` (awaiting separate owner implementation authorization)

---

## 1. Acceptance Basis

- P2-C implementation completed and verified.
- Independent read-only security and implementation audit verdict: **`PASS`**.
- Zero `CRITICAL`, `HIGH`, or `MEDIUM` findings.
- Verified API contract compliance (`GET /api/v1/members/me` and `PATCH /api/v1/members/me`) and preservation of backend security controls.
- Passing automated tests, typechecks, lint, formatting, and production build.

---

## 2. Implementation Scope & Files Changed

- **Created:**
  - `apps/member-pwa/src/lib/member-profile.ts` (`PROTECTED_MEMBER_PROFILE_FIELDS`, `toMemberProfileFormValues`, `buildValidatedProfileUpdatePayload`, `classifyMemberProfileApiError`)
  - `apps/member-pwa/src/lib/member-profile.spec.ts` (5 unit tests covering `GymApiClient`, validation, protected fields, error classification, EN/TE parity, and accessibility/duplicate-submit guards)
- **Modified:**
  - `packages/types/src/index.ts` (`SafeMemberProfileDto`, `MemberSelfProfileUpdatePayload`)
  - `packages/api-client/src/index.ts` (`GymApiClient.getMyProfile()`, `GymApiClient.updateMyProfile()`)
  - `apps/member-pwa/src/data/member-preview-data.ts` (EN/TE labels, status/consent notices, loading/empty/error/success messages, and 8 `profileValidationMessages`)
  - `apps/member-pwa/src/components/MemberProfileView.tsx` (live `GET /api/v1/members/me` and `PATCH /api/v1/members/me` integration)

---

## 3. API Endpoints & Contract Evidence

- **`GET /api/v1/members/me`** (`MembersSelfController.getMyProfile`, `member:read_self`): returns `SafeMemberProfileDto` (`{ data: SafeMemberProfileDto }`); `404 MEMBER_PROFILE_NOT_FOUND` renders the distinct empty state.
- **`PATCH /api/v1/members/me`** (`MembersSelfController.updateMyProfile`, `member:write_self`): sends minimal-diff `MemberSelfProfileUpdatePayload` matching `memberSelfProfileUpdateSchema.strict()` (`fullName`, `dob`, `gender`, `heightCm`, `emergencyContactName`, `emergencyContactPhone`), reconciling UI state directly from the server-returned `SafeMemberProfileDto`.

---

## 4. Security & Authorization Evidence

- Backend guards (`JwtAuthGuard`, `MfaGuard('FULL')`, `PermissionsGuard`, PostgreSQL RLS `runWithTenantContext`) remain authoritative.
- Protected fields (`id`, `gymId`, `branchId`, `userId`, `memberCode`, `status`, `createdAt`, `updatedAt`) are read-only in UI and excluded by `buildValidatedProfileUpdatePayload`.
- `401` responses clear memory session and service-worker caches via `AuthSessionProvider.handleUnauthorized()`.
- Zero `localStorage`/`sessionStorage` token or profile persistence; `savingLockRef` + `disabled={saving}` prevent duplicate concurrent saves.
- Account Status (`MemberProfile.status`) stays separate from Membership Status (`Not yet available`); `ONBOARDING` accounts show the informational M2-C2 consent-pending notice without fabricating consent acceptance.

---

## 5. Automated Test & Build Results (`task-3395`, Exit Code `0`)

- `pnpm --filter @gym/member-pwa test`: **PASS** (`3 files, 22/22 tests passed` — `mfa-flow.spec.ts` 5/5, `unified-auth.spec.ts` 12/12, `member-profile.spec.ts` 5/5; mocked HTTP)
- `pnpm --filter @gym/types typecheck`: **PASS**
- `pnpm --filter @gym/api-client typecheck`: **PASS**
- `pnpm --filter @gym/member-pwa typecheck`: **PASS**
- `pnpm --filter @gym/member-pwa lint`: **PASS**
- `pnpm format:check`: **PASS**
- `pnpm --filter @gym/member-pwa build`: **PASS** (Next.js `15.5.29`, all 17 routes built cleanly)

---

## 6. Independent Audit Verdict & Browser Verification Limitations

- **Independent Audit Verdict:** **`PASS`** (strictly read-only; zero `CRITICAL`, `HIGH`, or `MEDIUM` findings).
- **Unauthenticated Browser Verification:** Verified `/app/member/profile` on `http://localhost:3000` (`1280x800` & `390x844`) — HTTP `200`, `Sign In Required` gate, zero console/hydration errors, zero horizontal overflow, EN/TE toggle.
- **Authenticated Browser Verification:** **`PENDING`** — live authenticated `MEMBER` profile loading, editing, and error-state browser verification was not executed (no live test credentials submitted).

---

## 7. Deferred Findings Preserved

| Finding                           | Description                                                                             | Planned Handling |
| --------------------------------- | --------------------------------------------------------------------------------------- | ---------------- |
| `P2C-LOW-01`                      | Client DOB validator does not reject impossible calendar dates                          | `P2-E`           |
| `P2C-LOW-02`                      | Locale toggle can discard unsaved profile edits; async cancellation needs improvement   | `P2-E`           |
| `P2C-INFO-01`                     | Registration link on profile-not-found state may mislead existing members               | `P2-E` / cleanup |
| `P2A-LOW-01`                      | Mobile `More` drawer lacks active route styling and `aria-current`                      | `P2-E`           |
| `P2A-INFO-01`                     | Authenticated `MEMBER` browser verification pending                                     | `P2-F`           |
| `P2-C` authenticated verification | Live authenticated profile loading/editing and error-state browser verification pending | `P2-F`           |
