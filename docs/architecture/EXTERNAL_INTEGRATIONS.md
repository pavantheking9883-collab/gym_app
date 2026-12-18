# External Integrations Specification

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. Provider Abstraction Pattern

All external integrations are wrapped behind TypeScript interfaces in `apps/api/src/integrations/` so providers can be swapped or mocked without touching domain logic:

- `PaymentProvider` (Razorpay / Cashfree)
- `OtpProvider` (MSG91 / interchangeable DLT SMS provider)
- `EmailProvider` (SES / Postmark / Resend)
- `MediaStorageProvider` (S3 / Cloudflare R2 / MinIO)

---

## 2. Payment Gateways (Razorpay / Cashfree)

- **Flow:** Server creates an `Order` with `idempotency_key` -> Client opens checkout -> Gateway sends signed Webhook (`X-Razorpay-Signature` / Cashfree HMAC) -> Server verifies HMAC signature using raw request body -> Server updates `payment_transactions` and `membership_subscriptions` inside a single PostgreSQL serializable/locking transaction.
- **Compliance:** Never store card/UPI credentials; rely on RBI-compliant hosted checkout/SDKs; support offline/cash recording by Admins with receipt numbers.

---

## 3. OTP & SMS (MSG91 or Equivalent)

- **Indian DLT Compliance:** All SMS templates (OTP, payment confirmation, SOS) must be pre-registered on Indian telecom DLT portals with approved `Template ID` and `Entity ID`.
- **Security:** OTPs are 6-digit CSPRNG codes, hashed with SHA-256 + salt in Redis (TTL 5 minutes, max 3 verification attempts, strict per-phone and per-IP rate limits).

---

## 4. Music & Entertainment — Licensing & Policy Boundaries

### 4.1 Spotify Integration

- **Mechanism:** Official Spotify OAuth 2.0 (PKCE) + Spotify Web API / Web Playback SDK.
- **Eligibility & Policy Restrictions:**
  - Spotify Web Playback SDK requires the **individual member** to have an active **Spotify Premium** account.
  - Playback occurs on the member's personal device/account only.
  - **Commercial / Public Gym Playback Restriction:** Spotify Terms of Service **prohibit** using personal Spotify accounts to broadcast music over commercial gym PA/speaker systems. The platform must NOT provide a "gym speaker broadcast" mode using Spotify.

### 4.2 YouTube Integration

- **Mechanism:** Official YouTube IFrame Player API (`youtube-nocookie.com` where appropriate) for exercise tutorials, educational videos, and trainer-curated playlists.
- **Restrictions:** No video downloading, ad-blocking, or stream extraction; adhere to YouTube API Services Terms of Service.

### 4.3 In-App Music Catalogue

- **Mechanism:** Separate curated audio catalogue (workout, motivational, warm-up, cool-down) served via S3 + CDN signed URLs.
- **Commercial Licensing Requirement (CONDITIONAL — Legal Review Required):**
  - **Personal Member Playback (in-app headphones):** Requires valid digital streaming/sync licensing for the hosted audio tracks (or royalty-free/licensed fitness music libraries).
  - **Gym Floor / Public Speaker Playback:** In India, playing copyrighted music in a commercial gym requires separate public performance licenses (e.g., **PPL India, IPRS, Novex**). The platform will store track metadata and licensing provenance (`license_type`, `rights_holder`, `valid_until`) so admins only publish cleared tracks.

---

## 5. Wearables (M14 — Future Native Companion Required)

- **Apple HealthKit (iOS)** and **Android Health Connect (Android)** are OS-native APIs and **cannot** be accessed by a standard web browser or PWA.
- **Architecture:**
  - Define a `WearableSyncContract` API (`POST /wearables/sync`) accepting authorized data types (`steps`, `heart_rate`, `sleep_session`, `body_weight`, `active_calories`) with explicit `source: "WEARABLE"` provenance and `external_record_id` for deduplication.
  - Requires a lightweight **Native Companion App** (M14) with granular user consent screens per data type.
