# Comprehensive Testing Strategy

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review  
_(Note: No tests have been executed in Stage 0 as no implementation exists yet.)_

---

## 1. Test Pyramid & Coverage Scope

| Test Layer                            | Tooling                                                          | Scope & Focus                                                                                                                                                                                     |
| :------------------------------------ | :--------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Unit Tests**                        | Vitest / Jest                                                    | Domain logic: progressive overload, macro calculations, QR token HMAC signing/expiry, Zod schemas, `en`/`te` localization completeness.                                                           |
| **Integration & API Tests**           | Supertest + NestJS Testing + Testcontainers (PostgreSQL + Redis) | All REST endpoints, DTO validation, BullMQ job enqueueing, idempotency keys.                                                                                                                      |
| **Database & RLS Tests**              | Prisma + raw SQL in Testcontainers                               | Constraints, migrations, **Tenant Isolation (Gym A cannot read/write Gym B even bypassing app layer)**, immutable `audit_logs`.                                                                   |
| **Security & AuthZ Tests**            | Supertest                                                        | RBAC matrix across all 6 roles, **Trainer assignment isolation**, **QR replay & expired token rejection**, **Payment webhook HMAC tampering & duplicate webhook idempotency**, OTP rate limiting. |
| **Responsive & Mobile Browser Tests** | Playwright (Device Emulation)                                    | **Separate test suites** for Mobile (`360x800`, `390x844`) and Desktop (`1280x800`, `1440x900`) — verifying zero horizontal overflow, bottom nav, and desktop tables.                             |
| **PWA & Offline Tests**               | Playwright + Service Worker inspection                           | Manifest validity, installability criteria, offline active-workout viewing, IndexedDB set-logging queue & reconnect sync, Web Push subscription flow.                                             |
| **Accessibility Tests**               | `@axe-core/playwright`                                           | WCAG 2.1 AA automated checks on `en` and `te` views, keyboard-only navigation on Admin/Trainer portals.                                                                                           |
| **Performance & Load Tests**          | k6                                                               | QR check-in burst (100 concurrent morning scans `< 300ms` p95), API p95 `< 250ms`.                                                                                                                |
| **Backup Restoration Tests**          | Shell/CI job (Staging)                                           | Quarterly `pg_restore` / PITR drill verifying row counts and checksums.                                                                                                                           |

---

## 2. Module Acceptance Criteria Gate

Every milestone (M1–M15) must pass:

1. `100%` pass rate on unit, integration, and RBAC/tenant-isolation tests for that module.
2. Zero `axe-core` critical/serious accessibility violations.
3. Visual & functional verification in both `en` and `te` locales across Light & Dark modes.
4. Mobile (`360px`) and Desktop (`1280px`) Playwright E2E happy-path + error-path checks.
