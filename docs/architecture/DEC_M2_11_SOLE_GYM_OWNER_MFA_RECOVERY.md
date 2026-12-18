# DEC-M2-11 — Sole `GYM_OWNER` MFA Recovery (Final Security Clarification & Owner Decision Record)

**Decision ID:** `DEC-M2-11`  
**Current Status:** `RESOLVED (OWNER APPROVED — 2026-12-17; ARCHITECTURE & POLICY ONLY — M2-B4 IMPLEMENTATION NOT AUTHORIZED)`  
**Selected Option:** **Option C — `SUPER_ADMIN`-Mediated Out-of-Band Identity Verification + Time-Delayed MFA Reset**

---

## 1. Problem Statement & Architecture Validation

Under `DEC-M2-03`, TOTP MFA is mandatory for `GYM_OWNER`, `GYM_ADMIN`, and `TRAINER`. When a gym has only **one** active `GYM_OWNER` and that owner loses both their TOTP authenticator device and all backup recovery codes (`user_mfa_secrets.recovery_code_hashes`), they cannot pass `MfaGuard` and have no peer owner to reset MFA.

Validated against the implemented M2-B1 – M2-B3 codebase:

- `users`: tracks `token_epoch`, `is_active`, `suspended_at`, `deleted_at`.
- `user_mfa_secrets` (`FORCE RLS`): tracks `encrypted_secret`, `key_version`, `recovery_code_hashes`, `last_verified_step`, `reset_count`, `last_reset_at`, `last_reset_by_user_id`.
- `refresh_tokens` (`FORCE RLS`): tracks `family_id`, `auth_level` (`FULL`, `MFA_PENDING`, `MFA_ENROLLMENT_REQUIRED`), `revoked_at`, `revocation_reason`.
- `JwtAuthGuard` + `SessionService`: enforce `session:revoked:{gymId}:{sid}` and `user:token_epoch:{gymId}:{userId}` in Redis with authoritative PostgreSQL fallback inside `runWithTenantContext()` when Redis is unavailable or cache misses.

---

## 2. Recommended Option & Alternatives Comparison

**Recommended Default:** **Option C — `SUPER_ADMIN`-Mediated Out-of-Band Identity Verification + Time-Delayed MFA Reset** (`PROPOSED — NOT IMPLEMENTED`).

| Option                                                             | Mechanism                                                                                                                               | Account Takeover Risk        | Insider Abuse Risk                                                        | Operational Complexity | Auditability | Recovery Availability                     |
| :----------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------- | :------------------------------------------------------------------------ | :--------------------- | :----------- | :---------------------------------------- |
| **A. Recovery Codes**                                              | 10 single-use Argon2id-hashed codes issued at enrollment                                                                                | Low (if stored offline)      | None                                                                      | Very Low               | High         | Fails if codes are also lost              |
| **B. Offline Recovery Kit**                                        | Sealed high-entropy recovery key issued at onboarding                                                                                   | Medium (physical theft/loss) | Low                                                                       | Medium                 | Medium       | Works offline if retained                 |
| **C. `SUPER_ADMIN` Out-of-Band KYC + Delayed Reset (Recommended)** | Out-of-band KYC + `SUPER_ADMIN` approval + 24h waiting period + dual-channel alerts + full session revocation + mandatory re-enrollment | **Low**                      | **Low-Medium** (mitigated by waiting period, alerts, and immutable audit) | Medium                 | **High**     | Available even if device & codes are lost |
| **D. `GYM_ADMIN`-Assisted Reset**                                  | Local `GYM_ADMIN` resets `GYM_OWNER` MFA                                                                                                | **HIGH**                     | **HIGH**                                                                  | Low                    | Medium       | High, but unsafe                          |
| **E. Multi-Person Approval**                                       | Requires 2nd `GYM_OWNER` or dual admins                                                                                                 | Low-Medium                   | Low                                                                       | High                   | High         | Impossible for single-owner gyms          |

_(No recovery option is risk-free; Option C minimizes takeover and insider-escalation risk while remaining workable for a single-owner gym.)_

---

## 3. Complete 12-Step Recovery Lifecycle (`PROPOSED — NOT IMPLEMENTED`)

| Step | Action                                                  | Auth Level                          | Authorization                           | Tenant Context                       | Required Evidence                                                         | Failure Behavior                                                    | Audit Event                         |
| :--- | :------------------------------------------------------ | :---------------------------------- | :-------------------------------------- | :----------------------------------- | :------------------------------------------------------------------------ | :------------------------------------------------------------------ | :---------------------------------- |
| 1    | Owner loses TOTP & codes                                | Unauthenticated / `MFA_PENDING`     | Self (`GYM_OWNER`)                      | Resolved `gymSlug` -> `gymId`        | N/A                                                                       | Normal login remains blocked (`MFA_PENDING`)                        | `AUTH_MFA_FAILED`                   |
| 2    | Owner initiates recovery                                | Public (rate-limited)               | `GYM_OWNER` only                        | `runWithTenantContext(gymId)`        | Valid email/phone + password (`Argon2id`)                                 | Uniform error; max 1 active; 3/30d limit                            | `AUTH_OWNER_MFA_RECOVERY_REQUESTED` |
| 3    | Request created (no privileged session)                 | None (`NO_SESSION`)                 | Server-side only                        | `gym_id` (`FORCE RLS`)               | Request ID                                                                | Concurrent/duplicate request -> `409`                               | `AUTH_OWNER_MFA_RECOVERY_PENDING`   |
| 4    | Out-of-band KYC & ownership proof                       | Offline / Out-of-band               | Independent verifier                    | Matched `gym_id` legal record        | Govt ID + live video/phone + gym registration proof                       | Reject request; notify owner                                        | `AUTH_OWNER_MFA_KYC_RECORDED`       |
| 5    | `SUPER_ADMIN` reviews & approves                        | `FULL` (`SUPER_ADMIN` + fresh MFA)  | `SUPER_ADMIN` only (`!= requester`)     | Cross-gym support w/ `gym_id` target | `kyc_reference` + notes                                                   | Reject & close request                                              | `AUTH_OWNER_MFA_RECOVERY_APPROVED`  |
| 6    | Mandatory waiting period begins                         | N/A (Timer)                         | System-enforced                         | `gym_id`                             | `eligible_at = approved_at + 24h` (or `72h`)                              | Cannot redeem before `eligible_at`                                  | `AUTH_OWNER_MFA_RECOVERY_TIMELOCK`  |
| 7    | Notifications sent to registered channels               | System                              | System                                  | `gym_id`                             | Previously verified SMS + email                                           | Bounce/unreachable -> extend to `72h`                               | `AUTH_OWNER_MFA_RECOVERY_NOTIFIED`  |
| 8    | Owner challenge / cancellation window                   | `FULL` or signed cancel link        | Verified `GYM_OWNER`                    | `gym_id`                             | Cancel action or dispute                                                  | Immediately cancels request + locks recovery + alerts `SUPER_ADMIN` | `AUTH_OWNER_MFA_RECOVERY_CANCELLED` |
| 9    | Approved recovery redeemed                              | None -> `MFA_ENROLLMENT_REQUIRED`   | `GYM_OWNER` + single-use approval token | `runWithTenantContext(gymId)`        | Raw 256-bit token (`SHA-256` match), `now >= eligible_at && < expires_at` | Expired (`48h`) / replayed -> `401`                                 | `AUTH_OWNER_MFA_RECOVERY_REDEEMED`  |
| 10   | Atomic PostgreSQL invalidation & post-commit Redis sync | System atomic TX                    | System                                  | `runWithTenantContext(gymId)`        | `user_id`, `family_id`s                                                   | DB rollback on error; post-commit Redis retry/reconcile             | `AUTH_OWNER_SESSIONS_REVOKED`       |
| 11   | Owner completes fresh TOTP enrollment                   | `MFA_ENROLLMENT_REQUIRED` -> `FULL` | `GYM_OWNER`                             | `gym_id`                             | Valid TOTP from new secret; 10 new recovery codes issued                  | Blocked (`403`) on normal routes until confirmed                    | `AUTH_MFA_ENROLLED`                 |
| 12   | Immutable audit trail finalized                         | Immutable                           | `gym_app` `INSERT`-only                 | `gym_id`                             | Actor IDs, `kyc_reference`, `token_epoch`                                 | `audit_logs` `UPDATE`/`DELETE` denied (`42501`)                     | `AUTH_OWNER_MFA_RECOVERY_COMPLETED` |

---

## 4. Four Security Clarifications (`PROPOSED — NOT IMPLEMENTED`)

### Clarification A — Atomic Session Invalidation & Post-Commit Redis Synchronization

PostgreSQL and Redis do **not** share a single distributed ACID transaction. Correctness is achieved by strict separation:

1. **Authoritative PostgreSQL Transaction (`runWithTenantContext()`):**
   Inside a single `SERIALIZABLE` / `SELECT ... FOR UPDATE` PostgreSQL transaction:
   - Lock the `owner_mfa_recovery_requests` row (`FOR UPDATE`), verify `status = 'APPROVED'`, `consumed_at IS NULL`, `NOW() >= eligible_at`, and `NOW() < expires_at`, and set `consumed_at = NOW()`, `status = 'COMPLETED'`.
   - Revoke **all** active `refresh_tokens` families for the owner (`revoked_at = NOW()`, `revocation_reason = 'OWNER_MFA_RECOVERY'`).
   - Increment `users.token_epoch = token_epoch + 1` and set `mfa_enabled = false`, `mfa_required = true`.
   - Clear `user_mfa_secrets.recovery_code_hashes = '{}'`, clear `last_verified_step = NULL`, increment `reset_count`, and set `last_reset_at = NOW()`, `last_reset_by_user_id = superAdminId`.
   - Insert `AUTH_OWNER_MFA_RECOVERY_COMPLETED` and `AUTH_OWNER_SESSIONS_REVOKED` into `audit_logs`.
   - Issue the restricted `MFA_ENROLLMENT_REQUIRED` `RefreshToken` row (`auth_level = 'MFA_ENROLLMENT_REQUIRED'`).
2. **Transaction Rollback & Concurrency:** If any step fails or two concurrent redemption requests race on `FOR UPDATE`, PostgreSQL rolls back cleanly; the second request sees `consumed_at IS NOT NULL` and fails closed (`401`).
3. **Post-Commit Redis Synchronization & Gap 1 Closure (`SET` + `DEL` Failure):**
   - Immediately after PostgreSQL commits, the service attempts `SET user:token_epoch:{gymId}:{userId} <newEpoch> EX 900` and `SET session:revoked:{gymId}:{oldFamilyId} 1 EX 960`.
   - **If Redis `SET` fails:** Attempt `DEL user:token_epoch:{gymId}:{userId}` (forcing `JwtAuthGuard` to fall back to PostgreSQL) and enqueue a BullMQ reconciliation job.
   - **If BOTH Redis `SET` AND `DEL` fail (stale `<oldEpoch>` remains in Redis) or BullMQ is delayed/unavailable:** BullMQ is eventual consistency only and **must not** be treated as an immediate authorization control. To guarantee a stale Redis `user:token_epoch` value can **never** authorize an old JWT:
     - **Authoritative PG Verification (`PROPOSED — NOT IMPLEMENTED`):** For `GYM_OWNER` and `SUPER_ADMIN` (high-privilege roles) and on all MFA/recovery endpoints, `JwtAuthGuard` **always** verifies `users.token_epoch`, `is_active`, `suspended_at`, and `deleted_at` directly against PostgreSQL inside `runWithTenantContext()`, bypassing the Redis `user:token_epoch` shortcut. Additionally, if both `SET` and `DEL` fail during recovery completion, the endpoint emits `AUTH_REDIS_EPOCH_SYNC_FAILED` and returns `503 SERVICE_UNAVAILABLE` rather than falsely claiming immediate Redis cache synchronization succeeded.

| Infrastructure State                  | Exact Authorization & Recovery Behavior (`PROPOSED — NOT IMPLEMENTED`)                                                                                                                                                            |
| :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Redis available (`SET` succeeds)**  | `user:token_epoch` updated to `<newEpoch>` and `session:revoked` markers set; immediate rejection across all API instances.                                                                                                       |
| **Redis unavailable (down)**          | `JwtAuthGuard` catches Redis error and falls back to PostgreSQL `users.token_epoch` + `refresh_tokens.revoked_at` (fail-closed). Recovery initiation/redemption rate-limiting fails closed (`503`).                               |
| **Redis `SET` fails, `DEL` succeeds** | Stale key removed; `JwtAuthGuard` misses cache and falls back to authoritative PostgreSQL `token_epoch`. BullMQ reconciles cache asynchronously.                                                                                  |
| **Redis `SET` fails AND `DEL` fails** | Recovery completion logs `AUTH_REDIS_EPOCH_SYNC_FAILED` and fails closed (`503`); `JwtAuthGuard` authoritative PostgreSQL check for `GYM_OWNER`/`SUPER_ADMIN` still rejects old JWTs immediately regardless of stale Redis cache. |
| **BullMQ unavailable**                | Eventual-consistency background sync is delayed, but immediate JWT invalidation remains enforced by authoritative PostgreSQL verification.                                                                                        |
| **PostgreSQL unavailable**            | Fails closed (`503 SERVICE_UNAVAILABLE`); neither recovery completion nor `JwtAuthGuard` PostgreSQL fallback can authorize access.                                                                                                |

### Clarification B — Recovery Approval Token Security

- **Generation & Entropy:** 32 bytes from Node.js CSPRNG (`crypto.randomBytes(32).toString('base64url')`, **256 bits** of entropy).
- **Storage:** Store **only** `SHA-256(rawToken)` in `owner_mfa_recovery_requests.approval_token_hash`; never persist the raw token.
- **Binding & Scope:** Bound to one `gym_id`, one `owner_user_id`, one `request_id`, and one operation (`OWNER_MFA_RECOVERY_REDEEM`).
- **Delivery & Privacy:** Delivered strictly out-of-band / over TLS directly to the verified owner channel; **never** logged, **never** placed in URL query strings, **never** included in `audit_logs`, error messages, or third-party analytics.
- **Consumption & Replay:** Validated and consumed atomically via `SELECT ... FOR UPDATE` inside `runWithTenantContext()` with strict `eligible_at <= NOW() < expires_at` (`48h` expiry). Replay returns `401` and logs `AUTH_OWNER_MFA_RECOVERY_REPLAY`. Rate-limited at 5 failed redemption attempts -> request locked.

### Clarification C — Fully Compromised `SUPER_ADMIN` & Emergency Authority (`PROPOSED — NOT IMPLEMENTED`)

- **Threat Scope:** Assumes an attacker has compromised a `SUPER_ADMIN`'s password, active session, **and** live TOTP authenticator.
- **Separation of Duties & Self-Approval Prevention:** Initiation (`GYM_OWNER` / unauthenticated) and approval (`SUPER_ADMIN`) **must** be distinct `user_id`s (`approved_by_user_id <> owner_user_id`), and `SUPER_ADMIN` cannot self-approve their own recovery or suspension lift.
- **Second-Person Approval (High-Risk / Anomalous Recovery):** When `>= 2` active `SUPER_ADMIN`s exist, anomalous or channel-unavailable (`72h`) owner recoveries **must** require two distinct `SUPER_ADMIN` approvers (`approver_1 != approver_2 != requester`). For a small platform with only 1 `SUPER_ADMIN`, anomalous recovery enforces the mandatory **`72h` hold + out-of-band alerts to all registered owner channels + high-severity security audit**.
- **Independent Platform-Level Emergency Authority (No `GYM_ADMIN` Bypass):**
  - If a `SUPER_ADMIN` account is compromised (password + session + TOTP), an offline **Platform Security Break-Glass** procedure (hardware-backed root/DBA operational runbook, outside gym-scoped `GYM_ADMIN` roles) immediately suspends the compromised `SUPER_ADMIN` (`is_active = false`, `suspended_at = NOW()`, `token_epoch++`, revokes all `refresh_tokens` + `session:revoked` markers) and provisions a clean replacement `SUPER_ADMIN`.
  - If the sole `SUPER_ADMIN` is unavailable, recovery escalates to this same offline Platform Security Break-Glass procedure — **never** creating a `GYM_ADMIN` MFA bypass.
- **Verification, Audit & Notifications:** Every `SUPER_ADMIN` approval requires a `FULL` session + fresh TOTP (`<= 5 min`), independent `kyc_reference` evidence, immediate SMS + Email alerts to the gym's registered owner contacts, and immutable `audit_logs` records.
- **Residual Risk:** On a single-`SUPER_ADMIN` platform, if the sole `SUPER_ADMIN` (including TOTP) **and** all registered owner notification channels are simultaneously compromised and remain undetected for `24h–72h`, fraudulent recovery cannot be prevented solely in software.

### Clarification D — Recovery Code Lifecycle

1. **Generation:** On successful TOTP enrollment/confirmation (`POST /auth/mfa/confirm`), generate **exactly 10** recovery codes using Node.js `crypto.randomBytes` CSPRNG (e.g., 10-character alphanumeric/hex blocks).
2. **One-Time Display & Hashing:** Display plaintext codes **once** in the TLS response to `/auth/mfa/confirm`; store **only** `Argon2id` hashes in `user_mfa_secrets.recovery_code_hashes`. Never log or retain plaintext codes server-side.
3. **If Owner Closes Screen Before Saving:** Plaintext codes **cannot** be retrieved again; the owner must either use their active TOTP authenticator to regenerate a fresh set of 10 codes (which invalidates the previous 10) or contact an authorized reset path if both TOTP and codes are lost.
4. **Atomic Single-Use & Concurrency:** Redemption (`POST /auth/mfa/recover`) locks the `user_mfa_secrets` row via `SELECT ... FOR UPDATE`, verifies the submitted code against `recovery_code_hashes`, and atomically removes the matched hash from the array before committing — preventing concurrent replay.
5. **Invalidation & Regeneration:** Upon approved MFA recovery/reset, **all** old `recovery_code_hashes` are wiped (`'{}'`). Owner-initiated regeneration requires a `FULL` session **and** fresh TOTP verification, and writes `AUTH_MFA_RECOVERY_CODES_REGENERATED` (no plaintext codes) to `audit_logs`.

---

## 5. Recovery Threat Model & Failure/Emergency Summary (`PROPOSED — NOT IMPLEMENTED`)

- **Fraudulent Recovery Attempt:** Blocked by password check + out-of-band KYC + `24h` waiting period + owner SMS/email alerts + owner cancel link.
- **Recovery Token Replay / Brute Force:** Blocked by 256-bit CSPRNG, `SHA-256` storage, `SELECT ... FOR UPDATE` single-use consumption, and 5-attempt lockout.
- **All Notification Channels Inaccessible:** Contact changes are frozen during active recovery; fallback requires notarized/in-person KYC + `72h` waiting period.

---

## 6. Approved Mandatory Security Safeguards & Residual Risk Acceptance

### Approved Mandatory Safeguards (`POLICY APPROVED — IMPLEMENTATION NOT YET AUTHORIZED`)

- **A. Session Invalidation:** PostgreSQL transaction atomically revokes all owner refresh-token families, increments `users.tokenEpoch`, invalidates previous MFA recovery codes, records recovery completion in `audit_logs`, and sets `MFA_ENROLLMENT_REQUIRED`. Redis synchronization occurs post-commit; if Redis `SET` and `DEL` both fail, privileged JWT authorization uses authoritative PostgreSQL verification; BullMQ reconciliation is eventual consistency only and never substitutes for immediate authorization enforcement; PostgreSQL unavailability fails closed.
- **B. Approval Token:** Minimum 256-bit CSPRNG entropy, `SHA-256` hash at rest, atomic single-use consumption (`SELECT ... FOR UPDATE`), `48h` expiry, strict purpose & tenant binding, no plaintext token in logs, analytics, audit records, or URLs.
- **C. Approval Authority:** No `GYM_ADMIN`, `TRAINER`, or `STAFF` unilateral owner MFA reset; requester cannot approve their own recovery; fresh TOTP required for normal `SUPER_ADMIN` approval; independent offline Platform Security Break-Glass procedure for `SUPER_ADMIN` compromise; two-person approval for anomalous recovery when `>= 2` `SUPER_ADMIN`s are available; single-`SUPER_ADMIN` contingency requires `72h` waiting period, out-of-band alerts, and immutable audit evidence.
- **D. MFA Re-Enrollment:** Existing owner sessions and refresh-token families revoked; mandatory new TOTP enrollment (`MFA_ENROLLMENT_REQUIRED` restricted session only); old recovery codes invalidated; exactly `10` new CSPRNG recovery codes generated and displayed once; only `Argon2id` hashes persisted.

### Owner Residual Risk Acceptance

The owner acknowledges the documented residual risk: a platform with only one available `SUPER_ADMIN` cannot provide true two-person approval. The `72-hour` hold, independent offline break-glass governance, notifications, and audit trail reduce — but do not eliminate — this risk. The recovery process is not risk-free.

---

## 7. Owner Approval Fields (`APPROVED — 2026-12-17`)

| #   | Approval Field                        | Approved Value                                                                                                                                    |
| :-- | :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Selected recovery option**          | **Option C** (`SUPER_ADMIN`-Mediated Out-of-Band Identity Verification + Time-Delayed MFA Reset)                                                  |
| 2   | **Identity verification authority**   | **Platform `SUPER_ADMIN`**                                                                                                                        |
| 3   | **Normal waiting period**             | **`24 hours`**                                                                                                                                    |
| 4   | **Anomalous recovery waiting period** | **`72 hours`**                                                                                                                                    |
| 5   | **Notification channels**             | **Previously verified SMS + Email**                                                                                                               |
| 6   | **Emergency fallback authority**      | **Offline Platform Security Break-Glass authority**                                                                                               |
| 7   | **Approval separation of duties**     | **Requester and approver must differ; two distinct `SUPER_ADMIN` approvers for anomalous/channel-unavailable recovery when `>= 2` are available** |
| 8   | **Maximum active recovery requests**  | **`1` per owner**                                                                                                                                 |
| 9   | **Request frequency limit**           | **`3` requests per `30 days`**                                                                                                                    |
| 10  | **Recovery request expiry**           | **`48 hours`**                                                                                                                                    |
| 11  | **Approval token security**           | **CSPRNG-generated >= 256-bit token, `SHA-256` hash at rest, single-use, purpose-bound**                                                          |
| 12  | **MFA re-enrollment deadline**        | **`24 hours`**                                                                                                                                    |
| 13  | **Recovery-code policy**              | **Exactly `10` CSPRNG codes, shown once, `Argon2id` hashes only, single-use**                                                                     |
| 14  | **Final approval status**             | **`APPROVED` (`2026-12-17` — Architecture & Policy Only; M2-B4 Implementation Awaiting Separate Authorization)**                                  |
