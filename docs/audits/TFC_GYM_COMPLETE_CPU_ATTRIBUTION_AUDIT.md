# TFC I GYM — Vercel Active CPU Attribution Audit

**Audit Date:** 2026-12-22  
**Audit Mode:** STRICTLY READ-ONLY (no source code, configuration, environment, deployment, database, or package modifications)  
**Target Project:** `tfci-gym-pwa` (`prj_N1eK2i6LBkrhgyzsdBDhSsiK2iRr`)  
**Vercel Team / Scope:** `twentyfirstcenturyindiangym-1314` (`team_PLOyVAhi81F2JL1T1r20ZKzV`)  
**Live Staging URL:** `https://tfci-gym-pwa.vercel.app`  
**Latest READY Deployment:** `dpl_2j29kQvxM1jzZrBR7AfwsesATnDX` (commit `c424e4a`, branch `main` on `pavantheking9883-collab/gym_app`)  
**Final Verdict:** **`CONDITIONAL PASS`**

---

## 1. Executive Summary

By architectural design, the **TFC I GYM Unified PWA (`apps/member-pwa`)** executes **zero Next.js serverless functions, zero Edge/Node middleware, and zero API route handlers on Vercel**. All **15 page routes** use `'use client'` and all **19/19 build routes** prerender as static HTML/JS/CSS assets served directly from Vercel's CDN. Every dynamic operation—authentication, OTP, staff TOTP/MFA, RBAC resolution, registration approval, member profile GET/PATCH, Workout Engine WE-0/WE-1 APIs, media presigning, PostgreSQL queries, Redis revocation, and background jobs—runs **outside Vercel** on the external NestJS API (`apps/api`), Supabase PostgreSQL, Redis, Cloudflare R2/S3, and background worker.

Because Vercel **Active CPU** is billed only for compute executed inside Vercel Functions and Routing Middleware (not static CDN asset delivery or client-side browser `fetch()` calls to an external API), the repository architecture itself is structurally shielded from Active CPU consumption.

However, this audit **cannot return an unconditional `PASS`** because live production/staging Active CPU telemetry is **not currently accessible**:

- Vercel Observability query API (`POST /v2/observability/query`) returned `402 payment_required` — **Observability Plus is required** (Pro/Enterprise plan) to query `vercel.request.count`, `vercel.request.route_cpu_duration_ms`, and `vercel.function_invocation.function_cpu_time_ms`.
- Vercel Billing charges API (`list_billing_charges`, window `2026-12-01` to `2026-12-23`) returned `404 costs_not_found`.
- Vercel Runtime Logs (`get_runtime_logs`, grouped by `requestPath`, default 50-minute window) returned **0 rows**.

Therefore, the verdict is **`CONDITIONAL PASS`**: static architecture verification confirms near-zero Vercel Active CPU exposure, while measured per-route Active CPU telemetry remains `NOT AVAILABLE — TELEMETRY REQUIRED`.

---

## 2. Repository Findings

### 2.1 Zero Server-Side Compute Artifacts in `apps/member-pwa`

Verified directly against the filesystem under `apps/member-pwa/src/`:

- **Middleware / Proxy:** **NONE.** No `middleware.ts`, `middleware.js`, or `proxy.ts` exists anywhere in `apps/member-pwa/src/`.
- **API Route Handlers:** **NONE.** No `route.ts` / `route.js` exists anywhere under `apps/member-pwa/src/app/`.
- **Page Rendering Mode:** **15/15** `page.tsx` files begin with `'use client';` at line 1:
  - `src/app/page.tsx`
  - `src/app/login/page.tsx`
  - `src/app/register/page.tsx`
  - `src/app/activate/page.tsx`
  - `src/app/app/page.tsx`
  - `src/app/app/member/page.tsx`
  - `src/app/app/member/workout/page.tsx`
  - `src/app/app/member/nutrition/page.tsx`
  - `src/app/app/member/trackers/page.tsx`
  - `src/app/app/member/profile/page.tsx`
  - `src/app/app/trainer/page.tsx`
  - `src/app/app/trainer/exercises/page.tsx`
  - `src/app/app/staff/page.tsx`
  - `src/app/app/admin/page.tsx`
  - `src/app/app/owner/page.tsx`
- **Root Layout (`src/app/layout.tsx`):** Loads Google Fonts (`Inter`, `Noto_Sans_Telugu`) via `next/font/google` at build time and wraps `{children}` with `<ServiceWorkerRegistrar />` and `<AuthSessionProvider>`. Performs no `headers()`, `cookies()`, `fetch()`, or database calls on the server.
- **Web App Manifest (`src/app/manifest.ts`):** Pure static manifest object (no dynamic runtime reads).
- **Next.js Config (`apps/member-pwa/next.config.ts`):** Only specifies `transpilePackages: ['@gym/ui', '@gym/localization', '@gym/types', '@gym/api-client']`. No SSR overrides, rewrites, or image-optimization endpoints configured.
- **Vercel Config (`apps/member-pwa/vercel.json`):** Static build configuration (`buildCommand: "cd ../.. && pnpm --filter @gym/member-pwa... build"`, `outputDirectory: ".next"`) plus response security/cache headers for `/sw.js` and `/(.*)`. Response headers applied at the CDN layer do not execute serverless Active CPU.

### 2.2 Build Output Confirmation

Latest `READY` deployment `dpl_2j29kQvxM1jzZrBR7AfwsesATnDX` build output confirmed:

- `✓ Generating static pages (19/19)` (all routes marked static `○`).
- No dynamic (`ƒ`) serverless function routes generated.

### 2.3 Client-Side API Calls & Polling Audit

Verified via static search across `apps/member-pwa/src/` (`*.ts`, `*.tsx`):

- All API calls originate in the **user's browser** using `apiBaseUrl` (`process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000'`) via `fetch()` or `GymApiClient`, targeting the external NestJS API (`/api/v1/...`).
- **Zero polling loops:** No `setInterval`, `refetchInterval`, or `revalidate` usage found anywhere in `apps/member-pwa/src/`.
- The only `setTimeout` calls found in `apps/member-pwa/src/` are inside unit test specs (`member-dashboard.spec.ts:69` and `mfa-flow.spec.ts:148`).
- **Duplicate-request observation (External API impact, NOT Vercel CPU):**
  - `AuthSessionProvider` performs session restore on mount using `useEffect` (with shared in-flight refresh deduplication added during Phase 1 remediation).
  - Workspaces (`AdminMembersWorkspace`, `AdminRegistrationsWorkspace`, `TrainerAssignedMembersWorkspace`, member views) construct `GymApiClient` from `[accessToken, apiBaseUrl, locale]` and fetch on mount or filter change. These hit the external NestJS backend directly and consume **0 ms of Vercel Active CPU**.

### 2.4 Bot Traffic & Repeated Requests

- Because all 19 routes are static CDN files, automated bot crawlers hitting `/`, `/login`, `/register`, `/manifest.webmanifest`, or `/sw.js` are served from Vercel CDN edge cache and **do not invoke Vercel Functions or consume Active CPU**.
- Repeated API requests or brute-force attempts against `/api/v1/auth/*` hit the external NestJS API (where rate limiting and lockout live), not Vercel.

---

## 3. Route-Level Attribution Table

| Route                    | Next.js Mode                 | Executes On                              | Invocations                          | Avg Active CPU (ms)                  | Total Active CPU (ms)                | Peak Active CPU (ms)                 | Request Frequency                    | Measurement Period       |
| ------------------------ | ---------------------------- | ---------------------------------------- | ------------------------------------ | ------------------------------------ | ------------------------------------ | ------------------------------------ | ------------------------------------ | ------------------------ |
| `/`                      | Static (`○`), `'use client'` | Vercel CDN                               | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/login`                 | Static (`○`), `'use client'` | Vercel CDN (shell) + External API (auth) | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/register`              | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/activate`              | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app`                   | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/member`            | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/member/workout`    | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/member/nutrition`  | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/member/trackers`   | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/member/profile`    | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/trainer`           | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/trainer/exercises` | Static (`○`), `'use client'` | Vercel CDN (shell) + External API + R2   | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/staff`             | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/admin`             | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |
| `/app/owner`             | Static (`○`), `'use client'` | Vercel CDN (shell) + External API        | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | `NOT AVAILABLE — TELEMETRY REQUIRED` | 2026-12-20 to 2026-12-22 |

> **Note:** Runtime logs queried over the default 50-minute window returned `0` rows, and Observability Plus returned `402 payment_required`. Static route classification alone indicates 0 ms serverless CPU per CDN hit, but no fabricated or extrapolated numbers are entered above.

---

## 4. Feature-Level Attribution & Top 10 CPU-Consuming Routes

### Top 10 CPU-Consuming Routes (Measured)

**`NOT AVAILABLE — TELEMETRY REQUIRED`.** No route-level Active CPU measurements exist from Vercel Observability Plus (`402 payment_required`) or runtime logs (`0` rows). Per audit rules, no theoretical ranking is substituted as measured data.

### Feature-Level Attribution

| Feature                                             | Vercel Active CPU Source                      | External Infrastructure Source                                                 | Risk Level (Vercel CPU) |
| --------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------- |
| **Universal Login & Session Handling**              | Static `/login` shell only (CDN)              | NestJS `/api/v1/auth/login`, `/refresh`, `/logout`, Redis session invalidation | Negligible              |
| **Member OTP Flow**                                 | Static shell only (CDN)                       | NestJS `/api/v1/auth/otp/request`, `/verify` + SMS/email provider              | Negligible              |
| **Staff/Admin TOTP/MFA Flow**                       | Static shell only (CDN)                       | NestJS `/api/v1/auth/mfa/enroll`, `/confirm`, `/verify`, `/recover`            | Negligible              |
| **Role & Permission Resolution**                    | Static `/app` shell only (CDN)                | NestJS `/api/v1/auth/rbac/me` + PostgreSQL RBAC tables                         | Negligible              |
| **Member, Trainer, Staff, Admin, Owner Dashboards** | Static shells only (CDN)                      | NestJS REST endpoints + PostgreSQL RLS queries                                 | Negligible              |
| **Registration & Approval Workflows**               | Static `/register` & `/activate` shells (CDN) | NestJS `/api/v1/members/onboarding`, `/api/v1/registrations/*` + Worker email  | Negligible              |
| **Member Profile GET/PATCH**                        | Static `/app/member/profile` shell (CDN)      | NestJS `/api/v1/members/me` + PostgreSQL RLS                                   | Negligible              |
| **Workout Engine WE-0 & WE-1**                      | Static workspace shells (CDN)                 | NestJS `/api/v1/workouts/*` + PostgreSQL immutability triggers                 | Negligible              |
| **Exercise Library & Media Authorization**          | Static `/app/trainer/exercises` shell (CDN)   | NestJS presign endpoint + direct browser PUT/GET to Cloudflare R2 / S3         | Negligible              |
| **Notifications**                                   | None in `apps/member-pwa`                     | Background worker (`apps/worker`) + external providers                         | None                    |
| **Polling / Auto-Revalidation**                     | None (`setInterval`/`refetchInterval` absent) | None                                                                           | None                    |

---

## 5. Vercel vs. External Infrastructure Separation

| Layer                                 | Responsibility                                                                                                                | Consumes Vercel Active CPU?                       |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| **Vercel (CDN + Build)**              | Hosting static HTML/JS/CSS/icons/manifest/`sw.js` for `apps/member-pwa`, applying security headers from `vercel.json`         | **No** (no dynamic functions or middleware built) |
| **External NestJS API (`apps/api`)**  | Authentication, OTP, MFA, RBAC, tenant context, validation, member/registration/workout controllers, presigned URL generation | **No**                                            |
| **Supabase PostgreSQL**               | Relational data, RLS/FORCE RLS, atomic sequences, immutability triggers, audit logs                                           | **No**                                            |
| **Redis**                             | Session revocation, `tokenEpoch` sync, outbox reconciliation, rate limiting                                                   | **No**                                            |
| **Cloudflare R2 / S3**                | Private exercise media storage and direct presigned PUT/GET transfers                                                         | **No**                                            |
| **Background Worker (`apps/worker`)** | Async jobs (email invitations, outbox reconciliation, notifications)                                                          | **No**                                            |

---

## 6. Measured Metrics and Evidence Sources

| Source                                          | Query / Parameters                                                                                                             | Exact Observed Result                                                                                                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel MCP `list_deployments`                   | Project `prj_N1eK2i6LBkrhgyzsdBDhSsiK2iRr`, team `team_PLOyVAhi81F2JL1T1r20ZKzV`                                               | 3 deployments: `dpl_2j29kQvxM1jzZrBR7AfwsesATnDX` (`READY`), `dpl_CXtFDNZWXkfMDN7VSr6UQX5naJTw` (`READY`), `dpl_7Q9zDESSJJYVkn2DNFLFh3eQ1mQh` (`ERROR`, missing `@gym/ui` build — fixed in `c424e4a`) |
| Vercel MCP `get_runtime_logs`                   | Grouped by `requestPath`, default 50-minute window                                                                             | **0 rows** (empty result set)                                                                                                                                                                         |
| Vercel MCP `list_billing_charges`               | `2026-12-01` to `2026-12-23`                                                                                                   | `404: costs_not_found` (`Costs not found`)                                                                                                                                                            |
| Vercel MCP `create_observability_query`         | `vercel.request.count`, `groupBy: ["request_path"]`, `2026-12-20T00:00:00.000Z`–`2026-12-22T05:30:00.000Z`                     | `402: payment_required` — `"Observability Plus is required to run this query for team twentyfirstcenturyindiangym-1314 and is available on Pro and Enterprise plans."`                                |
| Vercel MCP `create_observability_query`         | `vercel.request.route_cpu_duration_ms`, `groupBy: ["route"]`, `2026-12-20T00:00:00.000Z`–`2026-12-22T05:30:00.000Z`            | `402: payment_required` — same Observability Plus plan gate                                                                                                                                           |
| Vercel MCP `create_observability_query`         | `vercel.function_invocation.function_cpu_time_ms`, `groupBy: ["route"]`, `2026-12-20T00:00:00.000Z`–`2026-12-22T05:30:00.000Z` | `402: payment_required` — same Observability Plus plan gate                                                                                                                                           |
| Build logs (`dpl_2j29kQvxM1jzZrBR7AfwsesATnDX`) | Next.js production build                                                                                                       | `✓ Generating static pages (19/19)`                                                                                                                                                                   |

---

## 7. Monthly Usage & Measurement Plan

### Monthly Active CPU Consumption

**`NOT AVAILABLE — TELEMETRY REQUIRED`.** Because insufficient measured telemetry exists on the current Vercel plan, **no monthly Active CPU usage figure is calculated or extrapolated.**

### Missing Telemetry

The following items cannot be verified from currently available Vercel telemetry on the `twentyfirstcenturyindiangym-1314` plan:

1. Per-route **invocation counts** over a 30-day billing window (`NOT AVAILABLE — TELEMETRY REQUIRED`).
2. Per-route **average, total, and peak Active CPU milliseconds** (`NOT AVAILABLE — TELEMETRY REQUIRED`).
3. **Request frequency** and bot-vs-human request breakdown at the CDN edge (`NOT AVAILABLE — TELEMETRY REQUIRED`).
4. **Monthly billing usage totals** (`list_billing_charges` returned `404: costs_not_found`).
5. **External NestJS API / PostgreSQL / Redis / R2 telemetry** (outside Vercel scope; not connected to this audit).

### Measurement Plan (To Obtain Verified Monthly Telemetry)

1. **Before deploying dynamic features:** Confirm every `next build` emits static (`○`) routes only, keeping Vercel Function invocations and Active CPU structurally at zero.
2. **After opening staging to real testers (7-day and 30-day windows):** Inspect Vercel's dashboard **Usage** tab (available without Observability Plus) to record actual:
   - Total **Function Invocations**
   - Total **Active CPU** (seconds / hours vs. monthly allocation)
   - Total **Fast Data Transfer** and **Edge Requests**
3. **If Pro/Enterprise Observability Plus is later enabled:** Run the exact queries attempted in this audit (`vercel.request.count`, `vercel.request.route_cpu_duration_ms`, `vercel.function_invocation.function_cpu_time_ms`) grouped by `request_path` / `route` over a full 30-day window and compute monthly usage directly from the measured period.
4. **External infrastructure monitoring (separate from Vercel):** Collect latency, CPU, and DB query stats directly from the NestJS API host, Supabase PostgreSQL (`pg_stat_statements`), Redis, and Cloudflare R2 dashboards.

---

## 8. Top Optimization Opportunities (Security-Preserving)

None of the recommendations below weaken RBAC, RLS, MFA, tenant isolation, private media authorization, session revocation, or registration approval:

1. **Keep `apps/member-pwa` Strictly Static (Highest Value):**
   - Do **not** add Next.js `middleware.ts`, server actions, or `app/api/**` proxy routes for auth/data unless strictly necessary. Keeping auth and RBAC on the external NestJS API preserves 0 ms Vercel Active CPU per request.
   - Maintain a CI check verifying `next build` continues to emit static (`○`) routes only.
2. **Cache Static Assets & Service Worker Discipline:**
   - Keep `Cache-Control: no-cache, no-store, must-revalidate` on `/sw.js` (correct for safe PWA updates) while allowing long-lived immutable caching on hashed `_next/static/*` bundles and icons.
3. **Avoid Duplicate Client Refreshes on External API:**
   - While this affects **NestJS API** load rather than Vercel CPU, memoizing `GymApiClient` cleanly and keeping in-flight refresh deduplication in `AuthSessionProvider` minimizes unnecessary `/api/v1/auth/refresh` and `/api/v1/auth/rbac/me` calls.
4. **Verify Production `NEXT_PUBLIC_API_BASE_URL` Before User Testing:**
   - Currently `apps/member-pwa` falls back to `'http://localhost:4000'` when `NEXT_PUBLIC_API_BASE_URL` is unset. Ensure the production staging API URL is set in Vercel environment variables so mobile clients reach the external NestJS backend cleanly without failed retry loops.
5. **Monitor Vercel Usage Dashboard Manually (Hobby Plan):**
   - Since Observability Plus requires Pro/Enterprise, periodically review Vercel's free-tier **Usage** overview (Fast Data Transfer, Edge Requests, Function Invocations = 0, Active CPU = 0) after opening staging to testers.

---

## 9. 150–500 Member Hypothetical Capacity Analysis

> **HYPOTHETICAL ONLY — NOT MEASURED DATA.** The figures below are architectural projections based strictly on the verified static-only Next.js build (`19/19` static routes, zero functions, zero middleware). They are **not** observed telemetry.

| Scenario (Hypothetical)  | Active Members | Avg App Opens / Member / Day | Monthly Static Page/Asset Views (est.)  | Projected Vercel Function Invocations | Projected Vercel Active CPU | Primary Scaling Bottleneck                                          |
| ------------------------ | -------------- | ---------------------------- | --------------------------------------- | ------------------------------------- | --------------------------- | ------------------------------------------------------------------- |
| Low Staging / Early Gym  | 150            | 1                            | ~4,500 sessions + static assets         | **0** (static-only architecture)      | **0 ms** (CDN-served)       | External NestJS API, PostgreSQL connections, R2 egress              |
| Mid-Size Active Gym      | 300            | 2                            | ~18,000 sessions + static assets        | **0** (static-only architecture)      | **0 ms** (CDN-served)       | External NestJS API, Redis memory, PostgreSQL RLS queries           |
| Full Single-Gym Capacity | 500            | 2–3                          | ~30,000–45,000 sessions + static assets | **0** (static-only architecture)      | **0 ms** (CDN-served)       | External NestJS API, Cloudflare R2 video bandwidth, PostgreSQL IOPS |

**Key Takeaway (Hypothetical):** Under the current architecture, growing from 150 to 500 members increases **Vercel CDN Fast Data Transfer / Edge Requests** (static JS/HTML/font bundles, cached by browser + service worker) rather than **Vercel Active CPU**. Only adding SSR pages, `middleware.ts`, or Vercel API routes would introduce Active CPU scaling pressure.

---

## 10. Final Verdict

**Verdict: `CONDITIONAL PASS`**

- **Why not `FAIL`:** Repository inspection confirms a clean, intentional static-only Next.js PWA architecture (`19/19` static routes, zero `middleware.ts`, zero `app/api/**` route handlers, zero polling loops). All authentication, RBAC, MFA, tenant isolation, PostgreSQL RLS, Redis revocation, registration approval, and private media operations execute off Vercel.
- **Why not unconditional `PASS`:** Live Vercel Active CPU metrics over a real user traffic window are **not available** due to the current plan gating Observability Plus (`402 payment_required`), empty 50-minute runtime logs (`0` rows), and `404 costs_not_found` on billing charges. Re-check Vercel's Usage tab after real staging traffic accumulates (and confirm `Function Invocations` and `Active CPU` remain at `0`).
