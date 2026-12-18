# M2-B — Phased Implementation Plan

**Milestone:** M2-B — Identity and Authentication  
**Status:** `PLANNING ONLY — IMPLEMENTATION NOT AUTHORIZED`  
**Prerequisite:** M2-A (`ACCEPTED`)

> **Strict Gate Rule:** Approval of M2-B planning does **not** authorize implementation of any sub-phase. Each sub-phase (`M2-B1` through `M2-B8`) requires its own explicit owner authorization and verified stop gate.

## Decision Dependency Matrix

| Pending Decision | Topic                                                        | Blocks Sub-Phases                                  | Unblocked Sub-Phases                                   |
| :--------------- | :----------------------------------------------------------- | :------------------------------------------------- | :----------------------------------------------------- |
| **DEC-M2-08**    | SMS / DLT `OtpProvider` vendor                               | Live SMS adapter in `M2-B2` / `M2-B7` / production | `M2-B1`, `M2-B2` (`MockOtpProvider` dev/test), `M2-B3` |
| **DEC-M2-10**    | Role enum alignment (`STAFF` vs `RECEPTIONIST`/`ACCOUNTANT`) | `M2-B5` (RBAC seed & guards)                       | `M2-B1`–`M2-B4`                                        |
| **DEC-M2-11**    | Sole `GYM_OWNER` out-of-band MFA recovery                    | `M2-B4` (Owner MFA recovery flow)                  | `M2-B1`–`M2-B3`                                        |

---

## Sub-Phase Breakdown

### M2-B1: Schema Deltas, Contracts & `OtpProvider` Abstraction

- **Status:** `ACCEPTED` (`20261216000004_m2_b1_auth_foundation`; Redis is the authoritative OTP challenge store; `DEC-M2-08`, `DEC-M2-10`, `DEC-M2-11` remain `PENDING`).
- **Scope:** Forward-only M2-B schema additions (`users` lockout/suspension columns, `refresh_tokens` `auth_level`/`used_at`/`replaced_by_token_id`/`revocation_reason` + `DELETE` revocation from `gym_app`, `user_mfa_secrets` `key_version`/`failed_attempts`/`locked_until`/`last_reset_by_user_id`, `user_roles` `assigned_by_user_id`/`revoked_at`/`revoked_by_user_id`), `@gym/types` & `@gym/validation` auth DTOs, `OtpProvider` interface + `MockOtpProvider` (disabled in `production`), `RedisOtpChallengeStore`.
- **Expected Files:** `packages/database/prisma/schema.prisma`, new forward-only migration, `packages/types/src/*`, `packages/validation/src/*`, `apps/api/src/modules/identity/otp/*`.
- **Tests & Gate:** `prisma validate`, migration deploy, M1/M2-A RLS regression, `MockOtpProvider` unit tests. **Stop Gate:** Schema & contracts verified.

### M2-B2: OTP Issuance, Verification & Member Phone+OTP Login

- **Status:** `ACCEPTED` (`MockOtpProvider` in non-prod; `DEC-M2-08` remains `PENDING`).
- **Scope:** Redis Lua atomic OTP rate limiter (`60s` cooldown, `3/10m`, `10/24h` phone, `10/10m` IP), CSPRNG 6-digit OTP, anti-enumeration `202` `POST /api/v1/auth/otp/request`, atomic `POST /api/v1/auth/otp/verify` + tenant-scoped `IdentityResolutionService`.
- **Expected Files:** `apps/api/src/modules/identity/otp/*`, `apps/api/src/modules/identity/identity-resolution.service.ts`, `apps/api/src/infra/prisma.service.ts`, `apps/api/src/common/pipes/zod-validation.pipe.ts`.
- **Tests & Gate:** T01–T07 (expiry, replay, attempt exhaustion, rate limiting, enumeration, outage, concurrency) against live Redis + PG. **Stop Gate:** OTP security checks pass.

### M2-B3: JWT Access Tokens, Rotating Refresh Sessions & Device Management

- **Status:** `IMPLEMENTED — AWAITING INDEPENDENT SECURITY AUDIT` (`EdDSA` / `Ed25519` 15-min JWTs, rotating `HttpOnly` refresh cookies, `JwtAuthGuard` with Redis + PG fallback, staff OTP-only denial, authenticated `PHONE_CHANGE`).
- **Scope:** `EdDSA` JWT signing (`kid` rotation), `HttpOnly; Secure; SameSite=Lax` refresh cookies, `SELECT ... FOR UPDATE` atomic rotation + `familyId` reuse detection + 5s same-device grace, CSRF header check, `GET/DELETE /auth/sessions`, `POST /auth/logout`, `POST /auth/logout-all`, `POST /auth/phone-change/*`, Redis `token_epoch` + PG fallback, `JwtAuthGuard`.
- **Expected Files:** `apps/api/src/modules/identity/tokens/*`, `apps/api/src/modules/identity/sessions/*`, `apps/api/src/modules/identity/guards/jwt-auth.guard.ts`.
- **Tests & Gate:** T08–T15, T23 against live PG + Redis. **Stop Gate:** Token rotation & replay revocation verified.

### M2-B4: Mandatory Staff TOTP MFA & Recovery

- **Scope:** Argon2id password verification for staff login, restricted `MFA_ENROLLMENT_REQUIRED` / `MFA_PENDING` sessions, `MfaGuard`, AES-256-GCM encrypted TOTP secrets (`keyVersion`), RFC 6238 verification + `lastVerifiedStep` replay block, hashed single-use recovery codes, authorized MFA reset (`GYM_OWNER`/`SUPER_ADMIN`).
- **Expected Files:** `apps/api/src/modules/identity/mfa/*`, `apps/api/src/modules/identity/guards/mfa.guard.ts`.
- **Tests & Gate:** T16–T20 against live PG. **Stop Gate:** Staff blocked (`403`) before MFA completion.

### M2-B5: RBAC, Tenant Context & Permission Enforcement

- **Scope:** `TenantContextGuard`, `RolesGuard`, `PermissionsGuard` (deny-by-default), Redis permission-cache invalidation on role change, `audit_logs` emission for all auth/RBAC events.
- **Expected Files:** `apps/api/src/modules/identity/rbac/*`, `apps/api/src/modules/identity/guards/*`.
- **Tests & Gate:** T21–T23, T25 against live PG. **Stop Gate:** Cross-tenant & privilege escalation denied.

### M2-B6: Trainer-to-Member Access Isolation & WebSocket Auth

- **Scope:** `TrainerScopeGuard` querying active `trainer_assignments` inside `runWithTenantContext()`, `RealtimeGateway` JWT handshake verification (`authLevel === 'FULL'`), room-join authorization, and socket disconnect on session revocation.
- **Expected Files:** `apps/api/src/modules/identity/guards/trainer-scope.guard.ts`, `apps/api/src/infra/realtime.gateway.ts`.
- **Tests & Gate:** T24, T26 (unassigned, revoked, cross-gym UUIDs, WS handshake & revocation). **Stop Gate:** Zero IDOR or trainer scope bypass.

### M2-B7: Frontend Auth Integration (Member PWA, Trainer Portal, Admin)

- **Scope:** `GymApiClient` single-flight refresh + `X-Requested-With` CSRF header, in-memory token store (zero `localStorage` tokens), Member OTP login UI, Staff login + TOTP enrollment/challenge UIs, active sessions drawer, logout + `clearPwaCachesOnLogout()` (`en`/`te`, Light/Dark).
- **Expected Files:** `packages/api-client/src/*`, `apps/member-pwa/src/*`, `apps/trainer-portal/src/*`, `apps/admin/src/*`.
- **Tests & Gate:** T27 + Playwright Mobile (`390x844`) & Desktop (`1280x800`) auth E2E. **Stop Gate:** UI flows & SW cache isolation verified.

### M2-B8: Security Hardening, Full Regression & Independent Audit

- **Scope:** Full `format:check`, `build`, `lint`, `typecheck`, unit tests, live PG integration suite, Playwright E2E, and independent security audit before M2-C.
- **Authorization Gate:** Requires explicit owner sign-off on M2-B independent audit before starting `M2-C`.
