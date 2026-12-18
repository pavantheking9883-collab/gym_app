# Implementation Roadmap (M0 – M15 & Future Roadmap)

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review  
**Execution Rule:** Each milestone ends with an explicit **Stop Gate** requiring verification before proceeding.

---

## M0 — Product Discovery & Architecture _(Current Stage)_

- **Scope:** Complete Stage 0 documentation (22+ specs), architecture, ERD, threat model, UI/UX & design system, roadmap.
- **Dependencies:** None.
- **Stop Gate:** User review and explicit implementation authorization.

---

## M1 — Infrastructure & Security Foundation

- **Scope:** `pnpm` + Turborepo monorepo, Docker Compose (`postgres`, `redis`, `minio`), NestJS `apps/api` & `apps/worker` skeletons, Next.js `member-pwa`, `trainer-portal`, `admin` shells, `packages/ui` design tokens, `packages/localization` (`en`/`te`), CI/CD pipeline, Pino logging, Sentry, RLS helper setup.
- **Dependencies:** M0.
- **DB Impact:** Initial `gyms`, `branches`, `audit_logs` baseline.
- **API / Security:** `/healthz`, `/readyz`, Helmet, CORS, rate limiter, tenant context middleware.
- **UI:** Theme switcher (Light/Dark), `en`/`te` switcher, base responsive layouts (`360px` & `1280px`).
- **Testing & Acceptance:** CI green; Docker stack boots cleanly; RLS smoke test passes. **Stop Gate:** Foundation sign-off.

---

## M2 — Authentication, Gyms, Members & Trainers

- **Scope:** Phone OTP (`DEC-M2-02`) + Staff Password (Argon2id) & mandatory TOTP MFA (`DEC-M2-03`), JWT + rotating refresh tokens, RBAC (6 roles), gym/branch settings, member registration, trainer profiles & `trainer_assignments`. Detailed M2-B plan: [M2_B_IMPLEMENTATION_PLAN.md](./M2_B_IMPLEMENTATION_PLAN.md).
- **Dependencies:** M1 (`CONDITIONALLY ACCEPTED`), M2-A (`ACCEPTED`).
- **DB Impact:** `users`, `roles`, `permissions`, `user_roles`, `refresh_tokens`, `member_profiles`, `trainer_profiles`, `trainer_assignments`.
- **API / Security:** `/auth/*`, `/me`, `/admin/members`, `/admin/trainers`; OTP rate limits, token reuse revocation, strict trainer-assignment isolation.
- **UI:** Mobile login/OTP & onboarding (`en`/`te`), Admin member/trainer tables, Trainer assigned-member list.
- **Testing & Acceptance:** RBAC & cross-tenant isolation tests pass 100%; Argon2id & refresh rotation verified. **Stop Gate:** Auth & RBAC audit.

---

## M3 — Memberships, Payments & Billing

- **Scope:** Membership plans, subscriptions, Razorpay/Cashfree `PaymentProvider`, webhook reconciliation, offline cash/UPI recording, coupons, referrals, expenses, leads, trial bookings, dues reports.
- **Dependencies:** M2.
- **DB Impact:** `membership_plans`, `membership_subscriptions`, `payment_records`, `payment_transactions`, `coupons`, `referrals`, `expenses`, `leads`, `trial_bookings`.
- **API / Security:** `/memberships/*`, `/payments/orders`, `/payments/webhooks/:provider`, `/payments/offline`; HMAC raw-body verification, `Idempotency-Key`, server-side price lookup.
- **UI:** Member digital card & renewal flow; Admin billing, reconciliation, dues, leads & expense dashboards.
- **Testing & Acceptance:** Webhook tampering, duplicate webhook idempotency, and ACID transaction tests pass. **Stop Gate:** Financial ledger verification.

---

## M4 — QR Attendance Engine

- **Scope:** Rotating entrance QR kiosk display, member camera QR scan, server-side membership validation, check-in/out, admin manual corrections with audit trail, staff attendance.
- **Dependencies:** M3.
- **DB Impact:** `qr_tokens`, `attendance_sessions`.
- **API / Security:** `/attendance/qr-display`, `/attendance/check-in`, `/attendance/check-out`, `/attendance/admin-correct`; 30–60s HMAC token, Redis replay protection.
- **UI:** Prominent Home Quick QR Check-in + camera scanner; Admin attendance logs & correction modal.
- **Testing & Acceptance:** Expired/replayed QR rejected; expired membership rejected; `< 300ms` p95 check-in; audit log written on correction. **Stop Gate:** QR security sign-off.

---

## M5 — Strength & Recovery Workout Engine

- **Scope:** Strictly 2 modes (**Strength Mode** & **Recovery Mode**), personalized programs, active workout player (start/pause/resume/complete, sets, reps, weight, rest timer, PRs, progressive overload, substitutions), offline workout logging queue.
- **Dependencies:** M2, M4.
- **DB Impact:** `workout_plans`, `workout_assignments`, `workout_sessions`, `exercise_sets`, `workout_history`.
- **API / Security:** `/workouts/*`, `/trainer/workout-plans`; `clientIdempotencyKey` for offline sync.
- **UI:** Full-screen mobile workout player with Wake Lock; Trainer split-pane workout builder.
- **Testing & Acceptance:** Offline set logging syncs cleanly on reconnect; no Cardio/HIIT modes present. **Stop Gate:** Workout E2E sign-off.

---

## M6 — Exercise Library & Equipment QR Guide

- **Scope:** Localized (`en`/`te`) exercise catalogue, S3/YouTube video demos, posture/mistakes/safety/alternatives, unique Equipment QR codes per machine.
- **Dependencies:** M5.
- **DB Impact:** `exercises`, `exercise_videos`, `gym_equipment`, `media_assets`.
- **API / Security:** `/exercises`, `/equipment/qr/:slug`; presigned S3 upload + MIME validation.
- **UI:** Mobile Equipment QR scanner -> machine guide; Admin library & video manager.
- **Testing & Acceptance:** Equipment QR resolves machine + exercises; videos play on mobile 4G. **Stop Gate:** Content & media check.

---

## M7 — Diet & Nutrition

- **Scope:** Indian & Telugu food catalogue (`en`/`te`, veg/non-veg/eggetarian), trainer-assigned meal plans (breakfast, lunch, snacks, dinner), daily food logging & macro/calorie tracking, non-medical disclaimers.
- **Dependencies:** M2.
- **DB Impact:** `food_catalogue`, `diet_plans`, `meals`, `nutrition_logs`.
- **API / Security:** `/nutrition/*`, `/trainer/diet-plans`.
- **UI:** Mobile macro rings & Telugu/English food search; Trainer & Admin diet template builders.
- **Testing & Acceptance:** Food search works in English & Telugu; macro sums accurate; disclaimers visible. **Stop Gate:** Nutrition sign-off.

---

## M7.1 — Diet Plan Creator & Professional Approval Workflow

> _Roadmap Note:_ Inserted as `M7.1` and `M7.2` to keep M8–M15 milestone numbering intact and preserve completed M0/M1 status.

- **Scope:** Authoring & governance for marketplace-grade diet plans — daily/weekly meal schedules, portion sizes, estimated macros, food alternatives, veg/non-veg variants, duration, drafts, version history, and mandatory Admin approval workflow (`DRAFT` -> `SUBMITTED` -> `APPROVED`/`REJECTED` -> `PUBLISHED`), with creator/reviewer attribution and allergy/non-medical disclaimers.
- **Dependencies:** M7.
- **DB Impact:** `diet_plan_versions`, `diet_plan_reviews`, `diet_plan_creators` (tenant-scoped via `gym_id` + RLS).
- **API / Security:** `/trainer/diet-marketplace/plans/*`, `/admin/diet-marketplace/reviews/*`; paid publication blocked without Admin approval; audit-logged approvals.
- **UI:** Trainer Diet Plan Creator studio; Admin review & approval queue.
- **Testing & Acceptance:** Trainers cannot publish paid plans directly; version history preserved; approval events audit-logged. **Stop Gate:** Governance & safety review.

---

## M7.2 — Diet Store & Paid Purchases (Initial Monetization)

- **Scope:** Member Diet Store (browse/search/filter free & paid plans across objectives, veg/non-veg, Indian/Telugu, beginner/advanced; sample meal previews; one-time individual purchases, 30/60/90-day programs, Workout+Diet bundles; adherence tracking; purchase history; revision access), Admin Diet Business Management (pricing, discounts/coupons, direct assignment, refunds, sales/gross/net revenue reports, creator commissions, entitlement management).
- **Dependencies:** M3 (Billing/`PaymentProvider`), M5 (Workouts for bundles), M7.1.
- **DB Impact:** `diet_orders`, `diet_entitlements`, `diet_bundles`, `diet_refunds`, `creator_commissions` (tenant-scoped + RLS).
- **API / Security:** `/diet-store/*`, `/admin/diet-business/*`; server-side price lookup, HMAC-verified payment webhooks, idempotent entitlement granting, `403` on unpurchased full meal schedules.
- **UI:** Mobile-first Diet Store & My Plans (`en`/`te`); Admin Diet Business & Revenue console.
- **Testing & Acceptance:** Client-forged checkout cannot unlock paid plans; duplicate webhooks idempotent; refunds revoke entitlements cleanly. **Stop Gate:** Financial & entitlement audit.

---

## M8 — Unified Tracker Engine (All 16 Trackers)

- **Scope:** Water, sleep duration, bedtime/wake-up, body weight, body measurements, calories consumed, estimated calories burned, protein, carbs, fats, steps, heart rate, workout activity, supplement schedule, fitness consistency, personal fitness goals. Data provenance (`MANUAL`, `WEARABLE`, `CALCULATED_ESTIMATE`), privacy controls, daily/weekly/monthly charts.
- **Dependencies:** M5, M7.
- **DB Impact:** `tracker_definitions`, `tracker_entries`, `fitness_goals`, `body_measurements`, `sleep_records`, `water_records`.
- **API / Security:** `/trackers/*`; `is_private` flag respected from Trainer view.
- **UI:** Mobile Trackers tab (16-tracker grid, quick-log drawers, Recharts trends); Trainer measurement review.
- **Testing & Acceptance:** All 16 trackers log, edit, and chart accurately; provenance badges displayed. **Stop Gate:** Tracker completeness audit.

---

## M9 — Clock, Timers & Reminder Scheduling

- **Scope:** Digital clock, stopwatch, countdown, workout rest timer, set interval timer, workout duration, sleep logging timer, BullMQ reminder scheduling, Web Push + quiet hours.
- **Dependencies:** M1, M8.
- **DB Impact:** `notifications`, `notification_deliveries`, `push_subscriptions`.
- **API / Security:** `/notifications/*`, `/timers/schedule-alert`; deduplication & quiet hours enforcement.
- **UI:** Timestamp-anchored timers (`tabular-nums`), background behavior notice, notification preference controls.
- **Testing & Acceptance:** Timers remain accurate across tab/app switch; quiet hours defer non-urgent alerts. **Stop Gate:** Timer & push verification.

---

## M10 — Music & Entertainment

- **Scope:** Official Spotify OAuth + Web Playback SDK (Premium user personal playback only), official YouTube embeds, separate licensed In-app Music catalogue (workout, motivational, warm-up, cool-down, favourites, recently played).
- **Dependencies:** M1.
- **DB Impact:** `music_catalogues`, `user_playlists`.
- **API / Security:** `/music/*`; Spotify PKCE tokens encrypted at rest; signed S3 audio URLs; license metadata enforcement.
- **UI:** Contextual Music mini-player & library drawer; Admin licensed audio manager.
- **Testing & Acceptance:** Spotify commercial restriction documented/enforced; YouTube & In-app playback verified on mobile. **Stop Gate:** Licensing & playback check.

---

## M11 — Trainer Communication & Announcements

- **Scope:** Real-time Trainer-Member WebSocket chat, Trainer/Admin announcements, feedback & complaints workflow.
- **Dependencies:** M2, M9.
- **DB Impact:** `chat_conversations`, `messages`, `announcements`, `feedback_complaints`.
- **API / Security:** `/conversations/*`, WebSocket auth + `TrainerScopeGuard`.
- **UI:** Mobile chat & announcements feed; Trainer/Admin messaging & complaint resolution views.
- **Testing & Acceptance:** Trainer cannot message unassigned members; WebSocket reconnects cleanly. **Stop Gate:** Communication sign-off.

---

## M12 — Analytics & PDF Reports

- **Scope:** Member weekly/monthly downloadable PDF reports (`en`/`te`, Telugu font support) covering attendance, workouts, strength progression, weight, measurements, water, sleep, nutrition, goals; Admin revenue, attendance & trainer performance analytics.
- **Dependencies:** M3, M4, M5, M7, M8.
- **DB Impact:** `report_jobs` (or S3 `media_assets` linkage).
- **API / Security:** `/reports/generate`, `/reports/:id/download` (short-lived signed S3 URL).
- **UI:** Profile -> Reports download; Admin analytics dashboard with Recharts & CSV export.
- **Testing & Acceptance:** BullMQ generates valid PDFs with Telugu text; signed URLs expire properly. **Stop Gate:** Reporting accuracy check.

---

## M13 — Guest Passes, Membership Freeze & Emergency Assistance

- **Scope:** Member guest passes (unique expiring QR), freeze request & admin approval workflow, one-tap SOS (internal gym staff/trainer alert, emergency contacts, optional consent-based location, first-aid info, incident logging).
- **Dependencies:** M3, M4, M11.
- **DB Impact:** `guest_passes`, `freeze_requests`, `emergency_incidents`.
- **API / Security:** `/guest-passes`, `/memberships/freeze-requests`, `/safety/sos`; SOS bypasses quiet hours, rate-limited against spam, logs incident.
- **UI:** Prominent SOS flow with 108/112 distinction; Admin incident & freeze approval queues.
- **Testing & Acceptance:** SOS delivers < 3s to online Admin/Trainer; guest QR expires after redemption/TTL. **Stop Gate:** Safety & workflow sign-off.

---

## M14 — Wearable Integration (Conditional on Native Companion)

- **Scope:** Native companion wrapper (Capacitor/React Native) for **Apple HealthKit** and **Android Health Connect** permissioned sync (`steps`, `heart_rate`, `sleep_session`, `body_weight`, `active_calories`) + native background timer alerts.
- **Dependencies:** M8, M9.
- **DB Impact:** `wearable_integrations`.
- **API / Security:** `/wearables/sync` with deduplication (`external_record_id`) and `WEARABLE` provenance.
- **Testing & Acceptance:** Permission grant/revoke flows verified on physical iOS & Android devices. **Stop Gate:** Native store/compliance review.

---

## M15 — Production Readiness & Deployment

- **Scope:** Load testing (k6), full security/penetration review, WCAG 2.1 AA audit, backup/PITR restoration drill, production `ap-south-1` deployment, monitoring & runbooks.
- **Dependencies:** M1–M13 (M14 optional/parallel).
- **Testing & Acceptance:** All performance targets met; zero critical/high security findings; backup restore verified. **Stop Gate:** Go-Live Sign-Off.

---

## Future Roadmap (Explicitly Outside Initial Scope)

- **Gym Crowd & Equipment Availability:** Live/estimated occupancy (leveraging M4 QR check-in/out data), less-crowded time suggestions, equipment availability, maintenance/out-of-service alerts, machine usage analytics, crowd trends.
- **Diet Monetization Expansion (Post-M7.2 / Multi-Gym SaaS):** Recurring monthly **Premium Nutrition Subscriptions**, paid **1:1 Personalized Diet Consultations**, and **Multi-Gym Shared Diet Marketplace** allowing approved creators to publish across participating gyms with configurable platform commissions.
