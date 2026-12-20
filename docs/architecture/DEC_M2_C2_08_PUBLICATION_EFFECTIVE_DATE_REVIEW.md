# DEC-M2-C2-08 — Publication and Effective-Date Policy Review

**Project:** Gym Management & Fitness Platform  
**Milestone:** M2-C2 — Consent Collection, Versioning & History  
**Decision ID:** `DEC-M2-C2-08`  
**Status:** `OWNER APPROVED — GOVERNANCE ONLY (DEC-M2-C2-08-A..C, E, G APPROVED; 08-D CONDITIONAL ON LEGAL REVIEW; 08-F DEFERRED TO DEC-M2-C2-09) — IMPLEMENTATION NOT AUTHORIZED`  
**Prior Approved Baseline:** `DEC-M2-C2-01` through `DEC-M2-C2-07` (`OWNER APPROVED — 2026-12-18`)

> **IMPORTANT:** `DEC-M2-C2-08` is **OWNER APPROVED (GOVERNANCE ONLY)** as recorded in Section 3 below (`DEC-M2-C2-08-A` through `DEC-M2-C2-08-G`). `DEC-M2-C2-08-F` (grace-period counting and expiry boundary) is explicitly **DEFERRED — NOT OWNER APPROVED** to `DEC-M2-C2-09`, and `DEC-M2-C2-08-D` (early acceptance) is **CONDITIONAL** on qualified legal review and not approved for production use until review is complete. `DEC-M2-C2-09` through `DEC-M2-C2-12` remain pending, and `M2-C2` implementation is **NOT** authorized.

---

## 1. Preserved Approved Baseline (`DEC-M2-C2-01` – `DEC-M2-C2-07`)

1. **DEC-M2-C2-01 — `GYM_SPECIFIC`:** Each gym owns, approves, and maintains its own `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER`; platform templates do not automatically become approved gym documents.
2. **DEC-M2-C2-02 — `PUBLICATION GOVERNANCE`:** `GYM_OWNER` publishes for their own gym only; `SUPER_ADMIN` manages platform-level templates; `GYM_ADMIN`, `TRAINER`, and `STAFF` cannot publish; cross-gym publication is prohibited.
3. **DEC-M2-C2-03 — `STRICT IMMUTABILITY`:** Draft documents may be edited; published documents cannot be modified or deleted; every change requires a new version; every published version receives a `SHA-256` content hash; historical versions remain retrievable; database-level controls enforce immutability.
4. **DEC-M2-C2-04 — `COMPLETE ACCEPTANCE EVIDENCE`:** Required evidence includes gym ID, member ID, authenticated actor ID, consent type, consent document ID, exact accepted version, `SHA-256` document hash, server-generated acceptance timestamp, acceptance source, and relevant audit event. Raw IP collection is permitted only when justified by an approved retention policy.
5. **DEC-M2-C2-05 — `CONFIGURABLE RE-CONSENT GRACE PERIOD`:** Existing `ACTIVE` members receive a configurable grace period when a new document version becomes mandatory; normal access continues during the grace period; after expiry, acceptance of the applicable new version is required before accessing consent-dependent services; never automatically suspend or deactivate an account; account lifecycle and membership lifecycle remain independent.
6. **DEC-M2-C2-06 — `FULL WITHDRAWAL DEFERRED`:** Full withdrawal functionality is excluded from `M2-C2`; preserve withdrawal-compatible append-only architecture; original acceptance evidence remains immutable; full withdrawal belongs to a separate future milestone after legal and operational policy approval.
7. **DEC-M2-C2-07 — `SEQUENTIAL VERSION IDENTIFIERS` (`OWNER APPROVED`):** Initial version `v1`, sequential `v2`, `v3`, ... independent per `(gym_id, consent_type)`, unique per gym and consent type, immutable once published, `SHA-256` bound, historically retrievable, never reused, concurrency-safe allocation, no `MINOR`/`MAJOR` or semantic-version classification.

---

## 2. Policy Dimensions Evaluated

### A. Publication Timestamp (`published_at`)

#### Evaluation & Requirements

- **Server-generated timestamp:** `published_at` must be generated exclusively by the server/database (`NOW()` / `CURRENT_TIMESTAMP`) inside the publication transaction.
- **UTC storage:** Stored in PostgreSQL as `TIMESTAMPTZ(6)` in UTC.
- **Immutable after successful publication:** Once set during `DRAFT -> PUBLISHED`, `published_at` must never be updated or cleared (`DEC-M2-C2-03`).
- **No client-supplied timestamp accepted:** Any client-supplied `publishedAt` field in a publish request must be rejected (strict schema validation) or ignored in favor of server time.
- **Publication actor & audit event:** Must record `published_by_user_id` (verified `GYM_OWNER` for that `gym_id` per `DEC-M2-C2-02`) and emit an immutable `audit_logs` event (`CONSENT_DOCUMENT_PUBLISHED` with `gym_id`, `consent_document_id`, `consent_type`, `version`, `content_sha256`, `published_at`).
- **Failed publication:** If validation, authorization, hash generation, version allocation, or DB commit fails, the transaction must roll back completely so no false `published_at` is persisted.
- **Public-availability meaning:** `published_at` establishes the exact authoritative instant when the document became locked, hash-verified, and publicly available to members of that gym (even if `effective_from` is later).

#### Options, Pros & Cons, and Recommendation

- **Option A1 (Mandatory Server-Only UTC `published_at`):** Server sets `published_at = NOW()` at commit; client cannot backdate or forward-date `published_at`.
  - _Pros:_ Tamper-proof audit trail; eliminates client clock skew; prevents retroactive legal backdating.
  - _Cons:_ None operationally; `GYM_OWNER` schedules future rollout via `effective_from` (Section B), not `published_at`.
- **Option A2 (Client-Supplied `published_at`):** Rejected as insecure and legally unreliable.
- **Recommended Default (`PROPOSED — NOT OWNER APPROVED`):** **Option A1 — Mandatory Server-Generated UTC `published_at`**, immutable upon commit, paired with `published_by_user_id` and immutable audit logging.
- **Legal, Security & Operational Implications:** Prevents backdating of legal notices; guarantees cryptographic/audit alignment between `published_at`, `content_sha256`, and `version`.
- **Requires Legal Review:** Confirm whether any statutory notice requires displaying `published_at` alongside `effective_from` in `Asia/Kolkata` on member-facing documents.
- **Proposed Owner-Decision Wording (`PROPOSED — NOT OWNER APPROVED`):**
  > `published_at` shall be strictly server-generated in UTC at the moment of atomic publication commit, stored immutably, never accepted from client input, never persisted on failed publication, and accompanied by the publishing `GYM_OWNER` actor ID and an immutable audit event.

---

### B. Effective Timestamp (`effective_from`)

#### Options Comparison

| Option                                               | Definition                                                                                                 | Advantages                                                                                                                                             | Disadvantages                                                                                                                    | Operational Complexity                                                                                   | Legal Implications                                                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **Option A — Immediate effectiveness only**          | `effective_from` always equals `published_at`. No future-effective publication.                            | Simplest lifecycle; only one active published document at any time; no scheduled-transition edge cases.                                                | Zero advance-notice window before a new version becomes effective (members only learn of changes when effective).                | **Low** — single `PUBLISHED` state without future scheduling.                                            | May be less favorable if legal counsel recommends advance notice before material Privacy/Terms changes take effect.          |
| **Option B — Immediate or future effectiveness**     | `effective_from >= published_at`. Equal timestamps = immediate; later timestamp = future-effective notice. | Supports both immediate updates (`effective_from == published_at`) and planned advance notice (`effective_from > published_at`) with clear separation. | Requires rules for advance viewing, early acceptance, and preventing overlapping future versions.                                | **Medium** — requires `effective_from <= NOW()` active-version resolution and future-version guardrails. | Aligns well with transparent notice practices under DPDP while still allowing immediate corrective releases.                 |
| **Option C — Separate mandatory-applicability date** | Adds a third timestamp (`mandatory_from`) distinct from `published_at` and `effective_from`.               | Separates "legally effective for new members" from "mandatory for existing members".                                                                   | Confusing mental model (3 dates + grace period); duplicates what `effective_from` + `DEC-M2-C2-05` grace period already achieve. | **High** — four date states (`published_at`, `effective_from`, `mandatory_from`, `grace_ends_at`).       | Harder to explain clearly to members and auditors without adding meaningful legal protection beyond Option B + grace period. |

#### Recommended Default (`PROPOSED — NOT OWNER APPROVED`)

**Recommend Option B (`effective_from >= published_at`)**:

- `effective_from` defaults to `published_at` (immediate effectiveness) unless `GYM_OWNER` explicitly provides a future `effective_from > published_at`.
- Reject `effective_from < published_at` (no retroactive effective dates).
- Reject Option C's extra `mandatory_from` timestamp because `effective_from` + the `DEC-M2-C2-05` configurable grace period already cleanly models mandatory applicability.

- **Security & Operational Implications:** Server enforces `effective_from >= published_at`; queries for the currently applicable version always evaluate `status = 'PUBLISHED' AND effective_from <= NOW()` on the server.
- **Requires Legal Review:** Confirm whether advance notice (`effective_from > published_at`) is required or optional for `PRIVACY_DPDP`, `TERMS_OF_SERVICE`, and `HEALTH_LIABILITY_WAIVER`.
- **Proposed Owner-Decision Wording (`PROPOSED — NOT OWNER APPROVED`):**
  > `effective_from` shall satisfy `effective_from >= published_at` (stored in UTC). Equal timestamps indicate immediate effectiveness; a later `effective_from` indicates a scheduled future-effective document. Retroactive effective dates (`effective_from < published_at`) and a separate third mandatory-applicability timestamp are not adopted.

---

### C. Future-Effective Documents

When `effective_from > published_at`, six sub-questions must be resolved by the owner (not decided on the owner's behalf):

| Sub-Question                                            | Option 1 (Proposed Default)                                                                                                                                                                                                   | Option 2 (Alternative)                                                                                         | Pros / Cons & Implications                                                                                                                                   |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Advance viewing by members**                       | **Allow advance viewing:** Members can read the published future-effective document with an "Effective from `<IST date>`" notice.                                                                                             | **Hide until `effective_from`:** Keep invisible to members until `effective_from`.                             | Advance viewing provides real notice and transparency; hiding defeats the purpose of publishing ahead of `effective_from`.                                   |
| **2. Voluntary early acceptance**                       | **Allow voluntary early acceptance** once `PUBLISHED` (even before `effective_from`).                                                                                                                                         | **Disallow early acceptance** until `effective_from <= NOW()`.                                                 | Early acceptance reduces friction on effective day; disallowing forces everyone to wait until `effective_from` to click accept.                              |
| **3. Validity & recording of early acceptance**         | **Valid & recorded immutably** with `consent_document_id`, `version`, `SHA-256`, and server `accepted_at` (`DEC-M2-C2-04`).                                                                                                   | **Not applicable** if early acceptance is disallowed.                                                          | Preserves complete, truthful evidence of exact version and timestamp accepted.                                                                               |
| **4. Preventing duplicate prompt on `effective_from`**  | **Satisfies re-consent:** Because `member_consents` already has an accepted row for that exact `consent_document_id` / `version`, no second prompt is shown on `effective_from`.                                              | **Re-prompt on `effective_from`** (poor UX, unnecessary if exact same `SHA-256` version was already accepted). | Avoiding duplicate prompts for the exact same immutable version prevents member frustration while preserving legal proof.                                    |
| **5. When supersession occurs**                         | **Supersedes at `effective_from`:** The prior version remains the active applicable version for onboarding/re-consent until `effective_from`, at which point the new version becomes active and supersedes the prior version. | **Supersedes at `published_at`:** Would leave a gap or force immediate use of a future-dated document.         | Superseding only at `effective_from` ensures new onboarding members before `effective_from` accept the currently effective terms, not future terms.          |
| **6. Preventing overlapping future-effective versions** | **At most one pending future-effective version per `(gym_id, consent_type)`** (or require any newer publication to have `effective_from` strictly after, or explicitly replace/retire the unstarted future version).          | **Allow multiple queued future versions** (e.g., `v2` effective Jan 1, `v3` effective Jan 15).                 | Single-pending-future rule is dramatically simpler to reason about, audit, and display to members; multiple queued future versions risk conflicting notices. |

- **Recommended Default (`PROPOSED — NOT OWNER APPROVED`):** Allow advance viewing of a future-effective published document, allow voluntary early acceptance recorded immutably under `DEC-M2-C2-04` (satisfying the requirement when `effective_from` arrives without a second prompt), supersede the prior active version only at `effective_from`, and allow **at most one** pending future-effective `PUBLISHED` version per `(gym_id, consent_type)`.
- **Requires Legal Review:** Confirm whether voluntary early acceptance of a future-effective `PRIVACY_DPDP` or `HEALTH_LIABILITY_WAIVER` is legally valid before `effective_from`, or whether acceptance must wait until `effective_from <= NOW()`.
- **Proposed Owner-Decision Wording (`PROPOSED — NOT OWNER APPROVED`):**
  > If `effective_from > published_at`, the future-effective document may be viewed by members in advance with its scheduled `effective_from` date; voluntary early acceptance is recorded immutably and satisfies the new version requirement without re-prompting on `effective_from`; the prior version remains active until `effective_from`; and at most one pending future-effective published version may exist per `(gym_id, consent_type)`.

---

### D. Re-Consent Grace-Period Trigger

#### Trigger Options Comparison

| Trigger Option                                  | Member Experience                                                                                                                                                     | Advance-Notice Implications                                                                                                                   | Exact Expiry Calculation                                            | Interaction with `DEC-M2-C2-05`                                                                                                     | Risk of Reducing Actual Grace Period                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **1. Starts at `published_at`**                 | Countdown begins immediately on publication, even if the document is not yet effective.                                                                               | Penalizes advance notice: a 15-day advance notice + 15-day grace period leaves **0 days** after `effective_from`.                             | `published_at + grace_days`                                         | Conflicts with `DEC-M2-C2-05` intent if grace expires before or on the day the document becomes effective.                          | **High** — any `effective_from > published_at` directly shrinks or eliminates the post-effective grace window. |
| **2. Starts at `effective_from` (Recommended)** | Existing `ACTIVE` members see an advance notice before `effective_from` (if scheduled) and receive the **full** configured grace period starting on `effective_from`. | Preserves full separation between advance notice (`published_at` -> `effective_from`) and grace window (`effective_from` -> `grace_ends_at`). | `effective_from + grace_days` (calendar-day boundary per Section E) | Directly aligns with `DEC-M2-C2-05`: normal access during grace, consent-dependent services gated after expiry, no auto-suspension. | **None** — members always receive 100% of the configured grace period after the document takes effect.         |
| **3. Starts at separate `mandatory_from`**      | Adds a fourth date for members to track.                                                                                                                              | Redundant with `effective_from` unless new members and existing members have different effective dates.                                       | `mandatory_from + grace_days`                                       | Unnecessary complexity over `DEC-M2-C2-05`.                                                                                         | **Low**, but high UI/audit confusion risk.                                                                     |

#### Recommended Default (`PROPOSED — NOT OWNER APPROVED`)

**Recommend Trigger Option 2 — Grace period starts at `effective_from`:**

- When `effective_from == published_at`, the grace period starts immediately upon publication.
- When `effective_from > published_at`, members receive advance notice before `effective_from` and the full grace period starting at `effective_from`.
- **Requires Legal Review:** Confirm that starting the grace period at `effective_from` satisfies DPDP notice expectations.
- **Proposed Owner-Decision Wording (`PROPOSED — NOT OWNER APPROVED`):**
  > The `DEC-M2-C2-05` re-consent grace period for existing `ACTIVE` members shall start at `effective_from` (never earlier at `published_at` when a document is future-effective), ensuring the full configured grace period remains available after the document takes effect.

---

### E. Timezone and Boundary Semantics

#### Evaluation

- **PostgreSQL UTC storage:** All timestamps (`published_at`, `effective_from`, `accepted_at`, `grace_ends_at`) are stored in PostgreSQL as UTC `TIMESTAMPTZ(6)`.
- **`Asia/Kolkata` (`IST`) display & business-day boundary:** All member-facing and `GYM_OWNER`-facing dates/times are displayed in `Asia/Kolkata` (`UTC+05:30`).
- **Calendar-day vs elapsed-hour grace periods:** Under the proposed calendar-day grace-period policy (`DEC-M2-C2-09` proposal), calendar days are evaluated in `Asia/Kolkata` rather than raw `N * 24` elapsed hours, so a member's deadline does not expire at an arbitrary mid-afternoon or midnight UTC time. (Actual grace-period duration remains pending in `DEC-M2-C2-09`.)
- **Inclusive / exclusive expiry boundaries:**
  - `effective_from`: Active when `server_now >= effective_from` (inclusive start).
  - Grace-period expiry (`grace_ends_at`): If `N` calendar days in `Asia/Kolkata` is approved, grace remains valid through `23:59:59.999999 IST` on the final grace day, i.e., expired when `server_now >= start_of_day_IST(effective_date + N + 1 days)` (exclusive upper bound in UTC).
- **DST & timezone considerations:** `Asia/Kolkata` (`IST`) does not observe Daylight Saving Time (`UTC+05:30` year-round), eliminating DST shift ambiguities; storing UTC in PostgreSQL ensures global consistency across servers.
- **Server-authoritative time:** All comparisons (`effective_from <= NOW()`, grace-period expiry checks, `published_at`, `accepted_at`) use server/database UTC time only. Client clocks are never trusted.

#### Options & Recommendation (`PROPOSED — NOT OWNER APPROVED`)

- **Option E1 (Recommended): UTC Storage + `Asia/Kolkata` Calendar-Day Boundary (`server_now >= next_IST_midnight` for expiry) + Server-Authoritative Time.**
  - _Pros:_ Predictable end-of-day deadlines for Indian gym members; zero DST issues; tamper-proof server time.
  - _Cons:_ Requires explicit `Asia/Kolkata` date math in backend service/DB helper.
- **Option E2 (Exact `N * 24h` Elapsed Hours from `effective_from`):** Simpler math, but expires mid-day if `effective_from` was 11:15 AM IST.
- **Requires Legal Review:** Confirm whether `Asia/Kolkata` calendar-day end-of-day (`23:59:59 IST`) is acceptable for legal notice deadlines.
- **Proposed Owner-Decision Wording (`PROPOSED — NOT OWNER APPROVED`):**
  > All timestamps shall be stored in PostgreSQL as UTC `timestamptz` and evaluated strictly against server-authoritative UTC time (never client clocks). Member-facing dates shall display in `Asia/Kolkata` (`IST`). Effectiveness begins inclusively at `server_now >= effective_from`, and calendar-day grace periods expire exclusively at `00:00:00 Asia/Kolkata` following the final grace day.

---

### F. Publication Failure and Correction

#### Evaluation & Controls

- **Atomic publication transaction:** Transitioning a document from `DRAFT` to `PUBLISHED` must execute inside a single PostgreSQL transaction (`runWithTenantContext()`):
  1. Verify caller is `GYM_OWNER` for `gym_id` (`DEC-M2-C2-02`).
  2. Lock the per-`(gym_id, consent_type)` sequence/document scope to serialize concurrent publication attempts.
  3. Allocate the next monotonic version (`v1`, `v2`, ...) under `DEC-M2-C2-07` (`UNIQUE (gym_id, consent_type, version)`).
  4. Compute server-side `SHA-256` content hash (`DEC-M2-C2-03`).
  5. Stamp server-generated UTC `published_at` and validate `effective_from >= published_at`.
  6. Update status to `PUBLISHED` (and mark prior active version `SUPERSEDED` if `effective_from == published_at`).
  7. Write immutable `audit_logs` record.
- **Concurrent publication attempts & duplicate version prevention:** Row-level locking on the gym/consent-type sequence + `UNIQUE (gym_id, consent_type, version)` guarantees concurrent publish requests cannot allocate duplicate versions or skip/reuse version numbers (`DEC-M2-C2-07`).
- **Handling failed publication:** If any step fails (e.g., validation error, authorization failure, concurrent conflict, DB error), the entire transaction rolls back: no `PUBLISHED` row is created, no `published_at` is persisted, no `v<N>` version number is consumed, and the document remains `DRAFT`.
- **Handling a mistakenly published document:** Because `PUBLISHED` documents are strictly immutable and cannot be edited or deleted (`DEC-M2-C2-03`), a mistakenly published document **must never** be deleted or modified in place. Correction requires creating and publishing a **new immutable version** (`v<N+1>`) that supersedes the mistaken version.
- **Audit evidence for publication & supersession:** Every publication (`CONSENT_DOCUMENT_PUBLISHED`) and supersession (`CONSENT_DOCUMENT_SUPERSEDED` or supersession metadata on the new publication event) must be recorded in immutable `audit_logs` with `gym_id`, `actor_user_id`, `consent_document_id`, `version`, `content_sha256`, `published_at`, and `effective_from`.

#### Recommended Default (`PROPOSED — NOT OWNER APPROVED`)

Adopt **Atomic Transactional Publication + Immutable Supersession-Only Correction** (no post-publish edits, no post-publish deletions, no version reuse on rollback).

- **Requires Legal Review:** Confirm whether an emergency corrective version (`v<N+1>`) published to fix a legal typo in `v<N>` is permitted to set `effective_from == published_at` immediately.
- **Proposed Owner-Decision Wording (`PROPOSED — NOT OWNER APPROVED`):**
  > Document publication shall execute atomically inside a concurrency-safe database transaction; failed publications roll back completely without consuming a version identifier or recording `published_at`. Mistakenly published documents shall never be edited or deleted and may only be corrected by publishing a new immutable sequential version (`v<N+1>`) with full publication and supersession audit logs.

---

## 3. Approved Owner Decision Record (`DEC-M2-C2-08`)

> **Decision ID:** `DEC-M2-C2-08` — **PUBLICATION AND EFFECTIVE-DATE POLICY**  
> **Status:** **`OWNER APPROVED — GOVERNANCE ONLY (2026-12-18)`**  
> **Implementation Status:** **`NOT AUTHORIZED`**  
> **Scope:** Consent-document publication and effective-date governance for `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER`.

| Sub-Decision                                                 | Status                            | Approved Governance Rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DEC-M2-C2-08-A — Publication Timestamp**                   | **OWNER APPROVED**                | `published_at` must be generated by the server in UTC; immutable after publication; clients must not supply or override `published_at`; publication and its timestamp must be committed atomically (a failed publication must not leave a partially published document).                                                                                                                                                                                                                                                                |
| **DEC-M2-C2-08-B — Effective Date**                          | **OWNER APPROVED**                | `effective_from >= published_at`. Equal timestamps mean immediate effectiveness upon publication; `effective_from > published_at` means effective at the specified future timestamp. Effective-date comparison must be server-authoritative using UTC timestamps; display in `Asia/Kolkata` must not alter stored values or server-side comparison.                                                                                                                                                                                     |
| **DEC-M2-C2-08-C — Future-Effective Document Availability**  | **OWNER APPROVED**                | Published future-effective documents must be available for members to view before `effective_from`; at most **one pending future-effective version** may exist per `(gym_id, consent_type)`; a future-effective version must not supersede the currently effective version before `effective_from`; the existing effective version remains applicable until the new version becomes effective.                                                                                                                                          |
| **DEC-M2-C2-08-D — Early Acceptance**                        | **OWNER APPROVED — CONDITIONAL**  | A member may voluntarily accept a published future-effective version before `effective_from`, recorded as an immutable acceptance event against exact document ID, version, and `SHA-256` hash; early acceptance must not alter `effective_from` or make the document effective prematurely. **Conditional on qualified legal review** confirming advance acceptance is legally valid and operationally appropriate for the relevant consent type; until complete, early acceptance must not be treated as approved for production use. |
| **DEC-M2-C2-08-E — Supersession & Grace-Period Trigger**     | **OWNER APPROVED**                | A future-effective version supersedes the preceding effective version only when `server_now >= effective_from`; the grace-period trigger for a newly mandatory version is `effective_from`, not `published_at`; publication alone must not start the grace period; `DEC-M2-C2-05` rules remain in force (normal access during grace, never auto-suspend/deactivate account).                                                                                                                                                            |
| **DEC-M2-C2-08-F — Grace-Period Counting & Expiry Boundary** | **DEFERRED — NOT OWNER APPROVED** | Precise calendar-day counting convention, exact expiry boundary, and treatment of partial first/final days are **not** approved by `DEC-M2-C2-08`; must be decided under `DEC-M2-C2-09` together with the configurable grace-period duration. No implementation may infer or assume a counting convention.                                                                                                                                                                                                                              |
| **DEC-M2-C2-08-G — Atomic Publication & Version Integrity**  | **OWNER APPROVED**                | Publication must be atomic and protected against concurrent publication conflicts; concurrent attempts for the same `(gym_id, consent_type)` must not create conflicting pending future-effective versions; failed transactions must not consume a version identifier or leave a partially published document; published documents remain immutable (`DEC-M2-C2-03`); any post-publication correction requires a new sequential version (`DEC-M2-C2-07`) with newly computed `SHA-256` hash and audit evidence.                         |

### Outstanding Legal and Operational Dependencies

1. Qualified legal review of early acceptance for each consent type (`DEC-M2-C2-08-D`).
2. Exact grace-period duration and counting/expiry convention under `DEC-M2-C2-09` (`DEC-M2-C2-08-F`).
3. Required notice and communication arrangements for future-effective documents.
4. Any legally required exceptions or urgent corrective publication procedures.

---

## 4. Remaining Pending Decisions

- `DEC-M2-C2-09`: Re-consent grace-period duration and counting/expiry convention (`PENDING OWNER APPROVAL`)
- `DEC-M2-C2-10`: Consent and audit retention policy (`PENDING OWNER APPROVAL`)
- `DEC-M2-C2-11`: IP collection policy (`PENDING OWNER APPROVAL`)
- `DEC-M2-C2-12`: Legal review and publication approval workflow (`PENDING OWNER APPROVAL`)
