# M2-C — Member Lifecycle & Profiles: Implementation & Authorization Plan

**Project:** Gym Management & Fitness Platform  
**Milestone:** M2-C — Member Lifecycle  
**Status:** `PLANNING COMPLETE — IMPLEMENTATION NOT AUTHORIZED — AWAITING SEPARATE M2-C1 APPROVAL`

---

## 1. Confirmed Owner Decisions

| Decision                                | Status       | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEC-M2-C-01` Mandatory Consent Types   | **RESOLVED** | `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER` are all mandatory for initial `ACTIVE` transition. Individual immutable records with `consentType` and approved `version`; re-consent appends a new record.                                                                                                                                                                                                                                                                                                                  |
| `DEC-M2-C-02` Minor Registration Policy | **RESOLVED** | **18+ registration only.** Under-18 registration, guardian registration, and guardian consent workflows are excluded from M2-C. DOB must validate `>= 18` years (`Asia/Kolkata`); no government-ID age verification is claimed beyond collected DOB.                                                                                                                                                                                                                                                                                           |
| `DEC-M2-C-03` Member Code Format        | **RESOLVED** | **Gym-configurable prefix with sequential unique number** (example: `GYM-2026-0001`). Existing codes immutable; prefix changes prospective only; monotonic sequence never resets or reuses numbers.                                                                                                                                                                                                                                                                                                                                            |
| `DEC-M2-C2-01..06` Consent Governance   | **RESOLVED** | `GYM_SPECIFIC` scope; `GYM_OWNER` own-gym publish (`SUPER_ADMIN` templates only); strict immutability + SHA-256 hash; complete append-only evidence (raw IP policy pending; IP hashing/UA unapproved proposals); configurable re-consent grace period (consent-dependent services only; no `MINOR`/`MAJOR` or auto-suspension); full withdrawal deferred from M2-C2 (bilingual `EN`/`TE` is a separate technical proposal, not a governance decision). See [DEC_M2_C2_CONSENT_GOVERNANCE.md](../architecture/DEC_M2_C2_CONSENT_GOVERNANCE.md). |
| `DEC-M2-C2-07` Version Identifiers      | **RESOLVED** | **Option A — Sequential (`v1`, `v2`, `v3`, ...)** independent per `(gym_id, consent_type)`, concurrency-safe, never reused, immutable once published, `SHA-256` bound, no `MINOR`/`MAJOR`. See [M2_C2_OWNER_DECISION_REVIEW.md](../architecture/M2_C2_OWNER_DECISION_REVIEW.md).                                                                                                                                                                                                                                                               |
| `DEC-M2-C2-08` Publication & Effective  | **RESOLVED** | **Governance Only:** Server UTC `published_at`; `effective_from >= published_at`; 1 pending future/type; early acceptance conditional on legal review (`08-D`); grace triggers at `effective_from`; counting/expiry deferred to `DEC-M2-C2-09` (`08-F`); atomic conflict-safe publish. See [DEC_M2_C2_08_PUBLICATION_EFFECTIVE_DATE_REVIEW.md](../architecture/DEC_M2_C2_08_PUBLICATION_EFFECTIVE_DATE_REVIEW.md).                                                                                                                             |

---

## 2. Outstanding Implementation Policy Dependencies (Not Owner-Approved)

1. **Exact English and Telugu legal wording** for `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER`.
2. **Early-acceptance legal review (`DEC-M2-C2-08-D`), future-effective notice arrangements, and urgent corrective procedures**.
3. **Actual re-consent grace-period duration and counting/expiry convention** (`DEC-M2-C2-09` / `DEC-M2-C2-08-F`).
4. **Data retention policy**.
5. **Raw IP collection and retention policy**.
6. **Final legal review and publication approval**.
7. **Age validation evidence and exception handling** (self-declared vs staff-entered DOB evidence and audit policy for rejected minor attempts).
8. **Proposed M2-C2 technical requirements (documentation only — no migrations created; NOT owner-approved governance decisions):** Server-side `consent_documents` catalogue (`gym_id`, `consent_type`, `version`, `content_sha256`, `status`, `effective_from`), plus proposed bilingual `EN`/`TE` document support (language selection and recording the actual language displayed/accepted subject to implementation review, without invented fallback or publication rules).

---

## 3. Revised M2-C Dependency Sequence

```
M2-C1 (Onboarding & Self-Profile Foundation; blocks ACTIVE)
  └──> M2-C2 (Consent Collection, Versioning & History)
         └──> M2-C1 Activation Completion (ONBOARDING -> ACTIVE gate)
                └──> M2-C3 (Admin/Staff Directory, Lead Intake & Search)
                       └──> M2-C4 (Lifecycle Transitions & Trainer Assignment)
                              └──> M2-C5 (Frontend Integration)
```

**Crucial Lifecycle Rule:** Membership payment or subscription expiry must **never** be used as a substitute for member account lifecycle status (`EXPIRED` subscription keeps `MemberProfile.status = ACTIVE`).

---

## 4. Mandatory Security Requirements (All Sub-Milestones)

- PostgreSQL RLS with `FORCE ROW LEVEL SECURITY` and `gym_app` `NOBYPASSRLS`.
- Composite tenant foreign keys `(gym_id, id)` and `runWithTenantContext()`.
- Existing `JwtAuthGuard`, `MfaGuard('FULL')`, `RolesGuard`, and `PermissionsGuard`.
- Append-only `member_consents` (`SELECT, INSERT` only for `gym_app`; `UPDATE`/`DELETE` revoked).
- Immutable `audit_logs` for every profile, consent, lifecycle, and assignment mutation.
- `AccountSecurityService` `tokenEpoch` + `redis_sync_outbox` invalidation on suspension/deactivation.
- Strict IDOR protection (`req.user.userId` for `/members/me*`; `(gymId, id)` for admin endpoints).
- Trainer assignment isolation (until `M2-B6` `TrainerScopeGuard` exists, `M2-C4` service queries must explicitly filter by authenticated trainer identity and active `TrainerAssignment`).
- Zero financial permissions for `STAFF` or `TRAINER`.

---

## 5. Independent Implementation Authorization Packages

### Package 1: `M2-C1` — Member Onboarding & Self-Service Profile Foundation

- **Authorized Scope:** Create `MembersModule`, `MembersSelfController`, `MembersService`, onboarding & self-profile Zod schemas, `MemberProfile` creation (`REGISTERED -> ONBOARDING`), concurrency-safe `memberCode` allocation, 18+ DOB validation. **Must NOT allow transition to `ACTIVE` yet.**
- **Files / Modules:** `apps/api/src/modules/members/members.module.ts`, `members-self.controller.ts`, `members.service.ts`, `packages/validation/src/index.ts`, `apps/api/src/modules/domain-boundaries.module.ts`.
- **API Contracts:**
  - `GET /api/v1/members/me`
  - `POST /api/v1/members/onboarding` (creates/updates profile in `ONBOARDING`, allocates `memberCode`, validates DOB >= 18)
  - `PATCH /api/v1/members/me` (updates mutable self-profile fields)
- **Database Impact:** Proposed migration dependency for gym-configurable `member_code_prefix` and atomic per-gym sequence counter (requires explicit approval in `M2-C1` authorization).
- **Security Requirements:** `JwtAuthGuard`, `MfaGuard('FULL')`, `PermissionsGuard` (`member:read_self`, `member:write_self`), `runWithTenantContext()`, IDOR prevention, `MEMBER_ONBOARDING_STARTED` & `MEMBER_PROFILE_UPDATED` audit events.
- **Tests:** Unit tests (DOB >= 18 edge cases, prefix/sequence formatting), PostgreSQL/RLS integration tests (concurrent `memberCode` uniqueness, cross-tenant isolation, under-18 rejection), regression tests (OTP login + `onboardingRequired`).
- **Acceptance Criteria & Stop Gate:** All checks pass; `ACTIVE` transition remains blocked; **STOP and await `M2-C2` authorization.**

### Package 2: `M2-C2` — Consent Collection, Versioning & History

- **Authorized Scope:** `MemberConsentService`, consent validation schemas, append-only consent recording, approved consent catalogue validation, consent history retrieval, mandatory 3-consent verification helper.
- **Files / Modules:** `apps/api/src/modules/members/member-consent.service.ts`, `members-self.controller.ts` (consent routes), `packages/validation/src/index.ts`.
- **API Contracts:**
  - `GET /api/v1/members/me/consents`
  - `POST /api/v1/members/me/consents`
- **Database Impact:** Proposed `consent_documents` catalogue table (with RLS/read-only `gym_app` grants) so server validates submitted `consentType` + `version` against approved catalogue only (rejects arbitrary client versions).
- **Security Requirements:** Append-only `member_consents`, server-side approved version check, records `ipAddress` & `acceptedAt`, `MEMBER_CONSENT_ACCEPTED` audit log.
- **Tests:** Unit tests (missing/unapproved version rejection, re-consent creates new row), PG/RLS integration tests (`UPDATE`/`DELETE` on `member_consents` denied for `gym_app`, cross-tenant isolation), regression tests.
- **Acceptance Criteria & Stop Gate:** All 3 consent types (`TERMS_OF_SERVICE`, `PRIVACY_DPDP`, `HEALTH_LIABILITY_WAIVER`) verified; **STOP and await `M2-C1 Activation Completion` authorization.**

### Package 3: `M2-C1 Activation Completion` — Member Activation Gate

- **Authorized Scope:** Enable `ONBOARDING -> ACTIVE` completion endpoint/transition in `MembersService` gated on `M2-C1` + `M2-C2`.
- **Files / Modules:** `apps/api/src/modules/members/members.service.ts`, `members-self.controller.ts`.
- **API Contracts:** `POST /api/v1/members/me/activate` (or completion step inside `POST /api/v1/members/onboarding/complete`).
- **Database Impact:** None beyond `M2-C1`/`M2-C2`.
- **Security Requirements:** Server verifies atomically inside `runWithTenantContext()`: (1) valid required profile fields, (2) DOB >= 18, (3) all 3 mandatory consent types accepted, (4) all accepted versions match currently approved catalogue; writes `MEMBER_ONBOARDED` audit log. Never couples activation/status to payment or subscription expiry.
- **Tests:** Unit + PG/RLS integration tests proving activation fails closed if any of the 3 consents is missing/outdated or DOB < 18, and succeeds when all 4 conditions hold.
- **Acceptance Criteria & Stop Gate:** Activation gate verified; **STOP and await `M2-C3` authorization.**

### Package 4: `M2-C3` — Admin/Staff Directory, Lead Intake & Search

- **Authorized Scope:** Paginated member directory, search & status/branch filters, staff-assisted `LEAD` / `REGISTERED` creation, member detail & profile updates.
- **Files / Modules:** `apps/api/src/modules/members/members-admin.controller.ts`, `members-admin.service.ts`, `packages/validation/src/index.ts`.
- **API Contracts:** `GET /api/v1/members`, `POST /api/v1/members`, `GET /api/v1/members/:id`, `PATCH /api/v1/members/:id`.
- **Database Impact:** None (uses existing indexes on `member_profiles` and `users`).
- **Security Requirements:** `PermissionsGuard` (`member:read`, `member:write`), `STAFF` MFA enforced, zero financial fields returned, duplicate `UNIQUE(gym_id, phone)` handling, `MEMBER_LEAD_CREATED` / `MEMBER_PROFILE_UPDATED` audit logs.
- **Tests:** Unit + PG/RLS integration tests (search, pagination, duplicate phone conflict, cross-tenant `404`, `MEMBER`/`TRAINER` `403` denial on directory).
- **Acceptance Criteria & Stop Gate:** All tests pass; **STOP and await `M2-C4` authorization.**

### Package 5: `M2-C4` — Lifecycle Transitions & Trainer Assignment

- **Authorized Scope:** Member `suspend`, `deactivate`, `reactivate` transitions synced with `AccountSecurityService`; trainer assignment & revocation; trainer-scoped assigned-member listing.
- **Files / Modules:** `apps/api/src/modules/members/member-lifecycle.service.ts`, `trainer-assignments.controller.ts`, `trainer-assignments.service.ts`.
- **API Contracts:**
  - `POST /api/v1/members/:id/suspend`, `POST /api/v1/members/:id/deactivate`, `POST /api/v1/members/:id/reactivate`
  - `POST /api/v1/members/:id/trainer-assignments`, `DELETE /api/v1/members/:id/trainer-assignments/:assignmentId`
  - `GET /api/v1/trainer/members`
- **Database Impact:** None (uses `trainer_assignments` + `trainer_assignments_one_active_idx`).
- **Security Requirements:** `member:suspend` (`GYM_OWNER`/`GYM_ADMIN`), `trainer:assign`, `member:read_assigned`; service-level `TrainerAssignment` scoping (`trainer.userId === req.user.userId && isActive === true`) until `M2-B6` `TrainerScopeGuard`; `AccountSecurityService` `tokenEpoch` + `redis_sync_outbox` invalidation on suspend/deactivate; `MEMBER_SUSPENDED`, `MEMBER_DEACTIVATED`, `MEMBER_REACTIVATED`, `TRAINER_ASSIGNED`, `TRAINER_UNASSIGNED` audit logs.
- **Tests:** Unit + PG/RLS integration tests (state transitions, suspended member JWT rejection, trainer horizontal isolation — Trainer A cannot read Trainer B's members, `STAFF` cannot suspend).
- **Acceptance Criteria & Stop Gate:** **ACCEPTED (`2026-12-18`)** — See [M2_C4_ACCEPTANCE_RECORD.md](./M2_C4_ACCEPTANCE_RECORD.md) (`PASS` on independent re-audit; `MEDIUM-01` partial unique index deferred; `member:suspend` remains `GYM_OWNER`-only per `M2-B5` RBAC seed).

### Package 6: `M2-C5` — Frontend Integration

- **Authorized Scope:** Wire M2-C1–C4 APIs into `apps/member-pwa`, `apps/admin`, and `apps/trainer-portal` via `@gym/api-client` while preserving current UI design, EN/TE localization, and Light/Dark themes.
- **Files / Modules:** `packages/api-client/src/index.ts` and M2-C integration hooks/views in `apps/member-pwa`, `apps/admin`, `apps/trainer-portal`.
- **API Contracts:** Consumes `M2-C1`–`M2-C4` endpoints.
- **Database Impact:** None.
- **Security Requirements:** In-memory access tokens only; no secrets in `localStorage`/`sessionStorage`; server-enforced RBAC.
- **Tests:** `@gym/api-client` unit tests, `pnpm build`, `pnpm lint`, `pnpm typecheck`, and E2E/UI verification.
- **Acceptance Criteria & Stop Gate:** All checks pass without visual redesign; **STOP.**
