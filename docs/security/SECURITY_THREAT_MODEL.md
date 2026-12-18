# Security Threat Model & Compliance

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. Threat Models & Mitigations

| #   | Threat Vector                    | Attack Scenario                                                              | Controls & Mitigations                                                                                                                                                                        |
| :-- | :------------------------------- | :--------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Authentication Abuse**         | OTP brute-force, credential stuffing, stolen refresh token                   | Argon2id hashing; Redis sliding-window rate limits (OTP per phone/IP); max 3 OTP attempts; refresh token rotation with family revocation on reuse; account lockout & audit alerts.            |
| 2   | **QR Attendance Fraud**          | Member photographs static entrance QR and checks in from home; replay attack | Rotating `30–60s` HMAC-SHA256 signed QR token (`nonce + branchId + exp`); Redis single-use/time-windowed duplicate check; server-side active membership check; optional branch geofence hint. |
| 3   | **Unauthorized Member Access**   | IDOR on `/members/:id/trackers` or `/reports/:id`                            | Strict `currentUser.id === memberId` check for Members; `TrainerAssignment` check for Trainers; UUIDv7 non-sequential IDs; private tracker flag (`is_private`).                               |
| 4   | **Cross-Gym Data Leakage**       | Multi-tenant query bug exposes Gym B data to Gym A                           | Mandatory `gym_id` from verified JWT; Prisma Client Extension auto-filtering; PostgreSQL RLS (`app.current_gym_id`) as DB-level safety net; automated tenant-isolation integration tests.     |
| 5   | **Payment Manipulation**         | Client tampers with plan price, fakes webhook, or replays payment            | Server-side price lookup from `membership_plans`; HMAC-SHA256 raw-body webhook signature verification; `idempotency_key` + DB `SERIALIZABLE`/row-lock transaction.                            |
| 6   | **File Upload Abuse**            | Malicious executable/SVG XSS uploaded as avatar or video                     | Presigned S3 uploads with strict MIME/magic-byte validation; max file size limits; isolated bucket/CDN domain (`Content-Disposition: attachment` for downloads); malware scan hook.           |
| 7   | **Trainer Privilege Escalation** | Trainer accesses unassigned member, alters billing, or exports all gym data  | Explicit RBAC deny-by-default; `TrainerScopeGuard` on all member endpoints; zero access to billing/expenses/RBAC; all bulk exports restricted to `GYM_OWNER`/`GYM_ADMIN` and audit-logged.    |
| 8   | **Notification Abuse**           | Spamming SOS, SMS OTP bombing, or spoofed announcements                      | Strict rate limits on OTP & SOS; SOS restricted to authenticated active members with incident logging; announcement creation restricted to authorized Trainers/Admins.                        |

---

## 2. Hardening & Operational Security

- **HTTP Security Headers:** Helmet (`HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, strict `CSP` per app).
- **CSRF & XSS:** `HttpOnly; SameSite=Lax` refresh cookies + Bearer JWT in memory/header; React auto-escaping + Zod input sanitization.
- **Audit Logging:** Immutable `audit_logs` for login failures, role changes, attendance corrections, manual payments, freeze approvals, and SOS events.

---

## 3. Indian Regulatory & Compliance Considerations (For Legal Review)

1. **Digital Personal Data Protection (DPDP) Act, 2023 (India):**
   - Explicit, itemized consent at member onboarding for health/fitness trackers, emergency location sharing, and communications.
   - Right to access, correction, and erasure/anonymization (balanced against 8-year statutory tax retention for payment invoices).
   - Data breach notification readiness and India (`ap-south-1`) hosting consideration.
2. **RBI & NPCI Payment Guidelines:**
   - Zero storage of raw card/UPI credentials; all digital payments routed through RBI-authorized payment aggregators (Razorpay/Cashfree).
3. **Consumer Protection Act, 2019 & Medical Disclaimers:**
   - Clear non-medical disclaimers on nutrition, calorie burn estimates, and workout programs; transparent membership freeze, refund, and cancellation terms.
