# M2-C2 — Owner Decision Review & Resolution Preparation

**Project:** Gym Management & Fitness Platform  
**Milestone:** M2-C2 — Consent Collection, Versioning & History  
**Status:** `DEC-M2-C2-07 & DEC-M2-C2-08 OWNER APPROVED (2026-12-18; 08-D CONDITIONAL, 08-F DEFERRED TO 09) — DEC-M2-C2-09..12 PENDING — IMPLEMENTATION NOT AUTHORIZED`  
**Prior Milestones:** M2-C1 Conditionally Accepted; `DEC-M2-C2-01` through `DEC-M2-C2-08` Owner-Approved (`2026-12-18`)

> **IMPORTANT:** This document presents structured decision proposals (`DEC-M2-C2-07` through `DEC-M2-C2-12`) to support explicit Gym Owner approval. None of the recommendations below are approved until the Gym Owner explicitly confirms them. Bilingual (`en`, `te`) document support remains a proposed technical requirement, not an owner-approved governance decision. `M2-C2` implementation is **NOT** authorized.

---

## 1. Preserved Approved Decisions (Do Not Reopen)

The following six decisions recorded in [DEC_M2_C2_CONSENT_GOVERNANCE.md](./DEC_M2_C2_CONSENT_GOVERNANCE.md) and [M2_PRE_IMPLEMENTATION_DECISION_REGISTER.md](../reports/M2_PRE_IMPLEMENTATION_DECISION_REGISTER.md) are **OWNER APPROVED** and are preserved without modification:

1. **DEC-M2-C2-01 — `GYM_SPECIFIC`:** Each gym owns, approves, and maintains its own `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER`; platform templates do not automatically become approved gym documents.
2. **DEC-M2-C2-02 — `PUBLICATION GOVERNANCE`:** `GYM_OWNER` publishes for their own gym only; `SUPER_ADMIN` manages platform-level templates; `GYM_ADMIN`, `TRAINER`, and `STAFF` cannot publish; cross-gym publication is prohibited.
3. **DEC-M2-C2-03 — `STRICT IMMUTABILITY`:** Draft documents may be edited; published documents cannot be modified or deleted; every change requires a new version; every published version receives a `SHA-256` content hash; historical versions remain retrievable; database-level controls enforce immutability.
4. **DEC-M2-C2-04 — `COMPLETE ACCEPTANCE EVIDENCE`:** Required evidence includes gym ID, member ID, authenticated actor ID, consent type, consent document ID, exact accepted version, `SHA-256` document hash, server-generated acceptance timestamp, acceptance source, and relevant audit event. Raw IP collection is permitted only when justified by an approved retention policy; IP hashing and user-agent collection remain unapproved proposals.
5. **DEC-M2-C2-05 — `CONFIGURABLE RE-CONSENT GRACE PERIOD`:** Existing `ACTIVE` members receive a configurable grace period when a new document version becomes mandatory; normal access continues during the grace period; after expiry, acceptance of the applicable new version is required before accessing consent-dependent services; never automatically suspend or deactivate an account; account lifecycle and membership lifecycle remain independent.
6. **DEC-M2-C2-06 — `FULL WITHDRAWAL DEFERRED`:** Full withdrawal functionality is excluded from `M2-C2`; preserve withdrawal-compatible append-only architecture; original acceptance evidence remains immutable; full withdrawal belongs to a separate future milestone after legal and operational policy approval.

---

## 2. Six Proposed Owner Decisions (`DEC-M2-C2-07` – `DEC-M2-C2-12`)

---

### DEC-M2-C2-07 — Sequential Consent Document Version Identifiers (`OWNER APPROVED — 2026-12-18`)

- **Decision Status:** **OWNER APPROVED (`2026-12-18`)**
- **Selected Option:** **Option A — Sequential Version Identifiers**

#### Approved Rules

1. Initial version identifier shall be `v1`.
2. Subsequent versions shall increment sequentially: `v2`, `v3`, `v4`, and so on.
3. Version sequences shall be independent for each `(gym_id, consent_type)` combination.
4. Each published version shall have a unique version identifier within its gym and consent document type.
5. Published consent documents are immutable. Any content change requires creation and publication of a new version.
6. Every published version shall be associated with a server-computed `SHA-256` content hash.
7. Previously published versions and their associated hashes must remain historically retrievable, subject to the separately approved retention policy.
8. Previously issued version identifiers shall never be reused, even if a document is retired or superseded.
9. Version allocation must be concurrency-safe. Concurrent publication attempts must not allocate duplicate or reused version identifiers.
10. No `MINOR`/`MAJOR` or semantic-version classification is introduced by this decision.

#### Scope & Governance Boundary

- Applies independently to `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER` for gym-specific consent documents under `DEC-M2-C2-01`.
- Approves the versioning policy only; does **not** approve legal document wording, initial publication of any consent document, publication/effective timestamps, re-consent grace-period duration, retention periods, IP collection policy, or any application implementation or database migration.

---

### DEC-M2-C2-08 — Publication and Effective-Date Policy (`OWNER APPROVED — GOVERNANCE ONLY — 2026-12-18`)

- **Decision Status:** **OWNER APPROVED — GOVERNANCE ONLY (`2026-12-18`)** (see full breakdown in [DEC_M2_C2_08_PUBLICATION_EFFECTIVE_DATE_REVIEW.md](./DEC_M2_C2_08_PUBLICATION_EFFECTIVE_DATE_REVIEW.md))
- **DEC-M2-C2-08-A (Publication Timestamp — `OWNER APPROVED`):** Server-generated UTC `published_at`, immutable after publication, no client override, atomic commit (failed publication leaves no partial document).
- **DEC-M2-C2-08-B (Effective Date — `OWNER APPROVED`):** `effective_from >= published_at`; equal = immediate, greater = future; server-authoritative UTC comparison; `Asia/Kolkata` display only.
- **DEC-M2-C2-08-C (Future-Effective Availability — `OWNER APPROVED`):** Viewable by members before `effective_from`; at most one pending future-effective version per `(gym_id, consent_type)`; existing effective version remains applicable until `effective_from`.
- **DEC-M2-C2-08-D (Early Acceptance — `OWNER APPROVED — CONDITIONAL`):** Voluntary early acceptance recorded immutably against exact document ID, version, and `SHA-256` hash without altering `effective_from`; **conditional on qualified legal review** and not approved for production use until review completes.
- **DEC-M2-C2-08-E (Supersession & Grace-Period Trigger — `OWNER APPROVED`):** Supersedes prior version only when `server_now >= effective_from`; grace period triggers at `effective_from` (never `published_at`); `DEC-M2-C2-05` rules remain in force.
- **DEC-M2-C2-08-F (Grace-Period Counting & Expiry Boundary — `DEFERRED — NOT OWNER APPROVED`):** Calendar-day counting convention, exact expiry boundary, and partial-day treatment are deferred to `DEC-M2-C2-09`.
- **DEC-M2-C2-08-G (Atomic Publication & Version Integrity — `OWNER APPROVED`):** Atomic conflict-safe publication; failed transactions never consume a version ID; immutable (`DEC-M2-C2-03`); corrections require a new sequential version (`DEC-M2-C2-07`) with new `SHA-256` hash and audit evidence.

---

### DEC-M2-C2-09 — Re-Consent Grace Period

1. **Exact Unresolved Question:**  
   What should the re-consent grace-period duration be for existing `ACTIVE` members when a new consent version becomes mandatory, how is expiry calculated (`Asia/Kolkata`), should it be configurable per gym/publication, and which consent-dependent services are gated after expiry?

2. **Why This Decision Matters:**  
   `DEC-M2-C2-05` establishes that existing `ACTIVE` members continue normal access during the grace period, must accept the new version to use consent-dependent services after expiry, and are **never** automatically suspended or deactivated. Choosing too short a grace period disrupts members at the gym door; choosing too long a period delays legal acknowledgement of updated terms/waivers.

3. **Available Options (Proposals Only):**
   - **Option A — `7` Calendar Days:** Short acknowledgement window.
   - **Option B — `15` Calendar Days:** Balanced two-week operational window.
   - **Option C — `30` Calendar Days:** Extended monthly billing-cycle-aligned window.
   - **Configurability Sub-Option:** Fixed platform/gym default vs `GYM_OWNER`-configurable duration per update within owner-approved bounds (e.g., `7`–`30` days).

4. **Advantages & Disadvantages:**

   | Option               | Advantages                                                                                           | Disadvantages                                                                               |
   | -------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
   | **7 Calendar Days**  | Fast legal acknowledgement of updated terms/waivers.                                                 | Infrequent gym visitors (e.g., traveling for 10 days) may hit the gate on their next visit. |
   | **15 Calendar Days** | Balances timely acknowledgement with realistic gym-visit cadence; gives time for multiple reminders. | Slightly longer window where older consent version remains in transitional use.             |
   | **30 Calendar Days** | Minimal friction; captures almost all monthly-active members before expiry.                          | Delays mandatory acceptance of urgent legal/DPDP updates by a full month.                   |

5. **Recommended Default (Technical & Operational Reasoning):**  
   **Recommend `15` calendar days as the default (`GYM_OWNER`-configurable within approved bounds, e.g., `7`–`30` days, computed in `Asia/Kolkata` end-of-day `23:59:59`):**
   - **Start trigger:** `effective_from` (per `DEC-M2-C2-08` proposal).
   - **Expiry calculation:** `effective_from` + `N` calendar days ending at `23:59:59 Asia/Kolkata` (stored as exact UTC `timestamptz`), so members never lose access mid-day unexpectedly.
   - **Member communication:** Display a clear in-app re-consent banner immediately upon `effective_from` showing the deadline, plus optional notification reminders before expiry.
   - **Service-specific enforcement after expiry:** Gate consent-dependent operational services (gym check-in/attendance, new membership purchase/renewal/upgrade, trainer-session booking) while keeping account login, profile viewing, receipt viewing, and the consent-acceptance screen accessible. Never suspend or deactivate the account (`MemberProfile.status` and `User.status` remain unchanged; membership validity remains independent).

6. **Risks & Consequences:**
   - If consent-acceptance endpoints themselves were blocked after expiry, members would be locked out permanently. Keeping login + consent-acceptance accessible ensures self-service recovery without admin intervention.
   - `MINOR`/`MAJOR` classification is **not** introduced as approved policy; every mandatory update uses the approved configurable grace-period model (`DEC-M2-C2-05`).

7. **Exact Proposed Decision-Register Wording:**

   > **DEC-M2-C2-09 (PROPOSED):** Default re-consent grace period for existing `ACTIVE` members is `[15]` calendar days from `effective_from` (ending `23:59:59 Asia/Kolkata`), configurable by `GYM_OWNER` within approved bounds (`[7–30]` days). Normal access continues during the grace period; after expiry, consent-dependent services (check-in, new purchases/renewals, bookings) require acceptance of the new version while login, receipts, and consent acceptance remain accessible. Accounts are never auto-suspended or deactivated, and membership lifecycle remains independent.

8. **What Requires Legal Review:**  
   Confirm whether `PRIVACY_DPDP` or `HEALTH_LIABILITY_WAIVER` updates require a shorter maximum grace period or immediate re-acceptance before physical facility entry.

9. **Final Status:** `PENDING OWNER APPROVAL`

---

### DEC-M2-C2-10 — Consent and Audit Retention Policy

1. **Exact Unresolved Question:**  
   How long must the platform retain (a) original acceptance evidence, (b) published consent documents, (c) superseded consent versions, (d) consent-related audit events, and (e) future withdrawal-related records, and what happens when retention periods expire?

2. **Why This Decision Matters:**  
   DPDP principles require that personal data not be retained indefinitely without purpose, whereas Indian contract/tort/compliance defense and `DEC-M2-C2-03`/`04`/`06` require immutable proof of what a member accepted and when. Deleting a consent document prematurely invalidates acceptance evidence; keeping everything forever without justification creates DPDP compliance risk.

3. **Retention Matrix (Comparison of Approaches):**

   | Record Category                                      | Approach 1: Account-Lifecycle + Fixed Post-Closure Window                                | Approach 2: Statutory / Limitation-Aligned Fixed Period                      | Approach 3: Indefinite Retention | Implications (Legal, Operational, Storage, Evidentiary)                                                                                                                                                                                |
   | ---------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | **Original acceptance evidence (`member_consents`)** | Active account lifetime + `[X]` years after account closure/deletion.                    | Fixed `[Y]` years from `accepted_at` or membership end (whichever is later). | Never delete.                    | **Legal:** Approach 3 risks DPDP storage-limitation non-compliance; Approach 1/2 balances defense needs with DPDP. **Evidentiary:** Must outlive active membership & dispute window. **Storage:** Small row size (~200–400 bytes/row). |
   | **Published consent documents**                      | Retain while any linked acceptance record exists + `[X]` years.                          | Retain for at least the maximum retention of linked `member_consents`.       | Never delete published versions. | **Evidentiary:** Deleting a published document breaks `consent_document_id` / `SHA-256` verification. **Storage:** Negligible (text-only per gym).                                                                                     |
   | **Superseded consent versions**                      | Same as published documents if accepted by >= 1 member; shorter window if 0 acceptances. | Same fixed window as published documents.                                    | Never delete.                    | **Operational/Evidentiary:** Historical members may dispute terms from years prior; retaining accepted superseded versions is essential.                                                                                               |
   | **Audit events (`audit_logs`)**                      | Active + `[X]` years, with PII minimization/anonymization after operational window.      | Fixed `[Y]` years per security/compliance policy.                            | Never delete.                    | **Legal/Security:** Audit logs support forensic security; minimizing PII in `audit_logs` reduces DPDP exposure after operational retention.                                                                                            |
   | **Future withdrawal-related records**                | Same window as original acceptance evidence (`DEC-M2-C2-06`).                            | Same fixed window from withdrawal timestamp.                                 | Never delete.                    | **Legal/Evidentiary:** Must prove both prior lawful processing and exact cessation timestamp when withdrawal is implemented later.                                                                                                     |

4. **Advantages & Disadvantages Summary:**
   - **Fixed Post-Closure / Limitation-Aligned Retention (Approaches 1 & 2):** Compliant with DPDP purpose-limitation and data-minimization principles when paired with legal sign-off; requires scheduled retention/archival jobs later.
   - **Indefinite Retention (Approach 3):** Simple operationally, but creates unnecessary DPDP exposure and cannot be silently adopted without explicit legal justification.

5. **Recommended Default (Technical & Operational Reasoning):**  
   **Recommend Approach 1 (Active Account Lifetime + Legal-Counsel-Defined Post-Closure Window) with Referential Integrity Protection for Published/Superseded Documents:**
   - Retain published and superseded consent document texts for at least as long as any linked `member_consents` acceptance record exists (never orphan an acceptance record's document/hash reference).
   - Retain acceptance evidence, audit events, and future withdrawal records for an explicit owner-approved, legally justified post-closure period (exact years `PENDING LEGAL REVIEW`, not invented here).
   - Keep `audit_logs` free of unnecessary PII (`DEC-M2-C2-04`).

6. **Risks & Consequences:**
   - Inventing a retention duration (e.g., 3, 5, or 7 years) without legal advice could conflict with Indian limitation periods or DPDP obligations.
   - Deleting `consent_documents` rows while `member_consents` rows still reference them would violate `DEC-M2-C2-03` and `DEC-M2-C2-04`.

7. **Exact Proposed Decision-Register Wording:**

   > **DEC-M2-C2-10 (PROPOSED):** Retain `member_consents` acceptance evidence, `audit_logs`, and future withdrawal records for the active member lifecycle plus a legally justified post-closure retention period (`[PENDING LEGAL SPECIFICATION]`). Published and superseded `consent_documents` must be retained for at least as long as any linked acceptance record exists. Indefinite retention of personal data is not authorized without explicit legal justification.

8. **What Requires Legal Review:**  
   Qualified Indian legal/DPDP counsel must specify the exact post-closure retention period(s) for contract/waiver defense vs DPDP obligations, and define whether post-retention handling requires hard deletion or irreversible anonymization.

9. **Final Status:** `PENDING OWNER APPROVAL`

---

### DEC-M2-C2-11 — IP Collection Policy

1. **Exact Unresolved Question:**  
   Should `member_consents` collect (A) no IP address, (B) raw IP address with a defined and justified retention period, or (C) IP hashing (only if independently justified), and how does this align with `DEC-M2-C2-04` and the Privacy Notice?

2. **Why This Decision Matters:**  
   `member_consents` currently has a nullable `ip_address VARCHAR(64)` column from `M2-A`. Under `DEC-M2-C2-04`, raw IP collection is permitted **only** when justified by an approved retention policy, and neither IP hashing nor user-agent collection is an owner-approved mandatory requirement.

3. **Available Options Comparison:**

   | Dimension                       | Option A: No IP Collection                                                                                    | Option B: Raw IP with Defined Retention                                                                                | Option C: IP Hashing (Only If Independently Justified)                                                                |
   | ------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
   | **Privacy & Data Minimization** | Best DPDP data minimization; stores zero network-origin PII on consent rows.                                  | Highest PII exposure; raw IP is personal/identifiable data requiring explicit retention/purge controls.                | Reduces plaintext IP exposure, but keyed/salted hashes remain linkable personal data while key exists.                |
   | **Evidentiary Usefulness**      | Relies on authenticated `actor_user_id`, JWT/session provenance, `accepted_at`, `source`, and `SHA-256` hash. | Strongest direct network-origin attribution for fraud/dispute defense (when proxy headers are trusted).                | Moderate; proves correlation only if HMAC key is retained and verified, weaker than raw IP in court unless explained. |
   | **Security Implications**       | Zero IP leakage risk in DB backups/exports.                                                                   | Breach of consent table exposes member IPs; requires trusted proxy (`X-Forwarded-For`) validation to prevent spoofing. | Requires HMAC pepper/key management and rotation policy; still needs trusted proxy validation.                        |
   | **Retention & Deletion**        | No IP purge logic needed.                                                                                     | Requires explicit retention period and scheduled nullification/purge job when IP retention expires.                    | Requires retention policy for hashes and key lifecycle; not exempt from DPDP.                                         |
   | **Privacy Notice Impact**       | Simplest disclosure (no IP collection for consent).                                                           | Must explicitly disclose IP collection, purpose, and retention period in `PRIVACY_DPDP`.                               | Must disclose IP processing/hashing purpose and retention in `PRIVACY_DPDP`.                                          |

4. **Advantages & Disadvantages:**
   - **Option A** eliminates IP retention complexity and DPDP exposure while still capturing full authenticated evidence (`actor_user_id`, `accepted_at`, `source`, `document_sha256`, `audit_logs`).
   - **Option B** maximizes dispute attribution if legal counsel specifically requires network IP, at the cost of strict retention/purge obligations.
   - **Option C** adds cryptographic/key-management overhead without delivering either Option A's zero-IP simplicity or Option B's direct raw-IP clarity unless independently justified.

5. **Recommended Default (Technical & Operational Reasoning):**  
   **Recommend Option A (No IP collection on `member_consents`) unless legal counsel explicitly requires Option B (Raw IP with defined retention):**  
   Because member consent acceptance in this platform already requires an authenticated session (`actor_user_id` derived from verified JWT) and server-generated `accepted_at` + `audit_logs`, Option A satisfies `DEC-M2-C2-04` with maximum DPDP data minimization and zero premature IP-hashing/user-agent complexity. If legal counsel requires IP evidence, Option B with a strict retention/purge window is clearer than unapproved IP hashing.

6. **Risks & Consequences:**
   - Collecting raw IP (`Option B`) without an approved retention policy or Privacy Notice disclosure would directly violate `DEC-M2-C2-04`.
   - Making IP hashing or user-agent collection mandatory without owner approval is prohibited.

7. **Exact Proposed Decision-Register Wording:**

   > **DEC-M2-C2-11 (PROPOSED):** Adopt **Option A (No IP collection)** on `member_consents` (relying on authenticated `actor_user_id`, `accepted_at`, `source`, `document_sha256`, and `audit_logs`), unless legal counsel explicitly justifies **Option B (Raw IP with a defined retention and purge policy)**. IP hashing and user-agent collection are not mandatory.

8. **What Requires Legal Review:**  
   Confirm with Indian legal/DPDP counsel whether authenticated user/session evidence is sufficient for consent/waiver enforceability without IP addresses, or whether raw IP with a defined retention period is legally required.

9. **Final Status:** `PENDING OWNER APPROVAL`

---

### DEC-M2-C2-12 — Legal Review and Publication Approval

1. **Exact Unresolved Question:**  
   What formal pre-publication review, translation-verification, and sign-off workflow must be completed before a `GYM_OWNER` can publish `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER`?

2. **Why This Decision Matters:**  
   `DEC-M2-C2-01` and `DEC-M2-C2-02` assign each gym's `GYM_OWNER` sole authority to publish gym-specific documents, while `GYM_ADMIN`, `TRAINER`, `STAFF`, and cross-gym actors are blocked. Without a structured pre-publication checklist and recorded sign-off, unreviewed or inconsistent English/Telugu legal texts could be published immutably (`DEC-M2-C2-03`).

3. **Available Options:**
   - **Option A — Mandatory Pre-Publication Attestation & Checklist Workflow:** Before `DRAFT -> PUBLISHED` succeeds, all required legal/policy prerequisites (approved EN/TE wording, translation consistency, initial version ID, `effective_from`, retention & IP policy alignment) must be confirmed by `GYM_OWNER`, and the server computes `SHA-256`, sets UTC `published_at`, and writes an immutable `audit_logs` entry.
   - **Option B — Unvalidated Direct Publish by `GYM_OWNER`:** `GYM_OWNER` can publish any draft text at any time with no checklist/attestation gate.

4. **Advantages & Disadvantages:**

   | Option                                      | Advantages                                                                                                                        | Disadvantages                                                                                                              |
   | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
   | **Option A (Attestation & Checklist Gate)** | Creates an auditable governance record of legal review, translation consistency, and owner sign-off before immutable publication. | Adds one explicit confirmation step for `GYM_OWNER` during publication.                                                    |
   | **Option B (Unvalidated Direct Publish)**   | Fastest to publish.                                                                                                               | High risk of publishing placeholder text, unreviewed Telugu translations, or non-compliant terms into an immutable record. |

5. **Recommended Default (Technical & Operational Reasoning):**  
   **Recommend Option A (Mandatory Pre-Publication Attestation & Checklist Workflow):**  
   Preserves `DEC-M2-C2-02` (`GYM_OWNER` publishes for own gym only; `SUPER_ADMIN` manages platform templates; `GYM_ADMIN`/`TRAINER`/`STAFF` cannot publish; cross-gym publication prohibited) while ensuring that every published version has:
   1. Approved English wording and (when bilingual technical design is enabled) reviewed Telugu wording with confirmed translation consistency across all three consent types (`TERMS_OF_SERVICE`, `PRIVACY_DPDP`, `HEALTH_LIABILITY_WAIVER`).
   2. Approved version identifier (`DEC-M2-C2-07`), publication/effective timestamps (`DEC-M2-C2-08`), grace-period configuration (`DEC-M2-C2-09`), retention policy (`DEC-M2-C2-10`), and IP policy (`DEC-M2-C2-11`).
   3. Server-generated `SHA-256` hash (`DEC-M2-C2-03`) and recorded `GYM_OWNER` legal-review attestation metadata in `audit_logs`.

6. **Risks & Consequences:**
   - Because `PUBLISHED` documents are strictly immutable (`DEC-M2-C2-03`), any legal or translation mistake published without review forces an immediate new version and re-consent cycle.

7. **Exact Proposed Decision-Register Wording:**

   > **DEC-M2-C2-12 (PROPOSED):** Require completion of the pre-publication legal review and attestation checklist (EN wording, TE wording/translation consistency if enabled, all three consent types, approved version IDs, publication/effective timestamps, retention policy, IP policy, and recorded legal-review evidence) before `GYM_OWNER` can transition a gym-specific document from `DRAFT` to `PUBLISHED`. Server-side publication computes `SHA-256`, records UTC `published_at`, enforces `GYM_OWNER` own-gym authority (`DEC-M2-C2-02`), and logs an immutable audit event.

8. **What Requires Legal Review:**  
   Confirm the required evidence of legal review (e.g., legal counsel sign-off reference/date) and confirm translation-consistency responsibility between English and Telugu texts.

9. **Final Status:** `PENDING OWNER APPROVAL`

---

## 3. Owner Decision Register (`DEC-M2-C2-07` – `DEC-M2-C2-12`)

| Decision ID  | Subject                     | Recommendation                                                                                                                      | Owner status            |
| ------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| DEC-M2-C2-07 | Version identifiers         | Option A — Sequential (`v1`, `v2`, `v3`, ...)                                                                                       | APPROVED (`2026-12-18`) |
| DEC-M2-C2-08 | Publication/effective dates | `effective_from >= published_at`, UTC atomic publish, 1 pending future, grace at `effective_from` (08-D conditional, 08-F deferred) | APPROVED (`2026-12-18`) |
| DEC-M2-C2-09 | Grace period duration       | Proposed                                                                                                                            | PENDING                 |
| DEC-M2-C2-10 | Data retention              | Proposed                                                                                                                            | PENDING                 |
| DEC-M2-C2-11 | IP collection               | Proposed                                                                                                                            | PENDING                 |
| DEC-M2-C2-12 | Legal approval workflow     | Proposed                                                                                                                            | PENDING                 |

> **Gate:** No proposal in this table becomes an approved decision until the Gym Owner explicitly approves it. `M2-C2` implementation remains **NOT AUTHORIZED**.
