# Authentication & Authorization Architecture

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. Authentication Flows

- **Member Authentication:** Primary Phone + 6-digit OTP (hashed in Redis, 5-min TTL, max 3 attempts, per-phone & per-IP rate limiting); optional Email + Password.
- **Trainer & Admin Authentication:** Email + Password (**Argon2id** hashing, OWASP parameters) + optional/recommended TOTP MFA for `GYM_OWNER` and `GYM_ADMIN`.
- **Session & Token Management:**
  - Short-lived **Access Token (JWT, 15 min)** signed with `EdDSA` / `RS256`, containing `sub`, `gymId`, `branchId`, `roles[]`, `jti`.
  - **Refresh Token (7–30 days)** stored in `HttpOnly`, `Secure`, `SameSite=Lax` cookie, hashed in `refresh_tokens` with **Refresh Token Rotation** and **Reuse Detection** (if an already-rotated token is replayed, the entire token family is immediately revoked).

---

## 2. Role-Based Access Control (RBAC) & Tenant Isolation

### 2.1 Roles

- `SUPER_ADMIN`: Platform operator (multi-gym onboarding, system health).
- `GYM_OWNER`: Full administrative, financial, RBAC, and settings control within their `gym_id`.
- `GYM_ADMIN`: Operational admin (members, plans, payments, attendance corrections, content, incidents).
- `TRAINER`: Accesses **only** members with an active `trainer_assignments` record, plus workout/diet builders and assigned-member chat.
- `STAFF`: Front-desk check-in assistance, trial bookings, basic member lookup.
- `MEMBER`: Self-service access to own profile, workouts, nutrition, trackers, payments, chat, and SOS.

### 2.2 Enforcement Layers

1. **NestJS `JwtAuthGuard` + `TenantGuard`:** Extracts `gymId` from verified token; rejects cross-tenant `X-Gym-Id` mismatches.
2. **NestJS `PermissionsGuard`:** Checks fine-grained permissions (e.g., `attendance:correct`, `payment:refund`, `member:read_assigned`).
3. **Trainer Assignment Policy:** `TrainerScopeGuard` verifies `trainer_assignments` (`is_active = true`) before returning any member PII, measurements, or workout/diet logs.
4. **PostgreSQL Row-Level Security (RLS):** Transaction-scoped `SET LOCAL app.current_gym_id = '<uuid>'` ensures DB-level isolation even if an application query misses a `WHERE gym_id = ...` clause.

---

## 3. Secure File Uploads & Media Access

- **Upload Flow:** Client requests presigned S3 PUT URL -> API validates MIME type & max size -> Client uploads directly to S3 quarantine prefix -> Background worker scans/validates file -> Moves to clean prefix.
- **Access:** Private member assets (invoices, PDF reports, progress photos) are served exclusively via short-lived (`60–300s`) S3 signed GET URLs after RBAC + tenant verification.
