# Local Development Setup

## Prerequisites

- Node.js `>= 24.7.0` (verified on `v24.15.0`)
- pnpm `>= 10.0.0` (verified on `10.34.9`)
- Docker Desktop (with Linux containers / WSL2 running)

## Startup Commands

1. Generate local `.env` (never committed):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\infrastructure\scripts\init-local-env.ps1
   ```
2. Start local infrastructure (PostgreSQL 16, Redis 7, MinIO):
   ```powershell
   docker compose up -d
   docker compose ps
   ```
3. Install dependencies & run database migration:
   ```powershell
   pnpm install
   pnpm --filter @gym/database prisma:migrate:deploy
   ```
4. Start development servers:
   ```powershell
   pnpm dev
   ```

## Local OTP Testing (`MockOtpProvider`)

- Local development and automated tests use `OTP_PROVIDER_MODE=mock` (`MockOtpProvider`), which is **blocked in production**.
- `MockOtpProvider` never sends real SMS and never logs OTP codes; automated tests capture `OtpSendRequest.code` in-memory via a test wrapper (`apps/api/src/modules/identity/otp/otp-auth.integration.spec.ts`).
- Run live PostgreSQL & Redis integration tests:
  ```powershell
  pnpm --filter @gym/database test:integration
  pnpm --filter @gym/api test:integration
  ```

## Shutdown Commands

```powershell
docker compose down
```

_(Use `docker compose down -v` only when intentionally wiping local volumes.)_
