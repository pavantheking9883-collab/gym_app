# Unified Gym PWA — P2-D Membership & Attendance Readiness Assessment

**Assessment Date:** `2026-12-19`  
**Milestone:** `P2-D` — Membership & Attendance Readiness (Assessment Only — Not Implemented, Not Accepted)  
**Predecessors:** `P2-A` (`ACCEPTED`), `P2-C` (`ACCEPTED`), `P2-B` (`ACCEPTED`)  
**Readiness Verdict:** **`READY AS READ-ONLY UNAVAILABILITY SHELLS — BACKEND APIS NOT AVAILABLE`**

---

## 1. Repository Areas Inspected

- `docs/implementation/UNIFIED_PWA_PHASE_2_IMPLEMENTATION_PLAN.md`, `UNIFIED_PWA_PHASE_2_API_CONTRACT_MATRIX.md`, `UNIFIED_PWA_PHASE_2_MIGRATION_MAP.md`
- `apps/api/src/modules/domain-boundaries.module.ts` and all 10 controllers under `apps/api/src/modules/`
- `apps/api/src/modules/members/members-self.controller.ts` and `members.service.ts`
- `packages/database/prisma/schema.prisma` (lines 550–818: `MembershipPlan`, `MembershipSubscription`, `MembershipHistory`, `GymUpiConfig`, `PaymentOrder`, `ManualUpiSubmission`, `PaymentTransaction`, `PaymentWebhookEvent`, `RefundRecord`, `Receipt`)
- `packages/types/src/index.ts` (`ROLE_PERMISSION_MATRIX.MEMBER`), `packages/api-client/src/index.ts`, `packages/validation/src/index.ts`
- `apps/member-pwa/src/components/MemberHomeView.tsx`, `MemberProfileView.tsx`, `apps/member-pwa/src/data/member-preview-data.ts`

---

## 2. Capability-by-Capability API Inventory & Classification

_(Note: A Prisma model without an exposed controller/service is **not** a usable frontend API contract.)_

| Capability Area               | Capability                                       | Existing Endpoint / Method | Authorization / Permission                                                  | Response DTO           | Prisma Model(s)                                             | Classification              |
| ----------------------------- | ------------------------------------------------ | -------------------------- | --------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------- | --------------------------- |
| **Member Account (Context)**  | Authenticated member identity & `Account Status` | `GET /api/v1/members/me`   | `JwtAuthGuard`, `MfaGuard('FULL')`, `PermissionsGuard` (`member:read_self`) | `SafeMemberProfileDto` | `MemberProfile`                                             | **`AVAILABLE`**             |
| **A. Membership**             | Current membership status                        | _None_                     | `membership:read_self` (defined in `ROLE_PERMISSION_MATRIX.MEMBER`)         | _None_                 | `MembershipSubscription`                                    | **`PARTIALLY_IMPLEMENTED`** |
| **A. Membership**             | Membership start & expiry dates                  | _None_                     | `membership:read_self`                                                      | _None_                 | `MembershipSubscription` (`startsAt`, `endsAtExclusive`)    | **`PARTIALLY_IMPLEMENTED`** |
| **A. Membership**             | Membership plan details                          | _None_                     | `membership:read_self`                                                      | _None_                 | `MembershipPlan`                                            | **`PARTIALLY_IMPLEMENTED`** |
| **A. Membership**             | Membership history                               | _None_                     | `membership:read_self`                                                      | _None_                 | `MembershipHistory`                                         | **`PARTIALLY_IMPLEMENTED`** |
| **A. Membership**             | Freeze status & freeze history                   | _None_                     | `membership:freeze_request_self` / `membership:read_self`                   | _None_                 | `MembershipSubscriptionStatus` / `MembershipHistory`        | **`PARTIALLY_IMPLEMENTED`** |
| **B. Payments & Receipts**    | Payment history                                  | _None_                     | `payment:read_self`                                                         | _None_                 | `PaymentOrder`, `PaymentTransaction`, `ManualUpiSubmission` | **`PARTIALLY_IMPLEMENTED`** |
| **B. Payments & Receipts**    | Payment status                                   | _None_                     | `payment:read_self`                                                         | _None_                 | `PaymentOrder`, `PaymentTransaction`                        | **`PARTIALLY_IMPLEMENTED`** |
| **B. Payments & Receipts**    | Receipt history & retrieval                      | _None_                     | `receipt:read_self`                                                         | _None_                 | `Receipt`                                                   | **`PARTIALLY_IMPLEMENTED`** |
| **B. Payments & Receipts**    | Outstanding dues                                 | _None_                     | `payment:read_self`                                                         | _None_                 | `PaymentOrder` (`remainingDuePaise`)                        | **`PARTIALLY_IMPLEMENTED`** |
| **C. Attendance**             | Attendance history                               | _None_                     | `attendance:read_self`                                                      | _None_                 | _None_                                                      | **`MISSING_BACKEND_API`**   |
| **C. Attendance**             | Check-in & check-out records                     | _None_                     | `attendance:read_self`                                                      | _None_                 | _None_                                                      | **`MISSING_BACKEND_API`**   |
| **C. Attendance**             | Attendance summaries                             | _None_                     | `attendance:read_self`                                                      | _None_                 | _None_                                                      | **`MISSING_BACKEND_API`**   |
| **C. Attendance**             | QR check-in / check-out                          | _None_                     | `attendance:read_self`                                                      | _None_                 | _None_                                                      | **`MISSING_BACKEND_API`**   |
| **C. Attendance**             | Duplicate scan & replay protection               | _None_                     | _Undefined_                                                                 | _None_                 | _None_                                                      | **`MISSING_BACKEND_API`**   |
| **Consent Gate (Dependency)** | Mandatory M2-C2 member consent                   | _None_                     | _M2-C2 governance pending_                                                  | _None_                 | `MemberConsent`                                             | **`BLOCKED_BY_POLICY`**     |

---

## 3. Existing Frontend Readiness Verification

Inspection of `MemberHomeView.tsx`, `MemberProfileView.tsx`, and `member-preview-data.ts` confirms:

- **Zero fabricated records:** No fake membership status, expiry dates, payment history, receipt numbers, amounts, attendance records, or simulated QR check-ins exist.
- **Account vs. Membership Separation:** Both views render `MemberProfile.status` strictly as `Account Status` and `Membership Status` as `Not yet available`.
- **Distinct UI States & Localization:** `loading`, `empty`, `error`, and `unavailable` (`Not yet available` / `ఇంకా అందుబాటులో లేదు`) states are distinct and localized in English and Telugu.
- **Conclusion:** Frontend P2-D readiness surfaces are already compliant with Phase 2 preview-data and readiness policies; no speculative API calls exist.

---

## 4. Missing Backend & Security/Governance Dependencies

### Missing Backend Dependencies

1. **Membership Self-Service Module (`apps/api`):** Controllers/services/DTOs exposing `GET /api/v1/memberships/me` (current subscription, plan details, `startsAt`/`endsAtExclusive`, history, freeze status) scoped by `gymId` + `userId` under `runWithTenantContext` and `membership:read_self`.
2. **Payments & Receipts Self-Service Module (`apps/api`):** Read-only member endpoints (`payment:read_self`, `receipt:read_self`) returning `PaymentOrder`, `PaymentTransaction`, `ManualUpiSubmission`, and ordinary `Receipt` records (preserving `DEC-M2-04` GST disabled).
3. **Attendance & QR Module (`packages/database` + `apps/api`):** New Prisma models + forward-only PostgreSQL migration with RLS (`ENABLE`/`FORCE ROW LEVEL SECURITY`), short-lived signed QR token issuance, replay/duplicate-scan protection, and `attendance:read_self` read endpoints.

### Security & Governance Dependencies

- **M2-C2 Consent Gate (`BLOCKED_BY_POLICY`):** `ONBOARDING` members cannot be activated without verified M2-C2 consent acceptance (`TERMS_OF_SERVICE`, `PRIVACY_DPDP`, `HEALTH_LIABILITY_WAIVER`).
- **Mutation Exclusions:** Membership activation/renewal/freeze, payment creation/verification, refunds, and attendance check-in/out mutations require separate backend authorization and security review.

---

## 5. Recommended Future Implementation Order (Post-Phase 2 / Separate Authorization)

1. Complete M2-C2 consent collection & activation gating.
2. Implement backend Membership & Receipt read APIs (`membership:read_self`, `payment:read_self`, `receipt:read_self`) with RLS integration tests.
3. Design and implement Attendance schema, RLS migration, QR anti-replay token contract, and `attendance:read_self` APIs.
4. Integrate verified endpoints into `GymApiClient` and `apps/member-pwa` `MemberHomeView` / `MemberProfileView` / `/app/member/trackers`.

---

## 6. Test Requirements for Future Implementation

- PostgreSQL RLS & cross-tenant isolation tests for `MembershipSubscription`, `PaymentOrder`, `Receipt`, and future `Attendance` tables.
- Permission-guard tests (`membership:read_self`, `payment:read_self`, `receipt:read_self`, `attendance:read_self`, `403` for unauthorized roles, `401` for expired/revoked sessions).
- QR replay/duplicate-scan rejection and expiry tests.
- Frontend contract, loading/empty/error/retry, EN/TE localization, and Playwright E2E tests.

---

## 7. Explicit Out-of-Scope Items

- Membership activation, renewal, extension, or freeze/unfreeze mutations.
- Payment creation, manual UPI verification, or refund workflows.
- Attendance check-in/out mutations or QR token generation/validation.
- Any backend controller, Prisma schema/migration, or RBAC permission changes in Phase 2.
