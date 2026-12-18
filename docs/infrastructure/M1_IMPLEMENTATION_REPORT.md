# M1 Implementation Report

## Milestone 1 — Infrastructure & Security Foundation

**Status:** **M1 REMEDIATION COMPLETE — AWAITING INDEPENDENT RE-AUDIT**

---

## 1. Summary of Implemented Components

- **M1-A (Monorepo):** `pnpm` workspaces + Turborepo (`pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`), ESLint + Prettier, 7 shared packages (`@gym/config`, `@gym/types`, `@gym/validation`, `@gym/localization`, `@gym/api-client`, `@gym/ui`, `@gym/database`).
- **M1-B (Docker & Infra):** `docker-compose.yml` (PostgreSQL 16-alpine, Redis 7-alpine on host port `6380`, SeaweedFS S3 `chrislusf/seaweedfs:latest` on port `9000` — replacing deprecated public `minio/minio` Hub image), `01-roles.sh` (separate `gym_migrator` and `gym_app` with `NOBYPASSRLS`), `.env.example`, `init-local-env.ps1`. All 3 containers verified `healthy`.
- **M1-C (NestJS API):** `apps/api` with Zod env validation, Helmet, CORS allowlist, `1mb` request size limits, `ThrottlerGuard`, `AllExceptionsFilter`, `CorrelationAndEnvelopeInterceptor`, Pino redaction, Swagger (`/api/docs`), `/api/v1/health/live` & `/api/v1/health/ready`, and 13 empty domain module boundaries.
- **M1-D (Database & RLS):** Prisma schema (`gyms`, `tenant_isolation_probes`, `audit_logs`), initial RLS migration (`20261215000001_m1_rls_foundation` applied to live PostgreSQL), RFC 9562 `generateUuidV7()`, `runWithTenantContext()`, and real PostgreSQL RLS integration test suite (`4/4` passed).
- **M1-E (Redis, Worker, WebSockets):** Centralized `RedisService` (live `PING: PONG` verified), `apps/worker` BullMQ worker (live `infra-smoke` job verified) with tenant-payload validation & DLQ retention (`removeOnFail: false`), `RealtimeGateway` with explicit origin allowlist & no unrestricted broadcast.
- **M1-F (Storage, Security, Observability, UI):** `S3StorageService` (private-by-default ACL, MIME/extension/size/quarantine-prefix validation, presigned URLs), `EnvSecretsService`, `LoggingErrorMonitor`, and 3 Next.js App Router shells (`member-pwa`, `trainer-portal`, `admin`) with Light/Dark tokens and `en`/`te` localization.
- **M1-G (CI/CD & Verification):** `.github/workflows/ci.yml` with PostgreSQL/Redis services, frozen-lockfile install, format, lint, typecheck, build, Prisma validate/migrate, RLS integration tests, and `pnpm audit`.
