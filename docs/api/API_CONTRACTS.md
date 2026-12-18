# API Contracts Specification

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review  
**Base URL:** `/api/v1` (OpenAPI 3.1 generated via `@nestjs/swagger`)  
**Standard Headers:** `Authorization: Bearer <access_token>`, `Accept-Language: en | te`, `X-Request-Id`

---

## 1. Conventions

- **Response Envelope:**
  - Success: `{ "data": <T>, "meta": { "page"?: number, "limit"?: number, "total"?: number } }`
  - Error (RFC 7807 style): `{ "statusCode": number, "errorCode": string, "message": string, "details"?: unknown, "requestId": string }`
- **Idempotency:** Financial, offline workout sync, and SOS endpoints require `Idempotency-Key` header.

---

## 2. Core Endpoint Groups

### 2.1 Authentication & Profile (`/auth`, `/me`)

- `POST /auth/otp/request` — Request SMS OTP (`202 Accepted` uniform anti-enumeration response; Redis Lua rate-limited).
- `POST /auth/otp/verify` — Verify OTP (`M2-B2`: resolves tenant-scoped identity & `phoneVerifiedAt`; returns `EXISTING_ACCOUNT` or `ONBOARDING_REQUIRED`; session/JWT issuance deferred to `M2-B3`).
- `POST /auth/login` — Email/password login (Admin/Trainer/Member) with Argon2id verification.
- `POST /auth/refresh` — Rotate refresh token; revokes family on reuse detection.
- `POST /auth/logout` — Revoke current session.
- `GET /me` — Current user profile, active gym/branch, permissions, localization preference.
- `PATCH /me/preferences` — Update `preferred_locale` (`en`/`te`), theme, notification preferences.

### 2.2 QR Attendance (`/attendance`)

- `GET /attendance/qr-display` _(Kiosk/Admin)_ — Stream/fetch rotating signed entrance QR token (`30–60s` TTL).
- `POST /attendance/check-in` _(Member)_ — Body: `{ qrToken }`. Validates HMAC signature, expiry, Redis nonce, active membership -> creates `attendance_session`.
- `POST /attendance/check-out` _(Member)_ — Closes open `attendance_session`.
- `GET /attendance/history` _(Member/Trainer/Admin)_ — Paginated attendance records.
- `POST /attendance/admin-correct` _(Admin)_ — Manual check-in/out correction with mandatory `reason` (logged in `audit_logs`).

### 2.3 Memberships, Payments, Freeze & Guest Passes

- `GET /memberships/plans` — Active plans (`en`/`te`).
- `GET /memberships/current` _(Member)_ — Digital card payload, validity, next payment date.
- `POST /payments/orders` _(Member/Admin)_ — Create gateway order (`Idempotency-Key`).
- `POST /payments/webhooks/:provider` _(Public, HMAC-verified)_ — Razorpay/Cashfree webhook handler.
- `POST /payments/offline` _(Admin)_ — Record cash/UPI manual payment.
- `POST /memberships/freeze-requests` _(Member)_ & `PATCH /memberships/freeze-requests/:id` _(Admin approve/reject)_.
- `POST /guest-passes` _(Member/Admin)_ — Issue expiring guest QR pass.

### 2.4 Workout Engine & Equipment QR (`/workouts`, `/exercises`, `/equipment`)

- `GET /workouts/today` _(Member)_ — Today's Strength or Recovery assignment.
- `POST /workouts/sessions` _(Member)_ — Start workout session (`mode: STRENGTH | RECOVERY`).
- `PATCH /workouts/sessions/:id` — Pause, resume, complete, or abandon.
- `POST /workouts/sessions/:id/sets` — Log set (`reps`, `weightKg`, `clientIdempotencyKey` for offline sync).
- `GET /exercises` — Filterable by `mode` (`STRENGTH` | `RECOVERY`), `muscleGroup`, `equipmentId`.
- `GET /equipment/qr/:slug` — Equipment QR Guide: machine info, supported exercises, videos, posture, mistakes, alternatives.
- `POST /trainer/workout-plans` _(Trainer)_ — Create/assign Strength or Recovery plan to assigned member.

### 2.5 Diet & Nutrition (`/nutrition`)

- `GET /nutrition/foods?q=&dietType=` — Search Indian & Telugu food catalogue.
- `GET /nutrition/plan` _(Member)_ — Active trainer-assigned meal plan.
- `POST /nutrition/logs` _(Member)_ — Log meal (`BREAKFAST`, `LUNCH`, `SNACKS`, `DINNER`).
- `POST /trainer/diet-plans` _(Trainer)_ — Assign meal plan to assigned member.

### 2.6 Unified Tracker Engine (`/trackers`)

- `GET /trackers/summary?range=daily|weekly|monthly` — Aggregated dashboard across all 16 trackers.
- `POST /trackers/entries` — Log manual entry with `trackerCode`, `value`, `recordedAt`, `isPrivate`.
- `PATCH /trackers/entries/:id` — Edit/correct entry (preserves provenance).
- `GET /trackers/goals` & `PUT /trackers/goals/:code` — Manage personal fitness goals.
- `POST /wearables/sync` _(M14 Native Companion)_ — Batch sync HealthKit/Health Connect records.

### 2.7 Engagement, Chat, Reports & Safety

- `GET /music/catalogue`, `GET /music/playlists`, `POST /music/spotify/connect`.
- `GET /conversations`, `GET /conversations/:id/messages`, WebSocket `message:send`.
- `POST /reports/generate` & `GET /reports/:id/download` — Weekly/Monthly PDF report (signed S3 URL).
- `POST /safety/sos` _(Member)_ — Trigger one-tap internal SOS (optional lat/lng if consented).
- `PATCH /admin/safety/incidents/:id` _(Admin)_ — Acknowledge/resolve SOS incident.
