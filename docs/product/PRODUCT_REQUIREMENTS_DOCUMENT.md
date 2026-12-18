# Product Requirements Document (PRD)

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review  
**Product Approach:** Mobile-first, Desktop-next, PWA-first  
**Localization:** English (`en`) and Telugu (`te`) from Day 1  
**Multi-Tenancy:** Single-gym initial deployment; multi-gym & multi-branch SaaS-ready architecture

---

## 1. Executive Summary

The Gym Management & Fitness Platform is a comprehensive, production-grade system connecting three primary user personas:

1. **Gym Members** — Mobile-first Progressive Web App (PWA) for attendance, structured workouts (Strength & Recovery), nutrition, health tracking, timers, music/video entertainment, trainer communication, memberships, reports, and emergency SOS.
2. **Gym Trainers** — Desktop & tablet-optimized portal (with mobile responsiveness) for managing assigned members, building workout and diet plans, reviewing workout logs and body measurements, scheduling, and direct messaging.
3. **Gym Owners & Administrators** — Desktop-first operational dashboard for member lifecycle, plans, payments, dues reconciliation, QR attendance audits, content libraries, leads/trials, offers, expenses, staff/trainer management, audit logs, and RBAC.

---

## 2. Target Personas & Role-Based Experiences

### 2.1 Member PWA (`apps/member-pwa` or `/member` route — see ADR-001)

- **Primary Viewport:** 360px–430px portrait mobile, installable PWA with safe-area support.
- **Bottom Navigation (5 tabs):** `Home`, `Workout`, `Nutrition`, `Trackers`, `Profile`.
- **Contextual Navigation:** Music, Clock/Timers, Schedule, Messages, Progress Reports, Emergency SOS.
- **Core Capabilities:**
  - **Home Dashboard:** Today's workout, attendance status, membership status/expiry, next payment date, active fitness goals, weight progress, water intake, sleep summary, workout streak, upcoming reminders, trainer announcements, prominent Quick QR Check-in CTA.
  - **QR Attendance:** Scan gym entrance rotating QR code; server-side membership validation; check-in/check-out; attendance history.
  - **Workout Engine (2 Modes Only):**
    - _Strength Mode:_ Personalized programs, muscle-group organization, demos, sets, reps, weight lifted, rest timer, duration, PRs, progressive overload, history, trainer feedback, substitutions.
    - _Recovery Mode:_ Stretching, mobility, cool-down, recovery schedules, rest-day programs, flexibility tracking, recovery reminders.
    - _(Explicitly excluded from initial scope: separate Cardio Mode or HIIT Mode.)_
  - **Equipment QR Guide:** Scan machine QR → machine ID, supported exercises, tutorial videos, posture, sets/reps, common mistakes, alternatives.
  - **Diet & Nutrition:** Personalized plans (breakfast, lunch, snacks, dinner), Indian & Telugu food database, veg/non-veg filters, calories, protein, carbs, fats, meal history, daily goals, trainer-assigned plans, food logging, non-medical disclaimers.
  - **Diet Store (Marketplace — M7.2):** Browse/filter free & paid diet plans (objectives, veg/non-veg, Indian/Telugu, beginner/advanced), preview sample meals, purchase individual/30-60-90-day plans & bundles, access unlocked plans, view purchase history, track adherence. See [DIET_PLANS_MARKETPLACE.md](./DIET_PLANS_MARKETPLACE.md).
  - **Unified Tracker System (16 Trackers):** Water intake, sleep duration, bedtime/wake-up time, body weight, body measurements, calories consumed, estimated calories burned, protein, carbs, fats, steps, heart rate, workout activity, supplement schedule, fitness consistency, personal fitness goals. Tracks provenance (manual, wearable, calculated estimate).
  - **Clock & Timers:** Digital clock, stopwatch, countdown timer, workout rest timer, set interval timer, workout duration, sleep logging timer, reminder scheduling.
  - **Music & Entertainment:** Official Spotify integration (user account OAuth, subject to Spotify developer/commercial rules), official YouTube embeds (tutorials, educational, trainer content, curated playlists), separate licensed In-app Music catalogue (workout, motivational, warm-up, cool-down, favourites, recently played).
  - **Communication:** Trainer-member chat, announcements, push notifications, reminders (workout, diet, water, sleep, supplements, membership, payments).
  - **Membership & Billing:** Digital membership card, history, validity, payment history, renewal (`DEC-M2-07`), upgrade/downgrade requests (`DEC-M2-06`), cancellation & refund requests (`DEC-M2-05`), **Manual UPI QR payment + UTR submission + WhatsApp receipt sharing** (see [M2_MANUAL_UPI_PAYMENT_AND_ADMIN_VERIFICATION.md](../architecture/M2_MANUAL_UPI_PAYMENT_AND_ADMIN_VERIFICATION.md)), freeze request workflow (`M13`), guest passes (`M13`).
  - **Reports:** Downloadable weekly and monthly PDF reports (attendance, workouts, strength progression, weight, measurements, water, sleep, nutrition, goals).
  - **Emergency Assistance:** One-tap SOS, internal gym staff & trainer alert, emergency contacts, optional consent-based location sharing, first-aid info, incident logging (distinct from public emergency services 108/112).

### 2.2 Trainer Portal

- **Primary Viewport:** 1280px+ desktop & 768px+ tablet, responsive on mobile.
- **Data Isolation:** Trainers access **only** members and records assigned to them, unless granted explicit administrative permissions.
- **Core Capabilities:** Trainer dashboard, assigned member list, member profiles, workout plan creation, exercise assignment, sets/reps config, exercise video assignment, diet plan assignment, **Diet Plan Creator (drafts, schedules, portions, macros, alternatives, versioning, submission for approval)**, progress monitoring, workout completion review, body measurement history, trainer-member chat, appointments & schedules, member feedback, trainer announcements.

### 2.3 Admin Dashboard

- **Primary Viewport:** 1280px+ desktop-first operational interface.
- **Core Capabilities:** Gym overview KPIs, member registration & lifecycle, trainer & staff management, staff attendance, trainer assignments & performance, membership plans, renewals, payments & reconciliation, **Manual UPI QR configuration & independent bank-credit verification queue**, pending payment reports, outstanding dues, QR attendance management & correction audits, attendance analytics, workout library management, diet template management, **Diet Business Management (catalogue, plan approvals/rejections, pricing, discounts, workout+diet bundles, creator commissions, purchases/refunds, sales & net revenue reports, entitlements)**, notifications, music content management, guest passes, membership freeze approvals, emergency incident management, revenue & expense tracking, lead management, free trial bookings, offers/coupons, referral management, feedback & complaints, gym settings, audit logs, RBAC.

---

## 3. Localization Requirements (English & Telugu)

- **Day-1 Languages:** English (`en-IN` / `en`) and Telugu (`te-IN` / `te`).
- **Scope of Localization:**
  - All UI labels, navigation, buttons, form errors, validation messages, date/time/currency (`INR ₹`) formatting.
  - Notification templates (push, in-app, SMS, email).
  - Exercise library names, descriptions, posture cues, common mistakes, safety instructions (dual-language fields or translation tables).
  - Indian & Telugu food database names and regional meal descriptors.
  - PDF report headings and labels.
- **Fallback Rule:** If a Telugu translation for dynamic gym-entered content (e.g., custom trainer note) is missing, fall back cleanly to English without breaking layout (accommodate Telugu script line-height and character width expansion of ~20–30%).

---

## 4. Non-Functional Requirements

| Category               | Requirement                                                                                                                                      |
| :--------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Performance**        | Mobile FCP < 1.8s on 4G; API p95 < 250ms; QR verification < 300ms                                                                                |
| **Security**           | Argon2id password hashing, rotating refresh tokens, RBAC + Tenant RLS, server-side QR validation, webhook HMAC verification, idempotent payments |
| **Availability**       | 99.5%+ target for core API; offline workout viewing & queued logging in Member PWA                                                               |
| **Accessibility**      | WCAG 2.1 AA contrast, 44x44px minimum touch targets on mobile, full keyboard nav on desktop                                                      |
| **Compliance (India)** | DPDP Act 2023 consent & data retention, RBI/NPCI payment compliance via licensed gateway, clear medical/fitness disclaimers                      |

---

## 5. Assumptions & Unresolved Business Decisions

1. **ASSUMPTION-01:** Initial deployment is for a single gym with one branch, using `INR (₹)` as the primary currency and `Asia/Kolkata (IST)` as the default timezone.
2. **ASSUMPTION-02:** Payment gateway will be Razorpay or Cashfree (abstracted behind a `PaymentProvider` interface).
3. **ASSUMPTION-03:** OTP authentication for members will use an Indian SMS/WhatsApp provider (e.g., MSG91) abstracted behind `OtpProvider`.
4. **RESOLVED (`DEC-M2-02` & `DEC-M2-03`):** Member authentication uses **Phone + OTP** primary (password optional future capability); mandatory **TOTP MFA** applies to `GYM_OWNER`, `GYM_ADMIN`, and `TRAINER`. SMS/DLT vendor selection remains pending (`DEC-M2-08`).
5. **UNRESOLVED-02 (CONDITIONAL):** Legal review of in-app music licensing (PPL/IPRS/Novex in India for gym speaker playback vs. personal mobile playback) and Spotify Commercial use restrictions.
6. **UNRESOLVED-03 (CONDITIONAL):** Exact pricing/tier structure for membership plans, freeze fee rules, and guest pass limits per plan.
7. **UNRESOLVED-04 (CONDITIONAL):** Hosting region (e.g., AWS `ap-south-1` Mumbai) to satisfy Indian data residency expectations.
