# System Architecture

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review  
**Architectural Style:** TypeScript-first Modular Monolith, Multi-Tenant Ready

---

## 1. High-Level Architecture Overview

The platform is designed as a **Modular Monolith** backend (`NestJS`) paired with a **Multi-App Next.js Frontend** (or role-isolated Next.js apps — see ADR-001), backed by **PostgreSQL** (with Row-Level Security + tenant scoping), **Redis + BullMQ** for async jobs/queues, and **S3-compatible Object Storage + CDN** for media and PDF reports.

```mermaid
flowchart TB
    subgraph Clients
        M["Member PWA (Next.js, 360-430px Mobile-First)"]
        T["Trainer Portal (Next.js, Desktop/Tablet)"]
        A["Admin Dashboard (Next.js, Desktop-First)"]
    end

    subgraph Edge["Edge / CDN / Reverse Proxy"]
        CF["CDN & TLS Termination / WAF"]
    end

    subgraph Backend["Modular Monolith (NestJS API + WebSockets)"]
        AUTH["Auth & RBAC Module"]
        TENANT["Gym / Tenant Context"]
        MEM["Membership & Billing"]
        QR["QR Attendance Engine"]
        WORK["Workout & Exercise Engine"]
        NUTR["Diet & Nutrition"]
        TRK["Unified Tracker Engine"]
        COMM["Chat & Notifications"]
        OPS["Admin Ops, Leads, SOS"]
    end

    subgraph Async["Background Worker (BullMQ)"]
        W_NOTIF["Push / SMS / Email Dispatcher"]
        W_PDF["Weekly / Monthly PDF Reports"]
        W_REM["Scheduled Reminders & Cron"]
    end

    subgraph Data["Data & Storage"]
        PG[("PostgreSQL + Prisma + RLS")]
        RD[("Redis (Cache, Rate Limit, QR Nonces, Queues)")]
        S3[("S3 Object Storage (Videos, Avatars, PDFs)")]
    end

    M & T & A --> CF --> Backend
    Backend --> PG
    Backend --> RD
    Backend --> S3
    Backend --> Async
    Async --> PG
    Async --> RD
    Async --> S3
```

---

## 2. Modular Monolith Domain Boundaries

Each NestJS module owns its business logic, DTOs, and service boundaries. Cross-module communication happens via well-defined NestJS service interfaces or internal domain events (no direct cross-module table tampering):

1. `identity` — Auth, sessions, refresh token rotation, OTP verification, RBAC, MFA.
2. `tenancy` — Gyms, branches, gym settings, feature flags, localization config.
3. `membership` — Plans, subscriptions, freeze requests, guest passes, renewals.
4. `billing` — Payments, transactions, Razorpay/Cashfree webhooks, reconciliation, coupons, expenses.
5. `attendance` — Rotating QR token generation, validation, check-in/out, admin corrections, staff attendance.
6. `workout` — Strength & Recovery programs, exercise library, equipment QR guide, workout sessions, sets, PRs.
7. `nutrition` — Food catalogue (Indian/Telugu), diet plans, meal logs, macro targets.
8. `trackers` — All 16 trackers, provenance tracking, goals, daily/weekly/monthly aggregations.
9. `engagement` — Clock/timer presets, Spotify/YouTube/In-app music metadata, playlists.
10. `communication` — Trainer-member WebSocket chat, announcements, notification preferences, dispatch orchestration.
11. `safety` — One-tap SOS, emergency contacts, incident logs.
12. `reporting` — Member PDF report generation, admin revenue/attendance/trainer analytics.
13. `audit` — Immutable append-only audit log for sensitive actions.

---

## 3. Multi-Tenancy Architecture

- **Initial Deployment:** Single gym (`gym_id` + `branch_id` populated on all tenant-scoped tables).
- **Isolation Layers:**
  1. **JWT / Session Claim:** `activeGymId` and `activeBranchId` bound to authenticated context.
  2. **NestJS Tenant Guard & Interceptor:** Automatically injects `gymId` into Prisma queries via AsyncLocalStorage / Prisma Client Extension.
  3. **PostgreSQL Row-Level Security (RLS):** Defense-in-depth policy `USING (gym_id = current_setting('app.current_gym_id')::uuid)` on tenant-owned tables.
  4. **Trainer Scoping:** Additional predicate ensuring trainers only read/write members with an active `TrainerAssignment` record, unless user holds `GYM_ADMIN` / `GYM_OWNER` permission.

---

## 4. Real-Time & Async Flows

- **WebSockets (`Socket.IO` or `ws` via NestJS Gateway):**
  - Real-time Trainer-Member chat.
  - Live SOS alert broadcast to Admin/Trainer portals.
  - Entrance QR display screen auto-refresh (or deterministic TOTP/HMAC rotation).
- **BullMQ Workers (`apps/worker`):**
  - Notification fan-out (Web Push, FCM, SMS, Email) with retry & dead-letter queue.
  - Scheduled reminder evaluation (water, sleep, supplements, membership expiry).
  - Puppeteer/PDFKit weekly & monthly member report generation stored in S3 with signed download URLs.
