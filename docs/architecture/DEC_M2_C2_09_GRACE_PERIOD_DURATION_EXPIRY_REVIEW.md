# DEC-M2-C2-09 — Grace-Period Duration & Expiry Policy Review

**Project:** Gym Management & Fitness Platform  
**Milestone:** M2-C2 — Consent Collection, Versioning & History  
**Decision ID:** `DEC-M2-C2-09`  
**Status:** `PENDING OWNER APPROVAL — DOCUMENTATION ONLY — IMPLEMENTATION NOT AUTHORIZED`  
**Prior Approved Baseline:** `DEC-M2-C2-01` through `DEC-M2-C2-08` (`OWNER APPROVED — GOVERNANCE ONLY`, `08-D` conditional on legal review, `08-F` deferred to `DEC-M2-C2-09`)

> **IMPORTANT:** This document presents policy options, trade-offs, technical/operational recommendations, and legal questions for Gym Owner review. **No option or recommendation in this document is approved.** `M2-C2` implementation is **NOT** authorized.

---

## 1. Preserved Approved Governance Baseline (`DEC-M2-C2-01` – `DEC-M2-C2-08`)

1. **DEC-M2-C2-04 (`COMPLETE ACCEPTANCE EVIDENCE`):** Acceptance records require `gym_id`, `member_id`, authenticated `actor_user_id`, `consent_type`, `consent_document_id`, exact accepted `version`, `SHA-256` document hash, server-generated `accepted_at`, `source`, and `MEMBER_CONSENT_ACCEPTED` audit event. Raw IP collection is permitted only when justified by an approved retention policy; IP hashing and user-agent collection are not mandatory requirements.
2. **DEC-M2-C2-05 (`CONFIGURABLE RE-CONSENT GRACE PERIOD`):** Existing `ACTIVE` members receive a configurable grace period when a new document version becomes mandatory; normal access continues during the grace period; after expiry, new acceptance is required before consent-dependent services; missing re-consent must **never** automatically suspend or deactivate the member account; account lifecycle and membership lifecycle remain independent.
3. **DEC-M2-C2-07 (`SEQUENTIAL VERSIONING`):** Sequential identifiers `v1`, `v2`, `v3`, ... independent per `(gym_id, consent_type)`; immutable once published; `SHA-256` hashed; historically retrievable subject to approved retention policy; never reused; no `MINOR`/`MAJOR` classification.
4. **DEC-M2-C2-08 (`PUBLICATION & EFFECTIVE-DATE POLICY`):** `published_at` is server-generated UTC and immutable; `effective_from >= published_at`; future-effective documents are viewable before `effective_from`; at most one pending future-effective version per `(gym_id, consent_type)`; early acceptance (`08-D`) is conditional on qualified legal review before production use; supersession occurs only when `server_now >= effective_from`; grace-period trigger is `effective_from` (never `published_at`); calendar-day counting, partial-day treatment, and expiry boundary (`08-F`) are deferred to `DEC-M2-C2-09`.

---

## 2. Policy Dimensions Evaluated (All `PENDING OWNER APPROVAL`)

### A. Configurable Grace-Period Duration

#### Options Evaluated

| Option                                           | Notice & Accessibility                                                                                          | Operational Burden on Staff                                                                              | Risk of Prolonged Unconsented Operation                                                  | Fairness to Infrequent Members                                                    | Per-Consent-Type Fit                                                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **3 Calendar Days**                              | Very short notice window; members visiting twice a week may miss the window.                                    | **High:** Front-desk staff face frequent check-in blocks and member complaints.                          | **Low:** Shortest period under superseded terms.                                         | **Low:** Penalizes members away for a weekend or short trip.                      | Might suit urgent legal corrections, but harsh as a general default.                                                 |
| **7 Calendar Days**                              | Covers a full weekly workout cycle for regular attendees.                                                       | **Moderate:** Manageable with clear in-app banners from `effective_from`.                                | **Low–Moderate:** One-week transition window.                                            | **Moderate:** Fair for weekly visitors; tight for bi-weekly or traveling members. | Reasonable minimum bound if gym-configurable.                                                                        |
| **15 Calendar Days**                             | Covers two full weeks; supports multiple reminders before expiry.                                               | **Low–Moderate:** Most active members see and accept prompts organically.                                | **Moderate:** Two weeks of transitional operation under prior acceptance.                | **High:** Accommodates short travel, illness, or infrequent schedules.            | Strong general-purpose default across `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER`.             |
| **30 Calendar Days**                             | Full monthly cycle; lowest disruption to member routines.                                                       | **Very Low:** Almost all monthly members complete re-consent before expiry.                              | **Higher:** Up to a month after `effective_from` before consent-dependent services gate. | **Very High:** Covers almost all active gym members.                              | May be longer than desired for urgent `HEALTH_LIABILITY_WAIVER` or `PRIVACY_DPDP` updates.                           |
| **Gym-Configurable within Owner-Approved Range** | Allows each gym (`GYM_OWNER`) to choose an appropriate duration (e.g., within `[7–30]` days) per gym or update. | **Low:** Adapts to gym size and member cadence while preventing extreme values (`0` days or `365` days). | **Controlled:** Bounded by platform/owner-approved min/max guardrails.                   | **High:** Balances gym operational reality with member fairness.                  | Allows `HEALTH_LIABILITY_WAIVER` or `PRIVACY_DPDP` to use tighter bounds than `TERMS_OF_SERVICE` if legally advised. |

- **Legal Constraint Note:** No specific duration (3, 7, 15, or 30 days) is claimed to be legally required; qualified legal review must confirm whether DPDP or liability-waiver enforceability constrains the maximum permissible grace period.

---

### B. Duration Measurement

| Measurement Approach                                             | Definition                                                                                                                                                                        | Timezone & DST Considerations                                                                                                                          | Pros & Cons                                                                                                                                                                        |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Calendar Days in `Asia/Kolkata`**                           | Duration is counted in `Asia/Kolkata` (`IST`, `UTC+05:30`) calendar dates; stored UTC timestamps are converted to `IST` solely for policy boundary evaluation and member display. | `Asia/Kolkata` has no Daylight Saving Time (`UTC+05:30` year-round), eliminating DST shift bugs. PostgreSQL continues storing exact UTC `TIMESTAMPTZ`. | **Pros:** Predictable human dates ("expires 25 Jan at end of day"). **Cons:** Requires explicit partial-first-day rule (Section D).                                                |
| **2. Elapsed 24-Hour Periods (`N * 24h`) from `effective_from`** | Exact timestamp arithmetic: `grace_ends_at = effective_from + (N * 24 hours)` in UTC.                                                                                             | Pure UTC duration; completely independent of timezone rules, though displayed in `Asia/Kolkata`.                                                       | **Pros:** Exact mathematical duration; zero partial-day ambiguity. **Cons:** If `effective_from` is `14:30 IST`, grace expires mid-afternoon (`14:30 IST`) rather than end of day. |
| **3. Configurable Policy with Defined Measurement Convention**   | Store both `grace_days` and an explicit `measurement_mode` (or fix one platform-wide convention) in gym/document configuration.                                                   | Same UTC storage with explicit `Asia/Kolkata` interpretation when calendar-day mode is used.                                                           | **Pros:** Maximum flexibility. **Cons:** Adds testing and UI explanation complexity if multiple modes exist simultaneously.                                                        |

---

### C. Expiry Boundary

Using a hypothetical effective timestamp of **`2027-01-10T09:00:00Z`** (**`2027-01-10 14:30:00 IST`**) and a **`7`-day** grace period:

| Expiry Boundary Option                                                              | Timeline Example (`effective_from = 2027-01-10 14:30:00 IST`, `N = 7`)   | Exact Expiry Instant (UTC & IST)                       | Boundary Type                                                                                                                 |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| **Option C1: Exact Elapsed-Time Expiry (`N * 24h`)**                                | Grace runs from `2027-01-10 14:30:00 IST` for `7 * 24` hours.            | **`2027-01-17 14:30:00 IST`** (`2027-01-17T09:00:00Z`) | **Exclusive upper bound** (`expired` when `server_now >= grace_ends_at`).                                                     |
| **Option C2: Local Midnight After Final Grace Day (Day 1 = `effective_from` date)** | Day 1 = `10 Jan` (partial), Day 2 = `11 Jan`, ..., Day 7 = `16 Jan`.     | **`2027-01-17 00:00:00 IST`** (`2027-01-16T18:30:00Z`) | **Exclusive upper bound** (`expired` when `server_now >= 2027-01-17 00:00:00 IST`; `16 Jan 23:59:59.999 IST` is still valid). |
| **Option C3: Full-Day Interpretation Excluding Partial First Day**                  | Partial `10 Jan` is bonus time; Day 1 = `11 Jan`, ..., Day 7 = `17 Jan`. | **`2027-01-18 00:00:00 IST`** (`2027-01-17T18:30:00Z`) | **Exclusive upper bound** (`expired` when `server_now >= 2027-01-18 00:00:00 IST`; member gets >= 7 full calendar days).      |

- **Note:** None of C1, C2, or C3 is selected on the owner's behalf; owner approval is required to fix the exact boundary.

---

### D. Partial First and Final Days

- **Does the effective date count as Day 1?**
  - Under **Option C2**, the calendar date of `effective_from` counts as Day 1 even if `effective_from` occurs at `23:55:00 IST` (leaving only 5 minutes on Day 1).
  - Under **Option C3**, a partial first day is excluded from the count (Day 1 begins at `00:00:00 IST` the next day, unless `effective_from` is exactly `00:00:00 IST`), guaranteeing every member at least `N` full calendar days.
- **Final day inclusivity:** Under both C2 and C3, using an exclusive `server_now >= next_day_00_00_00_IST` check makes the entire final grace day inclusive up to `23:59:59.999999 IST` without microsecond-gap bugs (`23:59:59` vs `23:59:59.999`).
- **Effective timestamps close to midnight:** If a gym publishes at `23:50:00 IST` with immediate effect (`effective_from == published_at`), Option C2 would effectively cost members a full day of grace; Option C3 (or Option C1) avoids this cliff.
- **Deterministic calculation:** Computing and persisting `grace_ends_at` (or evaluating from immutable `effective_from` + `grace_days` using one deterministic server-side `Asia/Kolkata` helper) prevents inconsistent calculations across API, worker, and UI.

---

### E. Early Acceptance

Preserving **DEC-M2-C2-08-D**: early acceptance remains **conditional on qualified legal review** before production use, must be bound to exact `consent_document_id`, `version`, and `SHA-256` hash, and must never alter `effective_from`.

| Post-Early-Acceptance Option                              | Behavior at `effective_from`                                                                                                                                                            | Trade-Offs                                                                                                                                                                                           |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Option E1: No further action at `effective_from`**      | Member already holds an immutable acceptance record for the exact `consent_document_id`, `version`, and `SHA-256` hash; treated as compliant immediately when `effective_from` arrives. | **Pros:** Zero duplicate friction; rewards proactive members. **Cons:** Requires legal counsel confirmation that advance acceptance is valid for each consent type.                                  |
| **Option E2: Reconfirmation at `effective_from`**         | Member must re-confirm on/after `effective_from` before early acceptance counts for post-effective service access.                                                                      | **Pros:** Ensures affirmative consent on/after the legal effective date. **Cons:** Creates a second prompt for the exact same document version, negating much of the UX benefit of early acceptance. |
| **Option E3: Consent-type-specific / Legal-review-gated** | Disable early acceptance until legal review completes (per `DEC-M2-C2-08-D`), or enable Option E1 only for consent types cleared by legal counsel.                                      | **Pros:** Strictly respects `DEC-M2-C2-08-D` production gate while keeping architecture ready.                                                                                                       |

---

### F. Acceptance During Grace Period

- **Immediate removal from pending re-consent state:** As soon as the member submits acceptance during the grace period, the pending re-consent requirement for that `(gym_id, consent_type)` is cleared immediately.
- **Atomic recording & status recalculation:** Inserting the immutable `member_consents` row, writing the `MEMBER_CONSENT_ACCEPTED` audit log, and re-evaluating the member's compliance state must occur inside a single `runWithTenantContext()` transaction.
- **Duplicate submissions & idempotency:** Repeated clicks/submissions for the exact same `(gym_id, member_id, consent_document_id)` must be handled idempotently (no duplicate acceptance rows or 500 errors).
- **Multiple consent types:** `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER` have independent effective dates and independent grace periods; accepting one updates only that consent type while any other expired consent type remains pending.

---

### G. Expiry Consequences & Proposed Service-Classification Matrix

Preserving **DEC-M2-C2-05**: account lifecycle (`User.status` / `MemberProfile.status`) and membership lifecycle remain independent; missing re-consent **never** auto-suspends, deactivates, or cancels a membership.

| Service category                                 | During grace                | After expiry without acceptance _(Proposed for Owner & Legal Review)_                                                                                                    |
| ------------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Viewing general account/profile information**  | **Allowed** (normal access) | **Allow (Read-only)** — Member should still view their own account/profile details.                                                                                      |
| **Viewing historical attendance**                | **Allowed** (normal access) | **Allow (Read-only)** — Historical records remain visible; no retroactive erasure.                                                                                       |
| **QR check-in**                                  | **Allowed** (normal access) | **Gate / Require re-consent** — Physical facility entry / check-in is a primary consent-dependent service (especially `HEALTH_LIABILITY_WAIVER` and `TERMS_OF_SERVICE`). |
| **Starting a new workout**                       | **Allowed** (normal access) | **Gate / Require re-consent** — Active workout execution depends on current `HEALTH_LIABILITY_WAIVER` / `TERMS_OF_SERVICE` acknowledgement.                              |
| **Viewing previously assigned diet plan**        | **Allowed** (normal access) | **Evaluate (Allow read-only vs Gate)** — Owner/legal review needed on whether viewing already-assigned plans continues or requires updated `PRIVACY_DPDP` consent.       |
| **Creating/updating health-related information** | **Allowed** (normal access) | **Gate / Require re-consent** — Collecting new health/sensitive personal data requires current `PRIVACY_DPDP` / `HEALTH_LIABILITY_WAIVER` basis.                         |
| **Payment and membership renewal**               | **Allowed** (normal access) | **Gate new purchases/renewals; allow viewing past receipts** — New contracts/renewals should bind to current `TERMS_OF_SERVICE`; historical receipts remain accessible.  |
| **Consent document viewing and acceptance**      | **Allowed** (normal access) | **Always Allowed** — Must never be blocked so members can read and accept the updated consent to restore full service access.                                            |
| **Emergency/SOS access**                         | **Allowed** (normal access) | **Always Allowed** — Emergency/safety/SOS and grievance/contact access must **never** be blocked by missing re-consent.                                                  |

> **Legal Note:** No restriction above is claimed to be legally mandatory without qualified legal review. Moreover, consent acceptance alone does not resolve every legal basis for processing personal or health-related data under DPDP (e.g., statutory/safety/emergency obligations).

---

### H. Configuration Governance

- **Who can configure:** Per `DEC-M2-C2-02`, only `GYM_OWNER` (for their own gym) has publication/governance authority over gym-specific documents; `GYM_ADMIN`, `TRAINER`, `STAFF`, and cross-gym actors cannot publish. (Whether `GYM_OWNER` sets a gym-level default or per-publication grace period within owner-approved bounds is pending owner decision.)
- **Gym-specific configuration:** Aligned with `DEC-M2-C2-01`, grace-period configuration should be gym-specific (within any platform/owner-approved min/max guardrails).
- **Prospective vs retroactive changes:** Changing the configured grace period must apply **prospectively** to future publications only, never retroactively shortening an already-active grace period.
- **Shortening or extending an active grace period:** Active grace periods should **never** be shortened mid-flight (breaks member notice fairness). Extending an active grace period may be allowed only via an explicit `GYM_OWNER` action with an immutable audit event if operationally required.
- **Audit events:** Every grace-period configuration change (and any active-grace extension, if permitted) must emit an immutable `audit_logs` record (`actor_user_id`, `gym_id`, old/new values, timestamp).
- **Per-consent-type configurability:** `TERMS_OF_SERVICE`, `PRIVACY_DPDP`, and `HEALTH_LIABILITY_WAIVER` may have independent grace periods if legally/operationally desired, or share one gym default.

---

## 3. Recommendations & Legal Questions (`NOT OWNER APPROVED`)

### Technical Recommendation (`PROPOSED — NOT OWNER APPROVED`)

- Store all timestamps in UTC `TIMESTAMPTZ` and evaluate all deadlines against server UTC `NOW()`.
- Use **Option C3** (full-day `Asia/Kolkata` boundary excluding a partial first day, expiring exclusively at `00:00:00 Asia/Kolkata` after Day `N`) or **Option C1** (`N * 24h` elapsed) to avoid the midnight-cliff defect of Option C2.
- Persist an explicit deterministic `grace_days` (or `grace_ends_at`) per published document version so active grace periods are never altered silently by later config edits.
- Keep `member_consents` idempotent per `(gym_id, member_id, consent_document_id)` and keep `User.status` / `MemberProfile.status` / `Membership.status` completely decoupled from consent expiry.

### Operational Recommendation (`PROPOSED — NOT OWNER APPROVED`)

- Adopt a **`15`-calendar-day default** grace period, optionally gym-configurable by `GYM_OWNER` within **`7`–`30` calendar days** per consent publication.
- Keep login, profile viewing, historical attendance, past receipts, emergency/SOS, and consent viewing/acceptance **always accessible**, while gating QR check-in, new workouts, new health-data entry, and new purchases/renewals after grace expiry.
- Keep early acceptance disabled in production until qualified legal review clears `DEC-M2-C2-08-D`.

### Legal Questions Requiring Qualified Review

1. Does Indian DPDP or contract/waiver law constrain the maximum re-consent grace period for `PRIVACY_DPDP`, `TERMS_OF_SERVICE`, or `HEALTH_LIABILITY_WAIVER`?
2. Is `Asia/Kolkata` end-of-day (`23:59:59 IST`) or exact `N * 24h` elapsed expiry preferred for legal notice certainty?
3. Under `DEC-M2-C2-08-D`, is voluntary early acceptance before `effective_from` legally valid without reconfirmation on `effective_from`?
4. Which exact services (especially viewing previously assigned diet plans and renewing memberships) may continue vs must be gated after grace expiry under DPDP?
5. What legal bases other than consent (e.g., emergency/safety/statutory obligations) govern read-only historical records and SOS access?

### Owner Decisions Required

The Gym Owner must explicitly approve or select options for `DEC-M2-C2-09-A` through `DEC-M2-C2-09-H` in Section 4 below before `M2-C2` implementation can be planned/authorized.

---

## 4. Proposed Owner Decision Register (`DEC-M2-C2-09-A` – `DEC-M2-C2-09-H`)

| Decision ID      | Policy Dimension                          | Proposed Summary                                                                                     | Status                   |
| ---------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------ |
| `DEC-M2-C2-09-A` | Grace-period duration                     | Default `15` calendar days (or gym-configurable within `[7–30]` days)                                | `PENDING OWNER APPROVAL` |
| `DEC-M2-C2-09-B` | Duration measurement convention           | Calendar days in `Asia/Kolkata` (`IST`) with UTC storage                                             | `PENDING OWNER APPROVAL` |
| `DEC-M2-C2-09-C` | Expiry boundary                           | Exclusive `00:00:00 Asia/Kolkata` boundary after final grace day                                     | `PENDING OWNER APPROVAL` |
| `DEC-M2-C2-09-D` | Partial-day treatment                     | Exclude partial first day (full `N` calendar days) vs count Day 1                                    | `PENDING OWNER APPROVAL` |
| `DEC-M2-C2-09-E` | Early-acceptance effect at effective date | Satisfies requirement without re-prompting, gated on `08-D` legal review                             | `PENDING OWNER APPROVAL` |
| `DEC-M2-C2-09-F` | Acceptance during grace period            | Atomic immediate clearance, idempotent per document, independent per consent type                    | `PENDING OWNER APPROVAL` |
| `DEC-M2-C2-09-G` | Service access after expiry               | Gate check-in/workouts/new health data/new purchases; keep account, receipts, SOS, & consent UI open | `PENDING OWNER APPROVAL` |
| `DEC-M2-C2-09-H` | Configuration governance                  | `GYM_OWNER` per-gym prospective configuration with audit logging; no retroactive shortening          | `PENDING OWNER APPROVAL` |
