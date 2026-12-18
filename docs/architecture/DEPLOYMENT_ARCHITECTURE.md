# Deployment Architecture

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. Environments

1. **Local Development:** Docker Compose (`postgres:16`, `redis:7`, `minio` S3-compatible local storage, `apps/api`, `apps/worker`, `apps/member-pwa`, `apps/trainer-portal`, `apps/admin`).
2. **Staging:** Mirrors production topology; uses sandbox payment/OTP keys; automated deploy on merge to `main` after CI passes.
3. **Production:** Recommended region **India (`ap-south-1` Mumbai)** for low latency to Indian gym users and data residency alignment.

---

## 2. Production Topology

- **Edge:** Cloudflare or AWS CloudFront (TLS 1.3, DDoS protection, WAF, CDN for static assets & media).
- **Compute:** Containerized services (`member-pwa`, `trainer-portal`, `admin`, `api`, `worker`) running behind a reverse proxy / load balancer with zero-downtime rolling deployments and `/healthz` + `/readyz` probes.
- **Database:** Managed PostgreSQL 16+ with automated daily snapshots, Point-in-Time Recovery (PITR), and encrypted-at-rest volumes.
- **Cache/Queue:** Managed Redis 7+ with AOF persistence for BullMQ job durability.
- **Storage:** S3 bucket (private by default, CORS restricted, server-side encryption SSE-S3/KMS).

---

## 3. CI/CD Pipeline (GitHub Actions)

1. **PR Checks:** `pnpm lint` -> `pnpm typecheck` -> `pnpm test` (unit + integration) -> Prisma schema drift check -> Docker build dry-run.
2. **Release / Staging:** Build & push versioned Docker images -> Run `prisma migrate deploy` (with pre-migration DB snapshot) -> Rolling deploy -> Smoke tests.
3. **Production:** Manual approval gate -> Same immutable container images promoted from Staging.

---

## 4. Secrets, Backup & Recovery

- **Secrets Management:** Never committed to Git. Stored in cloud Secrets Manager / GitHub Encrypted Secrets and injected at runtime.
- **Backup & Restore Policy:**
  - Daily automated PostgreSQL backups retained for 30 days; WAL archiving for PITR (RPO `< 5 minutes`, RTO `< 1 hour`).
  - Quarterly **automated backup restoration drill** in an isolated environment to verify backup integrity.
