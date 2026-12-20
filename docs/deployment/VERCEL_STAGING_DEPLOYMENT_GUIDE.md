# TFC I GYM — Vercel Staging Deployment & Mobile Testing Guide

## 1. Deployment Architecture

| Component            | Service             | Host                                                   | Notes                                                                               |
| -------------------- | ------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Unified Frontend PWA | `apps/member-pwa`   | Vercel                                                 | Single frontend deployment for all gym roles                                        |
| Backend API          | `apps/api`          | Container / Node host (e.g. Railway / Render / Fly.io) | Serves `/api/v1` for all roles; checks Redis + PostgreSQL on `/api/v1/health/ready` |
| Background Worker    | `apps/worker`       | Container / Node host                                  | Persistent BullMQ / Redis epoch reconciliation (cannot run on Vercel serverless)    |
| Database             | Supabase PostgreSQL | Supabase                                               | Forward-only `prisma migrate deploy` using `DIRECT_MIGRATION_URL`                   |
| Cache / Queues       | Managed Redis       | Upstash / Redis Cloud                                  | TLS enabled in staging/production                                                   |
| Private Media        | Cloudflare R2       | Cloudflare R2                                          | Private bucket (Block Public Access); anonymous unsigned GET must return HTTP `403` |

## 2. Vercel Configuration (`apps/member-pwa`)

1. Import the GitHub repository into Vercel.
2. Set **Root Directory** to `apps/member-pwa`.
3. `apps/member-pwa/vercel.json` supplies:
   - **Install Command:** `cd ../.. && pnpm install --frozen-lockfile`
   - **Build Command:** `cd ../.. && pnpm --filter @gym/member-pwa build`
   - **Output Directory:** `.next`
   - Security headers (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy: camera=(self)` for QR scan) and `no-store` on `/sw.js`.
4. Set Staging Environment Variables (never expose backend secrets in `NEXT_PUBLIC_*`):
   - `NEXT_PUBLIC_API_BASE_URL=https://<staging-api-domain>`
5. **Preview Deployments:** Never bind production API URLs or production credentials to Vercel Preview environments.

## 3. API, CORS & Cookie Configuration (`apps/api`)

- Set `CORS_ALLOWED_ORIGINS` to the exact HTTPS origins only (no wildcard `*`):
  `https://<staging-pwa-domain>` (comma-separated when production domain is added).
- Prefer same-site subdomains (e.g. `app-staging.example.com` and `api-staging.example.com`) so HttpOnly `SameSite=Lax`/`Strict` refresh cookies work reliably across Android Chrome and iOS Safari.
- Verify health endpoints after deploy:
  - `GET https://<staging-api-domain>/api/v1/health/live` → HTTP `200`
  - `GET https://<staging-api-domain>/api/v1/health/ready` → HTTP `200` (`redis: up`, `database: up`)

## 4. `SUPER_ADMIN` Access Boundary

- `SUPER_ADMIN` is **intentionally not mapped** to `/app/owner` or any gym-level workspace (`resolveWorkspaceRouteForRoles` returns `null`).
- An explicit owner governance decision is required before introducing a dedicated platform-level `/app/platform` workspace.

## 5. Android Chrome Staging Test Checklist

- [ ] Public homepage `/` renders cleanly on mobile (`390x844` / Android Chrome) with zero horizontal overflow.
- [ ] PWA installs via Chrome **Add to Home Screen** (`manifest.webmanifest`, `icon-192.png`, `icon-512.png`).
- [ ] Universal `/login` works for Member Phone + OTP and Staff/Trainer/Admin/Owner password + TOTP MFA.
- [ ] Member registration `/register` and public activation `/activate` work end-to-end.
- [ ] Role-based redirect routes each role to `/app/member`, `/app/trainer`, `/app/staff`, `/app/admin`, or `/app/owner`.
- [ ] `/app/admin` and `/app/owner` tabs load Members & Registration Approvals with RBAC preserved.
- [ ] `/app/staff` shows front-desk member workspace without financial or owner-only controls.
- [ ] `/app/trainer` shows Assigned Members and links to `/app/trainer/exercises` (9:16 portrait video player).
- [ ] Cloudflare R2 anonymous unsigned GET returns HTTP `403`; signed GET plays and expires.
- [ ] Logout clears in-memory session and sends `LOGOUT_CLEAR_CACHES` to `sw.js`.
