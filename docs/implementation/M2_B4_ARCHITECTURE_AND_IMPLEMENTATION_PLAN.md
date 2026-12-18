# M2-B4 — Architecture & Implementation Plan (Staff Login, Mandatory TOTP MFA & Session Security)

**Milestone:** M2-B4 — Mandatory Staff TOTP MFA, Staff Credential Auth & Immediate Authorization Invalidation  
**Status:** `PLANNING ONLY — IMPLEMENTATION NOT AUTHORIZED`  
**Baseline:** M1 (`CONDITIONALLY ACCEPTED`), M2-A (`ACCEPTED`), M2-B1 (`ACCEPTED`), M2-B2 (`ACCEPTED`), M2-B3 (`ACCEPTED`)  
**Blocking Owner Decision:** `DEC-M2-11` (`PENDING` — blocks Owner MFA recovery flow in M2-B4)  
**Non-Blocking Pending Decisions:** `DEC-M2-08` (`PENDING`), `DEC-M2-10` (`PENDING` — blocks M2-B5)

---

## 1. Scope & Strict Exclusions

### Completed in M2-B1 – M2-B3 (Reused, Not Rebuilt)

- `EdDSA` (`Ed25519`) 15-min JWTs (`JwtTokenService`), `JwtAuthGuard` (`@AllowRestrictedAuth()`, `X-Gym-Id` check, `session:revoked:{gymId}:{sid}` + `user:token_epoch:{gymId}:{userId}` + authoritative PostgreSQL fallback).
- `SessionService` & `SessionController` (`SELECT ... FOR UPDATE` single-use refresh rotation, `familyId` reuse detection, CSRF `Origin`/`Referer` + `X-Requested-With`, `logout`, `logoutAll`, `GET/DELETE /auth/sessions`).
- Member Phone + OTP login (`OtpAuthService`, `IdentityResolutionService`) with staff OTP-only denial (`403 STAFF_PASSWORD_MFA_REQUIRED`).
- Database tables with `FORCE RLS` & composite `(gym_id, id)` FKs: `users`, `user_roles`, `refresh_tokens` (`AuthLevel` enum), `user_mfa_secrets`, `audit_logs`.

### M2-B4 Scope (Planned — NOT IMPLEMENTED)

1. **Staff Password Authentication:** Argon2id password verification for staff login (`POST /api/v1/auth/login`), failed-login lockout (`failed_login_attempts`, `locked_until`), constant-time verification for unknown emails.
2. **Restricted Pre-MFA Sessions & `MfaGuard`:** Issue `MFA_ENROLLMENT_REQUIRED` or `MFA_PENDING` JWT + refresh session on primary staff login; enforce `MfaGuard` (`403 MFA_REQUIRED`) on all protected routes except MFA setup/verify/logout.
3. **TOTP Enrollment, Challenge & Recovery Codes:** RFC 6238 TOTP (20-byte CSPRNG secret, **AES-256-GCM** encrypted at rest via `MFA_ENCRYPTION_KEY` + `keyVersion`), `lastVerifiedStep` replay block, 8–10 hashed single-use recovery codes (Argon2id), MFA lockout (`failed_attempts`, `locked_until`).
4. **Authorized Staff MFA Reset & Sole `GYM_OWNER` Recovery (`DEC-M2-11`):** `GYM_OWNER` reset for `GYM_ADMIN`/`TRAINER`/`STAFF`; owner-approved `DEC-M2-11` flow for sole `GYM_OWNER`.
5. **Immediate Authorization & Account-State Invalidation:** Shared `AccountSecurityService` helper that atomically updates PostgreSQL (`users.is_active`, `suspended_at`, `deleted_at`, `token_epoch += 1`), revokes all active `refresh_tokens`, updates/deletes Redis `user:token_epoch:{gymId}:{userId}`, and writes `audit_logs` — ensuring `JwtAuthGuard` never accepts stale tokens after suspension, deactivation, or MFA reset.

### Explicitly Excluded (Later Milestones)

- **M2-B5:** Permission catalog seeding, `RolesGuard`, `PermissionsGuard`, `DEC-M2-10` role expansion.
- **M2-B6:** `TrainerScopeGuard`, WebSocket `RealtimeGateway` JWT handshake.
- **M2-B7:** Frontend login & MFA screens across Member PWA, Trainer Portal, and Admin.
- **M2-C:** Member profile editing, onboarding forms, DPDP consent UI/APIs, member directory search.

---

## 2. Proposed Request & State Flow (`NOT IMPLEMENTED`)

```text
POST /api/v1/auth/login (email/phone + password + gymSlug)
  ├─ Invalid creds / unknown user -> constant-time Argon2id dummy verify -> 401 + failed_login_attempts++
  ├─ Suspended / inactive / deleted -> 403 ACCOUNT_SUSPENDED
  ├─ Member (no MFA required) -> issue FULL session
  └─ Staff (GYM_OWNER, GYM_ADMIN, TRAINER, SUPER_ADMIN, or mfaRequired=true)
       ├─ enrolledAt IS NULL -> issue MFA_ENROLLMENT_REQUIRED session (deadline enforced)
       └─ enrolledAt IS NOT NULL -> issue MFA_PENDING session
            ├─ POST /auth/mfa/enroll -> return otpauth:// URI + secret once (never stored plaintext)
            ├─ POST /auth/mfa/confirm -> verify TOTP + issue 10 hashed recovery codes -> upgrade to FULL session
            ├─ POST /auth/mfa/verify -> verify TOTP (check step > lastVerifiedStep) -> upgrade to FULL session
            └─ POST /auth/mfa/recover -> consume single-use hashed recovery code -> upgrade to FULL session
```

- **Session Upgrade Rule:** Completing `/auth/mfa/confirm`, `/auth/mfa/verify`, or `/auth/mfa/recover` revokes the restricted `MFA_PENDING`/`MFA_ENROLLMENT_REQUIRED` `familyId` (`session:revoked:{gymId}:{sid}`) and issues a fresh `FULL` `familyId` + `EdDSA` access token + `HttpOnly` refresh cookie. `POST /auth/refresh` preserves `row.auth_level` and can **never** upgrade a restricted session to `FULL`.

---

## 3. Proposed API Contracts (`NOT IMPLEMENTED`)

| Method & Path                            | Auth Required                                        | Purpose                                                                               |
| :--------------------------------------- | :--------------------------------------------------- | :------------------------------------------------------------------------------------ |
| `POST /api/v1/auth/login`                | Public (rate-limited)                                | Staff email/phone + Argon2id password login                                           |
| `POST /api/v1/auth/mfa/enroll`           | `@AllowRestrictedAuth()` (`MFA_ENROLLMENT_REQUIRED`) | Generate encrypted TOTP secret + `otpauth://` URI                                     |
| `POST /api/v1/auth/mfa/confirm`          | `@AllowRestrictedAuth()` (`MFA_ENROLLMENT_REQUIRED`) | Confirm initial TOTP code, activate `mfaEnabled=true`, return one-time recovery codes |
| `POST /api/v1/auth/mfa/verify`           | `@AllowRestrictedAuth()` (`MFA_PENDING`)             | Verify 6-digit TOTP (`step > lastVerifiedStep`), issue `FULL` session                 |
| `POST /api/v1/auth/mfa/recover`          | `@AllowRestrictedAuth()` (`MFA_PENDING`)             | Redeem single-use recovery code, issue `FULL` session                                 |
| `POST /api/v1/auth/mfa/reset`            | `JwtAuthGuard` (`FULL` + fresh auth)                 | Authorized `GYM_OWNER` reset for `GYM_ADMIN`/`TRAINER`/`STAFF`                        |
| `POST /api/v1/auth/mfa/owner-recovery/*` | Pending `DEC-M2-11`                                  | Sole `GYM_OWNER` out-of-band MFA recovery endpoints                                   |

---

## 4. Database, Redis & Audit Design (`NOT IMPLEMENTED`)

### Database Changes

- **`users`, `user_mfa_secrets`, `refresh_tokens`, `user_roles`, `audit_logs`:** Already prepared in M2-B1 (`20261216000004_m2_b1_auth_foundation`).
- **New M2-B4 Migration (if `DEC-M2-11` Option A is approved):** Add `owner_mfa_recovery_requests` table (`id`, `gym_id`, `owner_user_id`, `initiated_by_super_admin_id`, `token_hash`, `status`, `kyc_reference`, `expires_at`, `approved_at`, `consumed_at`, `created_at`) with `ENABLE/FORCE ROW LEVEL SECURITY` and composite `(gym_id, owner_user_id)` FK to `users(gym_id, id)`.

### Redis Keys & Immediate Invalidation Strategy

- `user:token_epoch:{gymId}:{userId}` (TTL `900s`): **Must** be updated (or deleted) inside every suspension, deactivation, role-change, password-change, or MFA-reset workflow immediately after PostgreSQL commits `token_epoch = token_epoch + 1`.
- `session:revoked:{gymId}:{sid}` (TTL `960s`): Set whenever an individual session or restricted pre-MFA session is revoked.
- `auth:login:ip:{ipHash}` / `auth:login:acct:{gymId}:{acctHash}`: Sliding-window brute-force rate limits.
- **Redis Outage Behavior:** `JwtAuthGuard` already falls back to authoritative PostgreSQL (`is_active`, `suspended_at`, `deleted_at`, `token_epoch`, `refresh_tokens.revoked_at`). Login & MFA verification rate-limiting fail closed (`503`) if Redis is down.

### Audit Events (No Secrets / No Plaintext OTPs/TOTPs)

- `AUTH_STAFF_LOGIN_SUCCEEDED`, `AUTH_STAFF_LOGIN_FAILED`, `AUTH_STAFF_ACCOUNT_LOCKED`, `AUTH_MFA_ENROLLMENT_STARTED`, `AUTH_MFA_ENROLLED`, `AUTH_MFA_VERIFIED`, `AUTH_MFA_FAILED`, `AUTH_MFA_REPLAY_REJECTED`, `AUTH_MFA_RECOVERY_CODE_USED`, `AUTH_MFA_RESET`, `AUTH_OWNER_MFA_RECOVERY_REQUESTED` / `COMPLETED`, `AUTH_ACCOUNT_SUSPENDED` / `REACTIVATED`.

---

## 5. Phased Implementation Sequence, Rollback & Acceptance

1. **M2-B4a:** `Argon2id` password service, `POST /auth/login` + lockout, `MfaGuard`, restricted session issuance.
2. **M2-B4b:** AES-256-GCM `TOTP` crypto service, `/auth/mfa/enroll`, `/confirm`, `/verify`, `/recover`, `lastVerifiedStep` replay block.
3. **M2-B4c:** `AccountSecurityService` (immediate `tokenEpoch` + Redis invalidation on suspension/deactivation/reset), `/auth/mfa/reset`, and `DEC-M2-11` sole-owner recovery (gated on owner approval).
4. **M2-B4d:** Live PostgreSQL + Redis integration tests & independent security audit.

- **Rollback:** Forward-only migrations; feature flag / route guard disablement for staff login; pre-migration DB snapshot.
- **Acceptance Criteria:** Staff cannot obtain `FULL` sessions without password + TOTP; TOTP replay & recovery-code reuse blocked; suspension/reset immediately invalidates all JWTs & refresh sessions (even on Redis outage); `DEC-M2-11` verified end-to-end.
