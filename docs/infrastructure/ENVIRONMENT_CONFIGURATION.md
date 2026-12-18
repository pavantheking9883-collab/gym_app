# Environment Configuration

All environment variables are documented in `.env.example` (containing zero real secrets) and validated at startup using Zod:

- `apps/api/src/config/env.validation.ts` (`validateApiEnv`)
- `apps/worker/src/env.ts` (`validateWorkerEnv`)

Invalid or missing required variables (`DATABASE_URL`, `REDIS_PASSWORD`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`) cause immediate fail-fast termination before binding network ports.

## Key Variable Groups

- **PostgreSQL:** `DATABASE_URL` (least-privilege `gym_app` role), `DIRECT_MIGRATION_URL` (privileged `gym_migrator` role).
- **Redis:** `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`.
- **Object Storage:** `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_FORCE_PATH_STYLE`.
- **Security:** `CORS_ALLOWED_ORIGINS`, `WS_ALLOWED_ORIGINS`, `RATE_LIMIT_TTL_SEC`, `RATE_LIMIT_MAX`.
