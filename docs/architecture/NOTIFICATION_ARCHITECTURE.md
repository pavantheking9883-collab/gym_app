# Notification Architecture

## Centralized Multi-Channel Notification Engine

**Document Status:** Stage 0 — Draft for Review

---

## 1. Supported Channels

1. **In-App Notifications:** Stored in PostgreSQL (`notifications` table), delivered via REST + WebSocket badge updates.
2. **PWA Web Push:** VAPID-based push via Service Worker (`push_subscriptions` table).
3. **FCM / APNs (Future/Native Companion):** Abstracted under `PushProvider`.
4. **SMS (Indian DLT-compliant):** Used strictly for OTPs, critical payment receipts, membership expiry warnings, and emergency alerts (`SmsProvider`).
5. **Email:** Used for invoices, weekly/monthly PDF report links, and administrative alerts (`EmailProvider`).

---

## 2. Supported Event Types

| Event                                          | Default Channels                   | Configurable?                               |
| :--------------------------------------------- | :--------------------------------- | :------------------------------------------ |
| Workout / Water / Sleep / Supplement Reminders | Web Push, In-App                   | Yes (opt-in/out + schedule)                 |
| Membership Expiry / Payment Due                | In-App, Web Push, SMS, Email       | Partially (transactional alerts)            |
| Payment Successful / Membership Renewed        | In-App, Email, SMS                 | Transactional (always sent)                 |
| Trainer Messages & Announcements               | Web Push, In-App                   | Yes                                         |
| Missed Gym Visits                              | Web Push, In-App                   | Yes                                         |
| Guest Pass Events                              | In-App, SMS/Email                  | Transactional                               |
| **Emergency SOS Alerts**                       | WebSocket (instant), Web Push, SMS | **Non-suppressible** (bypasses quiet hours) |

---

## 3. Reliability, Preferences & Quiet Hours

- **Localization:** Every notification template exists in `en` and `te`, rendered using the recipient's `preferred_locale`.
- **Quiet Hours:** Member-configurable (e.g., `22:00 – 06:00 IST`). Non-urgent reminders (water, missed visit, announcements) are deferred until quiet hours end. **Emergency SOS** and **OTP/Payment receipts** bypass quiet hours.
- **Deduplication:** Every queued job carries a deterministic `dedup_key` (e.g., `water_rem:{userId}:{date}:{slot}`) checked in Redis (`SET NX EX`) to prevent duplicate sends.
- **Retry & Dead-Letter Queue (DLQ):** BullMQ exponential backoff (3–5 attempts) for transient provider errors; invalid/expired Web Push subscriptions (`410 Gone`) are automatically deactivated.
- **Consent & Audit:** Delivery attempts, timestamps, and provider status (`QUEUED`, `SENT`, `DELIVERED`, `FAILED`, `SUPPRESSED_QUIET_HOURS`) are logged in `notification_deliveries`.
