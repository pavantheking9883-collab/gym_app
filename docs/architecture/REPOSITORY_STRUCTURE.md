# Repository Structure Specification

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review  
**Tooling:** `pnpm` workspaces + `Turborepo`

---

## 1. Monorepo Layout

```text
gym-platform/
├── apps/
│   ├── member-pwa/          # Next.js Mobile-First Member PWA (360-430px primary)
│   ├── trainer-portal/      # Next.js Trainer Portal (Desktop/Tablet primary)
│   ├── admin/               # Next.js Admin Dashboard (Desktop-first)
│   ├── api/                 # NestJS Modular Monolith REST + WebSocket API
│   └── worker/              # NestJS/BullMQ Background Worker (Notifications, PDFs, Cron)
│
├── packages/
│   ├── database/            # Prisma schema, migrations, seeders, RLS SQL helpers
│   ├── types/               # Shared TypeScript interfaces, enums, DTO contracts
│   ├── validation/          # Shared Zod schemas (forms + API validation)
│   ├── api-client/          # Typed fetch/TanStack Query hooks generated from OpenAPI/contracts
│   ├── localization/        # English (en) & Telugu (te) dictionaries + formatting helpers
│   ├── ui/                  # Shared Design System (Tailwind preset, shadcn/ui components)
│   └── config/              # Shared ESLint, TypeScript (tsconfig), Prettier configs
│
├── infrastructure/
│   ├── docker/              # Dockerfiles (api, worker, web apps) & docker-compose.yml
│   ├── deployment/          # Staging/Prod manifests, reverse proxy (Nginx/Caddy), env templates
│   └── monitoring/          # Sentry, Prometheus/Grafana or log aggregation configs
│
└── docs/
    ├── architecture/        # System, ADRs, Tech Stack, Repo, PWA, Notifications, Perf, Deploy
    ├── product/             # PRD, Scope, Responsive UI/UX, Design System
    ├── security/            # AuthN/AuthZ, Threat Model
    ├── database/            # Database Design, ERD
    ├── api/                 # API Contracts
    ├── testing/             # Testing Strategy
    └── implementation/      # Implementation Roadmap, Risk Register, Stage 0 Report
```

---

## 2. Package Dependency Rules (Enforced via ESLint / Turborepo)

- `apps/*` may import from `packages/*`, **never** from another `apps/*`.
- `packages/ui` may import from `packages/localization` and `packages/types`, **never** from `packages/database`.
- `packages/database` is imported **only** by `apps/api` and `apps/worker` (never by frontend apps).
- `packages/validation` and `packages/types` are pure TypeScript with zero runtime Node/DOM dependencies so they run cleanly in browser, Edge, and Node.js.
