# Gym Management & Fitness Platform

**Current Milestone:** M1 — Infrastructure & Security Foundation

## Monorepo Structure

- `apps/member-pwa` — Mobile-first Member PWA (Next.js App Router)
- `apps/trainer-portal` — Desktop/tablet Trainer Portal (Next.js App Router)
- `apps/admin` — Desktop-first Admin Dashboard (Next.js App Router)
- `apps/api` — NestJS Modular Monolith API + WebSocket Gateway
- `apps/worker` — BullMQ Background Worker
- `packages/*` — Shared config, types, validation, localization (`en`/`te`), UI design system, API client, and Prisma database foundation

## Quick Commands

- `pnpm install` — Install workspace dependencies
- `pnpm build` — Build all packages and apps
- `pnpm lint` — Lint all workspaces
- `pnpm typecheck` — Typecheck all workspaces
- `pnpm test` — Run unit & integration tests
- `pnpm format:check` — Verify Prettier formatting

See [docs/README.md](./docs/README.md) for full architecture and M1 operational guides.
