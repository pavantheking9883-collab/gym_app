# Registration Approval & Email Account Activation — Production Readiness Plan

**Status:** `IMPLEMENTED — AWAITING INDEPENDENT AUDIT & OWNER DECISION`  
**Date:** `2026-12-19`

---

## 1. Workflow & Lifecycle

`REGISTERED → PENDING_APPROVAL → APPROVED → ACTIVATION_PENDING → ACTIVE`

Additional terminal/exception states supported in PostgreSQL `RegistrationRequestStatus`:

- `REJECTED` (with mandatory `rejectionReason`)
- `SUSPENDED` (disables user account, revokes active invitations, increments `tokenEpoch`)
- `EXPIRED_INVITATION` (eligible for admin resend with bounded attempts)

---

## 2. Authentication Compatibility & Owner Decision Required

- **Members (Preserved Policy):** Phone + OTP remains the primary member authentication method.
- **Staff, Trainers, Admins & Owners (Preserved Policy):** Existing password + mandatory TOTP MFA (`mfaRequired = true`) remains enforced on approval and activation.
- **Separate Owner Decision Required (`DEC-AUTH-MEMBER-LOGINID` — PENDING):** Enabling login-ID + password sign-in for `MEMBER` accounts (as an alternative or supplement to phone OTP) is **NOT** enabled by default and requires explicit owner approval before changing `StaffAuthService` / `OtpAuthService`.

---

## 3. Email Security & DNS Readiness Checklist (Before Production)

Configure these environment variables and DNS records prior to production launch:

- `EMAIL_PROVIDER_API_URL` (must be `https://`)
- `EMAIL_PROVIDER_API_KEY` (stored in secret manager only; never logged)
- `EMAIL_FROM_ADDRESS` (verified sender domain)
- `PUBLIC_APP_BASE_URL` (must be `https://` for single-use `/activate` links)
- `SUPPORT_CONTACT_EMAIL`
- **DNS Verification:** Configure and verify **SPF**, **DKIM**, and **DMARC** records for the sender domain at the transactional email provider.

---

## 4. Security & Reliability Controls Implemented

- **Anti-Enumeration:** `POST /api/v1/auth/register-request` always returns generic `202 Accepted` `{ status: 'RECEIVED' }` without revealing duplicate email/phone.
- **No Self-Approval / No Privileged Roles:** Public registration forces `requestedRole = 'MEMBER'`; admin approval explicitly blocks `SUPER_ADMIN` and `GYM_OWNER`.
- **Single-Use Hashed Tokens:** `randomBytes(32).toString('base64url')` sent over HTTPS email only; SHA-256 `tokenHash` stored in DB; never logged; invalidated on activation (`usedAt`), expiry (`EXPIRED_INVITATION`), or resend (`revokedAt`).
- **Database Guarantees:** Partial unique indexes prevent duplicate active registrations per gym (email/phone) and guarantee **at most one active invitation per registration request**. Both tables enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` with no `DELETE` grant for `gym_app`.
- **Audit Logging:** `REGISTRATION_SUBMITTED`, `REGISTRATION_APPROVED`, `ACTIVATION_INVITATION_CREATED`, `REGISTRATION_REJECTED`, `REGISTRATION_SUSPENDED`, `ACTIVATION_INVITATION_RESENT`, and `ACCOUNT_ACTIVATED`.
