# Architecture Decision Records (ADRs)

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## ADR-001: Separate Frontend Applications vs. Single Unified Next.js App

- **Context:** The platform serves three distinct experiences: Member Mobile-First PWA (`360–430px`), Trainer Portal (`1280px+`), and Admin Dashboard (`1280px+`).
- **Options Evaluated:**
  1. _Single Next.js App with role-based route groups_ (`/member`, `/trainer`, `/admin`).
  2. _Three separate Next.js Apps_ (`apps/member-pwa`, `apps/trainer-portal`, `apps/admin`) sharing `packages/ui`, `packages/api-client`, `packages/localization`, `packages/types`, `packages/validation`.
- **Decision:** **Option 2 — Three Separate Next.js Applications** in a `pnpm` + Turborepo monorepo.
- **Rationale:**
  - **PWA Manifest & Service Worker Isolation:** Member PWA needs a dedicated `manifest.webmanifest`, install prompt, offline workout cache, and mobile-first bundle without shipping heavy Admin analytics/table/CSV dependencies.
  - **Security & Attack Surface:** Admin Dashboard can be hosted on a separate subdomain (e.g., `admin.gymdomain.in`) with stricter CSP, IP/VPN allowlisting, or MFA policies.
  - **Independent Scaling & Deployment:** Member traffic spikes during morning/evening gym hours without affecting Admin reporting workloads.
  - **Shared UI & Logic:** `packages/ui` and `packages/api-client` prevent code duplication.

---

## ADR-002: Modular Monolith Backend vs. Microservices

- **Context:** Initial deployment serves one gym, scaling later to multi-gym SaaS.
- **Decision:** **Modular Monolith** (`apps/api` + `apps/worker` in NestJS).
- **Rationale:** Avoids premature distributed-systems overhead (network hops, distributed transactions, schema-per-service sync) while enforcing strict NestJS module boundaries so any high-load domain (e.g., `reporting` or `notifications`) can be extracted later if needed.

---

## ADR-003: PostgreSQL + Prisma ORM with Row-Level Security (RLS)

- **Context:** Strong relational integrity required for financial ledgers, memberships, attendance, and multi-tenant isolation.
- **Decision:** **PostgreSQL 16+** with **Prisma ORM** and **PostgreSQL RLS** policies.
- **Rationale:** ACID transactions for payment reconciliation and QR replay prevention; JSONB support where flexible metadata is needed (e.g., tracker metadata); RLS provides database-enforced tenant isolation as defense-in-depth.

---

## ADR-004: Rotating Signed QR Tokens for Entrance Attendance

- **Context:** Static gym entrance QR codes can be photographed and shared for remote attendance fraud.
- **Decision:** Entrance kiosk/tablet displays a **short-lived (30–60s) HMAC-SHA256 signed QR token** containing `{ gymId, branchId, nonce, issuedAt, expiresAt }`. Member PWA scans it and submits to `POST /attendance/check-in` with authenticated member JWT.
- **Rationale:** Prevents photo-sharing/replay attacks; Redis tracks consumed `(memberId, nonce)` or time-windowed duplicate scans; server-side membership status is always authoritative.

---

## ADR-005: Provider Abstraction Interfaces for External Services

- **Context:** Indian payment gateways (Razorpay vs. Cashfree), OTP providers (MSG91 vs. others), and push/storage providers may change over time.
- **Decision:** Define TypeScript interfaces (`PaymentProvider`, `OtpProvider`, `NotificationChannelProvider`, `MediaStorageProvider`) in `apps/api` with concrete adapters injected via NestJS DI.
- **Rationale:** Eliminates vendor lock-in and simplifies unit/integration testing with mock adapters.

---

## ADR-006: Localization Strategy (`en` and `te` from Day 1)

- **Context:** Full English and Telugu support required across UI, exercises, Indian/Telugu foods, notifications, and PDFs.
- **Decision:** Static UI strings managed in `packages/localization` (`next-intl` / typed JSON dictionaries); dynamic domain entities (exercises, foods, plans, announcements) use structured localization columns or `_translations` tables (`locale`, `title`, `description`).
- **Rationale:** Compile-time type safety for UI keys and clean database querying for localized content.
