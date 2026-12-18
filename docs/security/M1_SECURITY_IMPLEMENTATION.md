# M1 Security Implementation

## Implemented Controls

1. **HTTP Hardening (`apps/api/src/main.ts`):** `helmet()`, `express.json({ limit: '1mb' })`, explicit `CORS_ALLOWED_ORIGINS` allowlist, global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, `ThrottlerGuard`.
2. **Log Redaction (`pino-logger.config.ts`):** Redacts `authorization`, `cookie`, `password`, `otp`, `refreshToken`, `token`, `secret`.
3. **Safe Error Responses (`AllExceptionsFilter`):** Standardized `ApiErrorResponse` with `requestId`; omits stack traces.
4. **WebSocket Origin Validation (`RealtimeGateway`):** Rejects missing or non-allowlisted `Origin` headers on connection; no unrestricted broadcast.
5. **Object Storage (`S3StorageService`):** `ACL: 'private'`, MIME + extension + 100MB size validation, mandatory `quarantine/{gymId}/` prefix, short-lived signed GET URLs (30–600s). Malware scanning hook documented for M6/M13 before promoting objects out of `quarantine/`.
6. **PostgreSQL RLS (`migration.sql`):** `FORCE ROW LEVEL SECURITY`, `gym_app` with `NOBYPASSRLS`, transaction-scoped `set_config('app.current_gym_id', ..., true)`. Verified live against PostgreSQL 16 (`4/4` integration tests passed).

## Dependency Audit Findings (`pnpm audit --audit-level=high`)

- Initial audit surfaced 17 advisories (2 critical). Applied `pnpm.overrides` (`postcss >=8.5.18`, `effect ^3.22.1`, `tinypool >=2.1.2`) and upgraded `zod` to `^4.6.6` (`4.6.7`).
- Remaining: **0 critical, 1 high, 8 moderate** (`deepmerge-ts <8.0.0` inside CLI-only `@prisma/config@6.19.3`, not exposed to untrusted runtime input).
