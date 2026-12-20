# DEC-M2-C2 — Gym-Specific Consent Governance & Policy Decisions

**Project:** Gym Management & Fitness Platform  
**Milestone:** M2-C2 — Consent Collection, Versioning & History  
**Status:** `GOVERNANCE DECISIONS APPROVED (DEC-M2-C2-01..08 RESOLVED; 08-D CONDITIONAL, 08-F DEFERRED TO 09) — LEGAL DOCUMENTS & REMAINING POLICY DETAILS PENDING — IMPLEMENTATION NOT AUTHORIZED`  
**Prior Milestones:** M2-C1 Conditionally Accepted; M2-C2 Pre-Implementation Inspection Complete

> **IMPORTANT:** The six architectural governance decisions (`DEC-M2-C2-01` through `DEC-M2-C2-06`) are **RESOLVED (OWNER APPROVED)**. Exact legal wording, initial version identifiers, publication/effective timestamps, grace-period duration, data/IP retention policy, and final legal review remain **PENDING** and must not be invented. Implementation of M2-C2 is **NOT** authorized.

---

## 1. Approved Owner Governance Decisions (`DEC-M2-C2-01` – `DEC-M2-C2-06`)

### DEC-M2-C2-01 — Consent Document Scope (`RESOLVED — OWNER APPROVED`)

- **Approved Decision:** **`GYM_SPECIFIC`**
- **Scope Rules:**
  - Each gym owns, approves, and maintains its own documents for:
    1. `TERMS_OF_SERVICE`
    2. `PRIVACY_DPDP`
    3. `HEALTH_LIABILITY_WAIVER`
  - Platform-level templates do **not** automatically become legally approved gym documents without explicit gym-owner approval and publication.

### DEC-M2-C2-02 — Publication Governance (`RESOLVED — OWNER APPROVED`)

- **Approved Authority Matrix:**
  - `GYM_OWNER`: Approves and publishes consent documents for their **own** gym only.
  - `SUPER_ADMIN`: Manages platform-level templates only.
  - `GYM_ADMIN`: Cannot publish.
  - `TRAINER`: Cannot publish.
  - `STAFF`: Cannot publish.
  - `MEMBER`: Views applicable published documents for their gym and submits their own acceptance.
- **Cross-Tenant Boundary:** Cross-gym publication is strictly prohibited.

### DEC-M2-C2-03 — Published Document Immutability (`RESOLVED — OWNER APPROVED`)

- **Approved Decision:** **`STRICT_IMMUTABILITY`**
  - `DRAFT` documents can be edited before publication.
  - `PUBLISHED` documents cannot be modified or deleted.
  - Every wording/material change requires a new version.
  - Every published version receives a server-calculated **SHA-256 content hash** (`content_sha256`).
  - Historical versions (`SUPERSEDED` / `RETIRED`) and their content remain retrievable.
  - Database-level controls (grants, constraints/triggers) must enforce immutability.

### DEC-M2-C2-04 — Acceptance Evidence (`RESOLVED — OWNER APPROVED`)

- **Approved Evidence Fields (`member_consents`):**
  - `gym_id`
  - `member_id`
  - `actor_user_id` (authenticated actor ID)
  - `consent_type`
  - `consent_document_id`
  - `version` (exact accepted version)
  - `document_sha256` (SHA-256 document hash)
  - `accepted_at` (server-generated UTC `timestamptz` acceptance timestamp)
  - `source` (acceptance source)
  - Relevant `audit_logs` event (`MEMBER_CONSENT_ACCEPTED`) without unnecessary PII.
- **Raw IP Address Rule:** Raw IP collection is permitted **only** when justified by an approved retention policy (currently pending). Do not silently replace raw-IP policy with mandatory IP hashing or user-agent collection; such technical choices remain implementation proposals unless separately approved.

### DEC-M2-C2-05 — Re-Consent Policy (`RESOLVED — OWNER APPROVED`)

- **Approved Decision:** **`CONFIGURABLE_GRACE_PERIOD`**
  - Existing `ACTIVE` members receive a configurable grace period when a new document version becomes mandatory.
  - Normal access continues during the grace period.
  - After expiry, acceptance of the applicable new version is required before accessing consent-dependent services.
  - **Account Protection:** Never automatically suspend or deactivate an account due to a new document version or missing re-consent. Account lifecycle and membership lifecycle remain independent.
  - **Pending Parameter:** Actual grace-period duration remains `PENDING OWNER APPROVAL`.
  - **Scope Guard:** `MINOR`/`MAJOR` classification is **not** an owner-approved policy, and all `ACTIVE` access must **not** be blocked unless separately approved.

### DEC-M2-C2-06 — Withdrawal Policy (`RESOLVED — OWNER APPROVED`)

- **Approved Decision:** **`WITHDRAWAL_DEFERRED`**
  - Full withdrawal functionality is excluded from M2-C2.
  - Preserve a withdrawal-compatible append-only architecture in `member_consents` (`ACCEPTED` / future `WITHDRAWN` event model).
  - Original acceptance evidence must remain immutable.
  - Full withdrawal implementation belongs to a separate future milestone after legal and operational policy approval.
  - **Clarification:** Bilingual `EN`/`TE` support is a separate proposed technical requirement and does **not** replace or redefine `DEC-M2-C2-06`.

---

## 2. Legal and Privacy Safeguards

- Do not generate legal text or claim DPDP/legal compliance merely because consent records are persisted.
- All English and Telugu consent documents must be reviewed and approved by qualified legal authority before publication.
- Clearly distinguish between **Terms of Service** acceptance, **Privacy Notice / DPDP Consent**, and **Health Liability Waiver** acknowledgement.
- A formal Data Retention & IP Handling Policy is required prior to production launch.

---

## 3. Technical Design Requirements for Future M2-C2

1. Gym-specific `consent_documents` catalogue with `DRAFT`, `PUBLISHED`, `SUPERSEDED`, `RETIRED` states and server-calculated `content_sha256`.
2. Server-side resolution of `status = 'PUBLISHED' AND effective_from <= NOW()`. Never trust client-supplied arbitrary `version` strings, `gymId`, or `memberId`.
3. UTC `timestamptz` storage; `Asia/Kolkata` display.
4. PostgreSQL RLS + `FORCE ROW LEVEL SECURITY` on `consent_documents` and `member_consents`, composite `(gym_id, member_id)` foreign keys, `runWithTenantContext()`, and `gym_app` `NOBYPASSRLS` with least-privilege grants (`SELECT` on `consent_documents`; `SELECT, INSERT` only on `member_consents`).
5. Database uniqueness/idempotency protections for duplicate acceptance submissions against `(gym_id, member_id, consent_document_id)`.
6. Authenticated member identity derived solely from the verified JWT principal (`req.user.userId`, `req.user.gymId`).
7. No `ONBOARDING -> ACTIVE` transition in M2-C2; activation remains gated for the separately authorized activation-completion milestone.
8. **Bilingual EN/TE Document Support (Proposed Technical Requirement — NOT an Owner-Approved Governance Decision):**
   - English (`en`) and Telugu (`te`) document support is recorded as a proposed technical requirement, not as an owner-approved governance decision.
   - Language selection and recording the actual language displayed/accepted may be included in the future technical design, subject to implementation review.
   - Fallback or publication rules must not be invented or labeled as owner-approved.

---

## 4. Owner-Decision Register (M2-C2)

| Decision ID    | Decision Description            | Approved Owner Decision                                                                                                                                                                                                                                      | Status                                          | Pending Policy Details                                                           |
| -------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | -------------------------------------------------------------------------------- |
| `DEC-M2-C2-01` | Consent document scope          | `GYM_SPECIFIC` (each gym owns its 3 mandatory docs; templates do not auto-approve)                                                                                                                                                                           | **RESOLVED (Owner Approved)**                   | Exact EN/TE legal wording                                                        |
| `DEC-M2-C2-02` | Publication governance          | `GYM_OWNER` publishes for own gym; `SUPER_ADMIN` templates only; `GYM_ADMIN`/`TRAINER`/`STAFF` none                                                                                                                                                          | **RESOLVED (Owner Approved)**                   | Final publication approval                                                       |
| `DEC-M2-C2-03` | Published document immutability | Strict immutability (`PUBLISHED` immutable, SHA-256 hash, DB controls, historical versions retrievable)                                                                                                                                                      | **RESOLVED (Owner Approved)**                   | Retention policy (`DEC-M2-C2-10`)                                                |
| `DEC-M2-C2-04` | Acceptance evidence             | Complete append-only evidence (`gym_id`, `member_id`, `actor_user_id`, `consent_type`, `consent_document_id`, `version`, `document_sha256`, `accepted_at`, `source`, audit event)                                                                            | **RESOLVED (Owner Approved)**                   | Raw IP & data retention policy                                                   |
| `DEC-M2-C2-05` | Re-consent policy               | Configurable grace period; normal access during grace; restrict consent-dependent services after expiry; never auto-suspend account                                                                                                                          | **RESOLVED (Owner Approved)**                   | Actual grace-period duration                                                     |
| `DEC-M2-C2-06` | Withdrawal policy               | Withdrawal deferred from M2-C2; preserve append-only compatible schema; separate milestone after legal/ops policy                                                                                                                                            | **RESOLVED (Owner Approved)**                   | Future withdrawal legal/ops policy                                               |
| `DEC-M2-C2-07` | Version identifiers             | Option A — Sequential (`v1`, `v2`, `v3`, ...) per `(gym_id, consent_type)`, concurrency-safe, never reused, immutable, SHA-256 bound, no `MINOR`/`MAJOR`                                                                                                     | **RESOLVED (Owner Approved)**                   | None (versioning policy resolved)                                                |
| `DEC-M2-C2-08` | Publication & effective dates   | Server UTC `published_at`; `effective_from >= published_at`; 1 pending future/type; early acceptance conditional on legal review (08-D); grace triggers at `effective_from`; counting/expiry deferred to `DEC-M2-C2-09` (08-F); atomic conflict-safe publish | **RESOLVED (Owner Approved — Governance Only)** | Legal review of 08-D; counting/expiry (`DEC-M2-C2-09`); notice/urgent procedures |

---

## 5. Pending Legal & Policy Dependencies (Not Owner-Approved)

The following items remain **PENDING** and must not be invented:

1. **Exact English and Telugu legal wording** (`TERMS_OF_SERVICE`, `PRIVACY_DPDP`, `HEALTH_LIABILITY_WAIVER`).
2. **Qualified legal review of early acceptance (`DEC-M2-C2-08-D`)** plus notice/communication and urgent corrective publication procedures.
3. **Actual grace-period duration and counting/expiry convention** (`DEC-M2-C2-09` / `DEC-M2-C2-08-F`).
4. **Data retention policy** (`DEC-M2-C2-10`).
5. **Raw IP collection and retention policy** (`DEC-M2-C2-11`).
6. **Final legal review and publication approval** (`DEC-M2-C2-12`).

---

## 6. Decision Register Correction Note (`2026-12-18`)

An earlier consolidation entry in `docs/reports/M2_PRE_IMPLEMENTATION_DECISION_REGISTER.md` erroneously recorded `ip_hash`/`user_agent_hash`, `MINOR`/`MAJOR` classification, and `Bilingual EN + TE support` under `DEC-M2-C2-04`, `DEC-M2-C2-05`, and `DEC-M2-C2-06`. That entry has been corrected to restore the exact owner-approved decisions (`DEC-M2-C2-04` complete acceptance evidence with raw IP policy pending, `DEC-M2-C2-05` configurable re-consent grace period, and `DEC-M2-C2-06` full withdrawal deferred), while keeping bilingual `EN`/`TE` support as a proposed technical requirement.
