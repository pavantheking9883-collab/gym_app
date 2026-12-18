# M2-B — Identity & Authentication Architecture

**Milestone:** M2-B — Identity and Authentication  
**Status:** `PLANNING ONLY — IMPLEMENTATION NOT AUTHORIZED`  
**Baseline:** M1 (`CONDITIONALLY ACCEPTED`) & M2-A (`ACCEPTED`)  
**Preserved Owner Decisions:** `DEC-M2-02` (Phone + OTP Member Auth), `DEC-M2-03` (Mandatory Staff TOTP MFA), `DEC-M2-04` (Unregistered GST), `DEC-M2-01` (Pending), `DEC-M2-08` (Pending SMS/DLT Vendor)

---

## 1. Repository Baseline & Gap Summary

| Component                                              | Current State in Repo                                                                                                                                                                                                                                | M2-B Requirement                                                                                                                                                                                                                                                                                                                        |
| :----------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/database/prisma/schema.prisma`               | M2-A models exist (`User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `RefreshToken`, `UserMfaSecret`, `MemberProfile`, `TrainerProfile`, `TrainerAssignment`, `MemberConsent`, `AuditLog`) with `FORCE RLS` & composite `(gym_id, id)` FKs | Minor M2-B forward-only migration for `RefreshToken` (`auth_level`, `replaced_by_token_id`, `used_at`, `revocation_reason`), `User` (`failed_login_attempts`, `locked_until`, `phone_verified_at`), `UserMfaSecret` (`key_version`, `failed_attempts`, `locked_until`, `last_reset_by_user_id`), and `UserRole` (`assigned_by_user_id`) |
| `apps/api/src/modules/domain-boundaries.module.ts`     | Empty `IdentityModule` placeholder                                                                                                                                                                                                                   | Implement `IdentityModule` (`AuthModule`, `OtpModule`, `MfaModule`, `RbacModule`, `SessionsModule`)                                                                                                                                                                                                                                     |
| `apps/api/src/infra/realtime.gateway.ts`               | Origin allowlist check only; comment marks M2 JWT handshake integration                                                                                                                                                                              | Add JWT verification on WS handshake, bind `gym:{gymId}:user:{userId}` room, enforce `TrainerScopeGuard` on subscriptions, revoke sockets on logout                                                                                                                                                                                     |
| `packages/types/src/index.ts`                          | Defines `RoleCode` (`SUPER_ADMIN`, `GYM_OWNER`, `GYM_ADMIN`, `TRAINER`, `STAFF`, `MEMBER`) and `AuthenticatedPrincipal`                                                                                                                              | Add `AuthLevel` (`FULL`, `MFA_PENDING`, `MFA_ENROLLMENT_REQUIRED`), permission keys, session DTOs                                                                                                                                                                                                                                       |
| `apps/member-pwa/public/sw.js`                         | Static-only cache (`/_next/static/`, `/offline.html`), skips `/api/`, clears caches on `LOGOUT_CLEAR_CACHES`                                                                                                                                         | Preserve static-only caching; wire `clearPwaCachesOnLogout()` + in-memory token clear on logout                                                                                                                                                                                                                                         |
| `apps/member-pwa`, `apps/trainer-portal`, `apps/admin` | Shell pages only; `GymApiClient` supports `getAccessToken` and `credentials: 'include'`                                                                                                                                                              | Add login, OTP, MFA enrollment/challenge, session management, and route guards                                                                                                                                                                                                                                                          |

---

## 2. OTP Authentication & `OtpProvider` Abstraction (`DEC-M2-02`, `DEC-M2-08`)

### 2.1 Phone Normalization & OTP Lifecycle

1. **Normalization:** Normalize all phone inputs to strict **E.164** (`+91XXXXXXXXXX` for Indian mobile numbers) via `@gym/validation` before lookup, rate-limiting, or hashing. Uniqueness is tenant-scoped: `UNIQUE(gym_id, phone)` on `users`.
2. **CSPRNG Generation:** Generate a 6-digit numeric OTP using `crypto.randomInt(100000, 1000000)`. Never use `Math.random()`.
3. **Keyed Hash Storage (No Plaintext):** Store `HMAC-SHA256(OTP_PEPPER, "${gymId}:${phone}:${otp}")` in Redis under `otp:challenge:{gymId}:{phoneHash}` with **5-minute (300s) TTL**, `attemptsRemaining: 3`, `issuedAt`, and `resendCount`. Never store or log raw OTP values.
4. **Rate Limits & Anti-Bombing (Redis Sliding Window):**
   - Resend cooldown: **60 seconds** per `(gymId, phone)`.
   - Per-phone cap: **max 3 OTPs / 10 minutes**; **max 10 OTPs / 24 hours**.
   - Per-IP cap: **max 10 OTP requests / 10 minutes**.
   - Device/User-Agent anomaly tracking via fingerprint hash.
   - Repeated verification failures (`> 3` attempts) invalidate the active challenge immediately and trigger a **15-minute** verification cooldown.
5. **Anti-Enumeration:** `POST /api/v1/auth/otp/request` returns a **uniform `202 Accepted` response** (`{ accepted: true, cooldownSeconds: 60 }`) with constant-time execution padding regardless of whether the phone belongs to an existing member, an inactive account, or an unregistered number (subject to gym onboarding policy).
6. **Atomic Consumption & Replay Prevention:** Verification executes an atomic Redis Lua script (`GET` + constant-time `timingSafeEqual` hash compare + `DEL` on success, or `DECR` attempts on failure). A verified OTP is deleted immediately and cannot be replayed.
7. **Provider Outage Behavior:** If `OtpProvider.sendOtp()` fails transiently, retry at most once within timeout (`3s`), do **not** create a valid challenge if delivery fails, return a safe `503 SERVICE_UNAVAILABLE` (`OTP_DELIVERY_UNAVAILABLE`) without leaking vendor credentials, and log a sanitized `AUTH_OTP_DELIVERY_FAILED` audit event.

### 2.2 Provider-Independent `OtpProvider` Contract (`DEC-M2-08` Pending)

```ts
export interface OtpSendRequest {
  requestId: string; // Idempotency / correlation ID
  gymId: string;
  phoneE164: string;
  templatePurpose: 'MEMBER_LOGIN' | 'PHONE_CHANGE' | 'ACCOUNT_RECOVERY';
  code: string; // Passed in-memory to adapter only; never logged
  ttlSeconds: number;
  locale: 'en' | 'te';
}

export interface OtpSendResult {
  accepted: boolean;
  providerName: string;
  providerMessageId?: string;
  acceptedAt: Date;
}
```

- **Error Categories:** `PROVIDER_TIMEOUT`, `PROVIDER_UNAVAILABLE`, `INVALID_RECIPIENT`, `RATE_LIMITED_BY_VENDOR`, `CONFIGURATION_ERROR`.
- **Adapters:** `MockOtpProvider` (development/test only; **startup-blocked when `NODE_ENV === 'production'`**) and future production SMS/DLT adapter (`Msg91OtpProvider` or approved vendor) once `DEC-M2-08` is resolved.
- **Strict Vendor Boundary:**
  - `MockOtpProvider` only emits sanitized in-memory/test-hook events and **never** calls external networks.
  - Core OTP business logic (E.164 normalization, CSPRNG generation, `HMAC-SHA256` hashing, Redis Lua atomic consumption, sliding-window rate limits, anti-enumeration `202` response, and `audit_logs` emission) is 100% provider-independent and depends solely on the `OtpProvider` interface.
  - **Hard Production Guard:** No live SMS delivery can occur without (a) explicit owner approval of `DEC-M2-08`, (b) valid DLT Entity/Template IDs and vendor credentials in environment secrets, and (c) explicit wiring of the approved adapter. No vendor SDKs are installed in M2-B planning.

---

## 3. JWT Access Tokens & Rotating Refresh-Token Sessions

### 3.1 JWT Access Token Design (Finalized: `EdDSA` / `Ed25519`)

- **Signing Algorithm (Final Recommendation):** **`EdDSA` (`Ed25519`)** is selected as the sole access-token signing algorithm (superseding the earlier `EdDSA / RS256` ambiguity).
  - _Rationale:_ 64-byte compact signatures, faster verification than 2048/4096-bit RSA, deterministic signing (no RNG bias), and immunity to RSA padding-oracle/Bleichenbacher vulnerabilities. `RS256` is **not** used unless future enterprise IdP federation explicitly requires it.
- **Algorithm-Confusion Prevention:** Token verification **must** enforce a strict single-algorithm allowlist (`algorithms: ['EdDSA']`) and explicitly reject `alg: 'none'`, `HS256`, or any `RS*` header.
- **Key Management & Rotation (`kid`):** Asymmetric `Ed25519` keypairs injected via secrets manager / `JWT_PRIVATE_KEY` + `JWT_PUBLIC_KEYS_JSON` (never committed to Git or stored in DB). Every JWT header carries `kid`; verification resolves the public key by `kid`, enabling zero-downtime key rotation (new tokens signed with new `kid`; old public key retained for 15-min overlap).
- **Lifetime & Validation:** **15 minutes (`900s`)**, strict `iss: "gym-platform-api"` and `aud: "gym-platform-clients"` validation, clock skew tolerance `<= 30s`.
- **Minimal Claims (No PII):**
  - `sub` (User UUIDv7), `gymId` (Gym UUIDv7), `sid` (Refresh-token family/session ID), `jti` (Unique token ID), `roles` (`RoleCode[]`), `authLevel` (`FULL` | `MFA_PENDING` | `MFA_ENROLLMENT_REQUIRED`), `ver` (per-user `tokenEpoch` integer).
- **Emergency Signing-Key Compromise Response:**
  1. Immediately remove the compromised `kid` public key from `JWT_PUBLIC_KEYS_JSON` and deploy a new `Ed25519` keypair (`kid`).
  2. Increment global/per-gym `minValidEpoch` in Redis + PostgreSQL and revoke all active `refresh_tokens` (`revocationReason = 'KEY_COMPROMISE'`).
  3. Disconnect all active `/realtime` WebSocket clients and write `AUTH_SIGNING_KEY_ROTATED_EMERGENCY` to `audit_logs`.

### 3.2 Rotating Refresh-Token Sessions (`refresh_tokens`), Concurrency & Replay

- **Cookie Security:** `HttpOnly`, `Secure` (in non-local HTTPS environments), `SameSite=Lax`, `Path=/api/v1/auth`, lifetime **7 days** (staff) / **30 days** (members).
- **Storage:** 32-byte CSPRNG opaque token (`crypto.randomBytes(32).toString('base64url')`), stored exclusively as `SHA-256` hash (`tokenHash`) with `familyId`, `usedAt`, `replacedByTokenId`, `deviceInfo`, and `ipHash` (HMAC-SHA256 of client IP).
- **Atomic Rotation & Concurrency Matrix:**
  1. **Single-Flight Client Lock:** `GymApiClient` serializes concurrent `401` refresh calls per tab via an in-memory promise mutex (and optional `BroadcastChannel` coordination across tabs) so legitimate multi-tab apps issue at most one `/auth/refresh` request.
  2. **DB Transaction Lock:** `POST /api/v1/auth/refresh` acquires `SELECT ... FOR UPDATE` on the `refresh_tokens` row inside `runWithTenantContext()`.
  3. **Two Simultaneous Refresh Requests / Lost Response (5s Grace Window):** When request #1 rotates token $A \to B$, it writes `usedAt = NOW()`, `replacedByTokenId = B.id`, and stores the ephemeral rotation result in Redis (`refresh:grace:{sha256(A)}`, **5-second TTL**, bound to `ipHash` + `uaHash`). If request #2 (a concurrent tab race or lost-response retry) presents token $A$ within 5 seconds **from the matching `ipHash` + `uaHash`**, the server returns the same rotated result once without revoking the family.
  4. **Refresh-Token Reuse After Rotation / Different Device or IP:** If token $A$ is presented **after** the 5s grace window, **twice** from the grace cache, or **from a different `ipHash`/`uaHash`** after `usedAt IS NOT NULL` (or if `revokedAt IS NOT NULL`), **token replay is declared**:
     - Immediately revoke the **entire `familyId`** (`revokedAt = NOW()`, `revocationReason = 'REUSE_DETECTED'`).
     - Disconnect all WebSocket sockets for `sid`, bump `user:revoked_before`, write `AUTH_REFRESH_REUSE_DETECTED` to `audit_logs`, and return `401 REFRESH_REUSE_DETECTED`.
  5. **Logout Current Device vs. Logout All Devices:**
     - `POST /api/v1/auth/logout` revokes the current `familyId`, clears the refresh cookie, and disconnects sockets for `sid`.
     - `POST /api/v1/auth/logout-all` revokes **all** `familyId`s for `(gymId, userId)`, sets Redis `user:revoked_before:{gymId}:{userId}` (and increments PostgreSQL `users.token_epoch`), disconnects all user sockets, and triggers `clearPwaCachesOnLogout()`.
  6. **Redis Outage Behavior (Refresh & OTP):**
     - **OTP issuance/verification:** **Fail closed** (`503 OTP_SERVICE_UNAVAILABLE`) when Redis is unreachable — never bypass rate limits or challenge TTLs.
     - **Refresh rotation:** PostgreSQL `SELECT ... FOR UPDATE` remains authoritative; if Redis grace cache is down, simultaneous retries fall back to strict single-use (no grace replay), preserving security over convenience.
- **CSRF Protection:** Cookie-authenticated endpoints (`/auth/refresh`, `/auth/logout`, `/auth/logout-all`) require `SameSite=Lax`, strict `CORS_ALLOWED_ORIGINS` origin validation, and a custom anti-CSRF header (`X-Requested-With: gym-client`).

### 3.3 Device & Session Management

- `GET /api/v1/auth/sessions` lists active `refresh_tokens` for the authenticated user (`id`, truncated `deviceInfo`, `createdAt`, `lastUsedAt`, `isCurrent`).
- `DELETE /api/v1/auth/sessions/:id` revokes a single session; `POST /api/v1/auth/logout-all` revokes all `familyId`s for the user and triggers `clearPwaCachesOnLogout()` on the client.
- No arbitrary device-count cap is invented; staff sessions use shorter 7-day refresh TTLs and require MFA.

---

## 4. Mandatory Staff TOTP MFA (`DEC-M2-03`)

1. **Scope:** Mandatory for `GYM_OWNER`, `GYM_ADMIN`, `TRAINER` (and `SUPER_ADMIN` per existing matrix). Members are exempt in initial release.
2. **Restricted Pre-MFA States:**
   - Primary login (`POST /api/v1/auth/login`) with valid password issues a restricted JWT with `authLevel = MFA_ENROLLMENT_REQUIRED` (if `enrolledAt IS NULL`) or `authLevel = MFA_PENDING` (if enrolled).
   - `MfaGuard` blocks **all** normal API endpoints (`403 MFA_REQUIRED`) when `authLevel !== 'FULL'`. Only `/auth/mfa/enroll`, `/auth/mfa/confirm`, `/auth/mfa/verify`, `/auth/mfa/recover`, and `/auth/logout` are reachable.
   - First-time enrollment deadline (`enrollmentDeadlineAt`, e.g., 7 days from account creation) is enforced; past deadline, login is blocked pending `GYM_OWNER`/`GYM_ADMIN` reset.
3. **Enrollment & Encryption:**
   - Generate 20-byte CSPRNG TOTP secret (RFC 6238, SHA-1, 6 digits, 30s period, `±1` step skew).
   - Encrypt secret at rest using **AES-256-GCM** (`MFA_ENCRYPTION_KEY`, versioned via `keyVersion`) before storing in `user_mfa_secrets.encrypted_secret`. Never expose secret after enrollment confirmation.
   - Generate 8–10 single-use recovery codes, stored exclusively as **Argon2id** (or salted SHA-256) hashes in `recovery_code_hashes`.
4. **Replay & Brute-Force Protection:**
   - Store `lastVerifiedStep` on `user_mfa_secrets`; reject any TOTP code whose time-step `<= lastVerifiedStep` (`TOTP_REPLAY_REJECTED`).
   - Lock MFA verification for 15 minutes after 5 consecutive failed TOTP/recovery attempts.
5. **MFA Reset Authorization & Sole `GYM_OWNER` Recovery (`DEC-M2-11` — PENDING):**
   - **Never self-service.**
   - `GYM_OWNER` can reset MFA for `GYM_ADMIN`, `TRAINER`, `STAFF` within their gym (requires fresh `FULL` auth + `audit_logs`).
   - **Sole `GYM_OWNER` Out-of-Band Recovery Options (Pending Owner Approval):**
     - **Option A (Recommended):** `SUPER_ADMIN`-mediated out-of-band KYC verification (government ID + live video/phone verification against registered gym owner details + secondary email/phone confirmation) -> `SUPER_ADMIN` triggers an audited time-bound recovery token (`15-min` TTL, `MFA_ENROLLMENT_REQUIRED` restricted session), revokes **all** existing `refresh_tokens` and WebSocket sessions, notifies all registered owner contact channels (SMS + email), forces immediate TOTP re-enrollment before any privileged access, and records an immutable `AUTH_OWNER_MFA_RECOVERY_RESET` audit event. If normal contact channels are unavailable, requires manual in-person/notarized KYC attestation recorded by `SUPER_ADMIN` with mandatory 24-hour security-hold notification.
     - **Option B:** Pre-designated secondary `GYM_OWNER` / co-owner approval (unavailable for single-owner gyms).
     - **Option C:** Offline physical recovery key sealed at onboarding (high loss/theft risk).

---

## 5. RBAC & Trainer-to-Member Access Isolation

### 5.1 Guard Execution Pipeline (Fail-Closed Order)

1. `JwtAuthGuard` — verifies signature (`kid`), `iss`, `aud`, `exp`, and Redis `revoked_before` epoch.
2. `TenantContextGuard` — binds `gymId` strictly from verified JWT (`req.user.gymId`); rejects any `X-Gym-Id` header mismatch (`403`).
3. `MfaGuard` — denies (`403`) any `authLevel !== 'FULL'` on non-MFA routes.
4. `RolesGuard` / `PermissionsGuard` — checks database/cached `user_roles -> role_permissions -> permissions` (deny-by-default).
5. `TrainerScopeGuard` — for `TRAINER` role on member-scoped routes, verifies an active row in `trainer_assignments` (`gym_id = currentGymId`, `trainer_id = currentTrainerId`, `member_id = targetMemberId`, `is_active = true`) inside `runWithTenantContext()`. Returns `403` / `404` on unassigned or cross-gym member UUIDs.

### 5.2 Trainer Isolation Boundaries

- Enforced in **service + PostgreSQL RLS + `TrainerScopeGuard`**, never UI-only.
- Applies to profile reads, progress/workout/nutrition reads, search queries (filtered by `trainer_assignments`), exports/downloads, and WebSocket room subscriptions (`gym:{gymId}:member:{memberId}` denied unless active assignment exists).
- Trainers receive `403` on all financial, payment, refund, and MFA-reset endpoints.

### 5.3 Role Alignment (`DEC-M2-10` — PENDING) & Authorization Freshness

#### Role Comparison (`schema.prisma` / `@gym/types` vs. Planning Prompt)

| Role           | Present in `schema.prisma` & `@gym/types` | Scope                           | Intended Responsibilities & Trade-offs                                                                                                                                  |
| :------------- | :---------------------------------------: | :------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN`  |                    Yes                    | Platform-wide (cross-gym)       | Multi-gym onboarding, system health, emergency `GYM_OWNER` MFA recovery; **must never** access routine gym member PII/payments without explicit audited support context |
| `GYM_OWNER`    |                    Yes                    | Single `gym_id`                 | Full operational, financial, RBAC, and MFA-reset control for their gym                                                                                                  |
| `GYM_ADMIN`    |                    Yes                    | Single `gym_id`                 | Day-to-day operations, member/plan/payment management, offline verification                                                                                             |
| `TRAINER`      |                    Yes                    | Single `gym_id` (assigned only) | Assigned-member workouts/nutrition/progress only; **zero** financial access                                                                                             |
| `STAFF`        |                    Yes                    | Single `gym_id`                 | Front-desk check-in, lead/trial intake, basic lookup, desk payment entry                                                                                                |
| `MEMBER`       |                    Yes                    | Single `gym_id` (self only)     | Self-service profile, workouts, nutrition, trackers, payments                                                                                                           |
| `RECEPTIONIST` |           **No** (Prompt only)            | Single `gym_id`                 | Front-desk check-in & member registration (currently covered by `STAFF`)                                                                                                |
| `ACCOUNTANT`   |           **No** (Prompt only)            | Single `gym_id`                 | Financial reconciliation, receipts, refunds (currently requires `GYM_ADMIN` or `STAFF` + financial permissions)                                                         |

- **Recommendation (`DEC-M2-10`):** Retain the existing 6-value `RoleCode` enum (`SUPER_ADMIN`, `GYM_OWNER`, `GYM_ADMIN`, `TRAINER`, `STAFF`, `MEMBER`) and specialize front-desk vs. accounting staff via granular `RolePermission` / `UserPermission` assignments (zero breaking enum migration, backward-compatible with M2-A). _Alternative:_ Add `RECEPTIONIST` and `ACCOUNTANT` to `RoleCode` in M2-B1 if distinct UI/role badges are required by the owner.
- **Role Audit:** Every role assignment and revocation writes an immutable `audit_logs` record (`RBAC_ROLE_ASSIGNED` / `RBAC_ROLE_REVOKED`) with actor, target user, role, and reason.

#### Authorization Freshness & Revocation (Including Redis Outage)

- **Immediate Invalidation Triggers:** Role removal, permission change, account suspension, trainer assignment revocation, MFA reset, `logout-all`, and password change all:
  1. Revoke affected `refresh_tokens` in PostgreSQL and increment `users.token_epoch`.
  2. Update Redis `user:revoked_before:{gymId}:{userId}` and invalidate cached permissions/assignments.
  3. Disconnect active `/realtime` WebSocket connections for the user/session.
- **Redis Outage Fallback (Fail-Closed Freshness):** If Redis is unavailable during an API request, `JwtAuthGuard` / `PermissionsGuard` / `TrainerScopeGuard` **must NOT trust stale JWT `roles[]` or `ver` claims blindly**; instead, they fall back to a lightweight PostgreSQL check inside `runWithTenantContext()` verifying `users.is_active = true`, `users.suspended_at IS NULL`, `users.token_epoch == jwt.ver`, current `user_roles`, and active `trainer_assignments`. Stale JWTs never preserve privileged access after revocation, even during a Redis outage.

---

## 6. Required Database Changes (Planning Only — Not Implemented)

| Model / Table                                                                       | Assessment                            | Planned M2-B Migration Additions                                                                                                                                                         |
| :---------------------------------------------------------------------------------- | :------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User` (`users`)                                                                    | Requires migration                    | `phone_verified_at TIMESTAMPTZ`, `failed_login_attempts INT DEFAULT 0`, `locked_until TIMESTAMPTZ`, `suspended_at TIMESTAMPTZ`, `suspension_reason TEXT`                                 |
| `RefreshToken` (`refresh_tokens`)                                                   | Requires migration + grant tightening | `auth_level VARCHAR(32) DEFAULT 'FULL'`, `used_at TIMESTAMPTZ`, `replaced_by_token_id UUID`, `revocation_reason VARCHAR(64)`, `last_used_at TIMESTAMPTZ`; revoke `DELETE` from `gym_app` |
| `UserMfaSecret` (`user_mfa_secrets`)                                                | Requires migration                    | `key_version INT DEFAULT 1`, `failed_attempts INT DEFAULT 0`, `locked_until TIMESTAMPTZ`, `last_reset_at TIMESTAMPTZ`, `last_reset_by_user_id UUID`                                      |
| `UserRole` (`user_roles`)                                                           | Requires migration (minor)            | `assigned_by_user_id UUID` (optional audit reference; role history logged in `audit_logs`)                                                                                               |
| `Role`, `Permission`, `RolePermission`                                              | Sufficient as-is                      | Seed initial 6 roles & M2-B permission catalog via idempotent migration/seed                                                                                                             |
| `MemberProfile`, `TrainerProfile`, `TrainerAssignment`, `MemberConsent`, `AuditLog` | Sufficient as-is                      | Preserve existing `FORCE RLS`, composite `(gym_id, id)` FKs, and append-only grants                                                                                                      |

All future M2-B migrations remain forward-only under `gym_migrator`, preserving `FORCE RLS`, `NOBYPASSRLS`, composite FKs, and zero `gym_app` access to `_prisma_migrations`.

---

## 7. PWA, API & WebSocket Security

- **Service Worker (`apps/member-pwa/public/sw.js`):** Preserve static-only caching (`/_next/static/`, `/offline.html`). Never cache `/api/` or auth responses.
- **Logout Cache Clearing:** Calling `POST /api/v1/auth/logout` or `logout-all` clears in-memory access token, clears `refresh_token` cookie server-side, and invokes `clearPwaCachesOnLogout()` (`LOGOUT_CLEAR_CACHES` postMessage).
- **WebSocket (`apps/api/src/infra/realtime.gateway.ts`):**
  - Verify JWT during Socket.IO `handleConnection` (`auth.token` or `Authorization` header) + `isOriginAllowed(origin)`. Reject unauthenticated or `authLevel !== 'FULL'` sockets immediately.
  - Bind socket to `gym:{gymId}:user:{userId}` room; reject cross-tenant or unassigned trainer room joins.
  - Disconnect active sockets for `sid` / `userId` on session revocation, suspension, or role change, and support clean reconnect after `/auth/refresh`.
