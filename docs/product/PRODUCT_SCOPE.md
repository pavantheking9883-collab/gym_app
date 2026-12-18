# Product Scope & Boundaries

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. In-Scope (Initial Release: M1–M15)

### 1.1 Platforms & Experiences

- **Member Mobile-First PWA:** Installable, offline-capable for active workouts, camera QR scanning, Web Push notifications, English & Telugu.
- **Trainer Portal:** Desktop/tablet-optimized, mobile-responsive, strict assigned-member isolation.
- **Admin Dashboard:** Desktop-first operational console for gym owners and staff.
- **Centralized Modular Monolith API & Background Worker:** NestJS + PostgreSQL + Redis + BullMQ + S3-compatible storage.

### 1.2 Core Functional Modules

1. **Multi-Gym-Ready Foundation:** Tenant (`gym_id`) and branch (`branch_id`) isolation across database, API, and storage from Day 1.
2. **Auth & RBAC:** Role-based access (`SUPER_ADMIN`, `GYM_OWNER`, `GYM_ADMIN`, `TRAINER`, `MEMBER`, `STAFF`), Phone + OTP member auth (`DEC-M2-02`), mandatory TOTP MFA for `GYM_OWNER`/`GYM_ADMIN`/`TRAINER` (`DEC-M2-03`), session & refresh token rotation, audit logging.
3. **Membership & Billing:** Plans, subscriptions, **early & post-expiry renewals (`DEC-M2-07`)**, **plan upgrades & downgrades (`DEC-M2-06`)**, online (`PaymentProvider`), **Manual UPI QR + WhatsApp sharing + Admin bank-credit verification**, offline/cash payment recording, **cancellation & refund workflow (`DEC-M2-05`)**, reconciliation, dues tracking, coupons/offers, referrals, ordinary commercial receipts (`DEC-M2-04`).
4. **Secure QR Attendance:** Entrance rotating signed QR tokens, member scan, server-side validation, check-in/check-out, replay/duplicate prevention, admin correction audit trail.
5. **Workout Engine (Strictly 2 Modes):**
   - **Strength Mode**
   - **Recovery Mode**
   - Exercise library, equipment QR guide, workout logging, PRs, progressive overload, substitutions.
6. **Diet & Nutrition (`M7`):** Meal plans (breakfast, lunch, snacks, dinner), Indian & Telugu food catalogue, veg/non-veg preferences, macro/calorie logging, trainer assignments, disclaimers.
7. **Diet Plans Marketplace & Monetization (`M7.1` & `M7.2`):** Distinct from core nutrition tracking — Diet Plan Creator & Admin approval workflow (`M7.1`), Member Diet Store, one-time & 30/60/90-day paid plans, Workout+Diet bundles, server-verified entitlements, refunds, sales reports, and creator commissions (`M7.2`). Recurring nutrition subscriptions, 1:1 consultations, and multi-gym shared marketplace are scoped for post-M7.2 / future expansion. See [DIET_PLANS_MARKETPLACE.md](./DIET_PLANS_MARKETPLACE.md).
8. **Unified Tracker Engine:** All 16 specified trackers with data provenance (`MANUAL`, `WEARABLE`, `CALCULATED_ESTIMATE`), daily targets, trends, edit history, privacy controls.
9. **Clock & Timers:** Digital clock, stopwatch, countdown, rest timer, interval timer, workout duration, sleep timer, reminder scheduling.
10. **Music & Entertainment:** Official Spotify OAuth/SDK integration (within policy limits), official YouTube embeds, separate licensed In-app Music catalogue.
11. **Communication & Notifications:** Trainer-member chat, announcements, Web Push, in-app, email, SMS (OTP/critical alerts), preferences, quiet hours.
12. **Reports:** Weekly and monthly downloadable PDF reports for members; financial, attendance, and trainer performance reports for admins.
13. **Guest Passes, Freeze & Emergency:** Guest QR passes with expiry, membership freeze request/approval workflow, one-tap internal SOS + incident logging.
14. **Admin Operations:** Lead management, free trial bookings, expense tracking, feedback & complaints, staff attendance, gym settings.
15. **Wearables (M14 — Conditional on Native Companion):** Architecture & permission model for Apple HealthKit and Android Health Connect; documented native companion requirement.

---

## 2. Explicitly Out-of-Scope (Initial Release)

1. **Separate Cardio Mode or HIIT Mode:** Explicitly excluded by product specification. Only **Strength Mode** and **Recovery Mode** are permitted.
2. **Gym Crowd & Equipment Availability (Future Roadmap):**
   - Live or estimated gym occupancy.
   - Less crowded time suggestions.
   - Equipment availability status.
   - Equipment maintenance & out-of-service notifications.
   - Machine usage analytics & crowd trends.
     _(Note: Initial QR check-in/out records will naturally support future occupancy estimation without implementing crowd UI/features in M1–M15.)_
3. **Unlicensed Music Streaming / Public PA System Control:** No scraping, downloading, or bypassing Spotify/YouTube DRM or commercial public-performance licensing.
4. **Medical Diagnosis or Clinical Claims:** Nutrition and health trackers are informational/wellness tools only, with explicit disclaimers.
5. **Direct 108/112 Emergency Dispatch Integration:** SOS alerts internal gym staff/trainers and displays emergency contact actions; it does not replace or act as a certified emergency dispatch service.
6. **Microservices Architecture:** Avoided in initial release in favor of a cleanly bounded modular monolith.
7. **Native iOS/Android App Store Apps in M1–M13:** PWA-first; native companion wrapper is deferred to M14 if required for HealthKit/Health Connect and reliable background timers.
