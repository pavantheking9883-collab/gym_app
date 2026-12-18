# Technology Stack Specification

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. Frontend & PWA

| Layer                  | Technology                                | Justification                                                             |
| :--------------------- | :---------------------------------------- | :------------------------------------------------------------------------ |
| **Framework**          | Next.js (App Router) + React + TypeScript | SSR/SSG, strong routing, ecosystem maturity, shared TS types              |
| **Styling**            | Tailwind CSS + shadcn/ui                  | Rapid, consistent design system tokens, accessible primitives (Radix UI)  |
| **Server State**       | TanStack Query (React Query)              | Caching, background refetch, optimistic updates, offline mutation queuing |
| **Client State**       | Zustand                                   | Lightweight state for active workout timer, music mini-player, UI drawers |
| **Forms & Validation** | React Hook Form + Zod                     | Shared Zod schemas from `packages/validation` between client & API        |
| **Charts**             | Recharts                                  | Responsive, composable SVG charts for trackers and admin analytics        |
| **Localization**       | `next-intl` (with `en` & `te`)            | ICU message formatting, locale routing, SSR support                       |
| **PWA**                | Web App Manifest + Serwist / Workbox      | Precise Service Worker caching, offline workout shell, Web Push           |
| **QR Scanning**        | `html5-qrcode` or `@zxing/browser`        | Reliable mobile browser camera QR decoding via `getUserMedia`             |

---

## 2. Backend & Async Processing

| Layer                | Technology                                | Justification                                                               |
| :------------------- | :---------------------------------------- | :-------------------------------------------------------------------------- |
| **API Framework**    | NestJS (Node.js LTS, TypeScript)          | Enforces modular monolith boundaries, DI, Guards, Interceptors, Pipes       |
| **API Docs**         | `@nestjs/swagger` (OpenAPI 3.1)           | Auto-generated API specs and typed client generation                        |
| **Validation**       | `zod` / `nestjs-zod` or `class-validator` | Strict DTO validation at controller boundary                                |
| **Real-time**        | NestJS WebSockets (`Socket.IO`)           | Trainer-member chat, live SOS alerts, entrance QR refresh                   |
| **Queues / Cron**    | Redis + BullMQ                            | Reliable retries, delayed reminders, PDF report generation                  |
| **Password Hashing** | `argon2` (Argon2id)                       | Memory-hard, OWASP-recommended password hashing                             |
| **PDF Generation**   | `pdfkit` or Playwright/Puppeteer (worker) | Weekly/monthly member reports with Telugu font (`Noto Sans Telugu`) support |

---

## 3. Database & Storage

| Layer                 | Technology                                           | Justification                                                                 |
| :-------------------- | :--------------------------------------------------- | :---------------------------------------------------------------------------- |
| **Primary DB**        | PostgreSQL 16+                                       | ACID transactions, RLS for multi-tenancy, JSONB, strong indexing              |
| **ORM & Migrations**  | Prisma ORM                                           | Type-safe queries, versioned migrations, Client Extensions for tenant context |
| **Cache / Ephemeral** | Redis 7+                                             | Rate limiting, QR replay nonces, session/token blocklist, BullMQ backend      |
| **Object Storage**    | S3-Compatible (AWS S3 / Cloudflare R2 / MinIO local) | Exercise videos, user avatars, PDFs, signed URLs                              |
| **CDN**               | CloudFront / Cloudflare                              | Low-latency media delivery & edge caching                                     |

---

## 4. DevOps, CI/CD & Observability

| Layer              | Technology                  | Justification                                                           |
| :----------------- | :-------------------------- | :---------------------------------------------------------------------- |
| **Monorepo**       | pnpm Workspaces + Turborepo | Fast installs, strict dependency isolation, cached builds               |
| **Containers**     | Docker + Docker Compose     | Reproducible local Postgres, Redis, MinIO, API, and Web services        |
| **CI/CD**          | GitHub + GitHub Actions     | Lint, typecheck, unit/integration tests, security scan, container build |
| **Error Tracking** | Sentry                      | Frontend & backend exception tracking with source maps                  |
| **Logging**        | Pino (structured JSON logs) | High-performance request/correlation ID logging                         |

---

## 5. External Integrations (Abstracted)

- **Payments:** Razorpay or Cashfree (`PaymentProvider` interface).
- **OTP / SMS:** MSG91 or interchangeable Indian DLT-compliant provider (`OtpProvider` interface).
- **Push Notifications:** Web Push (VAPID) + Firebase Cloud Messaging (FCM) + APNs (via FCM/future native).
- **Media & Entertainment:** Official Spotify Web API / Web Playback SDK (user-authenticated), Official YouTube IFrame Player API, Licensed In-App Audio via S3+CDN.
- **Wearables (M14):** Apple HealthKit & Android Health Connect (requires native companion app).
