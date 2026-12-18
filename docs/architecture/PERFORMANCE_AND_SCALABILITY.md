# Performance & Scalability Specification

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

---

## 1. Performance Targets (Initial & Multi-Gym Scale)

| Metric                                  | Target    | Measurement / Condition                 |
| :-------------------------------------- | :-------- | :-------------------------------------- |
| Member PWA First Contentful Paint (FCP) | `< 1.8s`  | Simulated 4G mobile (`390x844`)         |
| Member PWA Time to Interactive (TTI)    | `< 3.0s`  | Cached app shell `< 0.8s`               |
| Standard API Latency (p95)              | `< 250ms` | Authenticated REST endpoints            |
| **QR Attendance Verification (p95)**    | `< 300ms` | End-to-end scan submit to DB commit     |
| Admin Dashboard Table Render            | `< 500ms` | Server-paginated 50 rows                |
| Exercise Video Start Time               | `< 1.5s`  | CDN-cached MP4/HLS or YouTube embed     |
| Notification Queue Dispatch             | `< 5s`    | Enqueue to provider handoff (non-batch) |

---

## 2. Database & Query Optimization

- **Pagination:** Cursor-based pagination for infinite feeds (chat messages, workout history, audit logs); offset/limit with indexed `ORDER BY` for Admin data tables.
- **Indexing:** Composite indexes leading with `(gym_id, ...)` on all tenant-scoped tables (e.g., `(gym_id, member_id, created_at DESC)`).
- **Connection Pooling:** PgBouncer or Prisma connection pool tuned to container CPU/RAM limits.

---

## 3. Caching & Background Offloading

- **Redis Caching:**
  - Gym settings, membership plans, exercise library (`en`/`te`), and Indian/Telugu food catalogue cached with TTL + explicit invalidation on admin edit.
  - QR nonces and rate-limit counters stored exclusively in Redis for sub-millisecond checks.
- **BullMQ Offloading:** PDF report generation, bulk renewal reminders, and analytics rollups run in `apps/worker` so `apps/api` event loop stays unblocked.

---

## 4. Media Delivery & Graceful Degradation

- **CDN:** Exercise videos, thumbnails, and static assets served via CDN with `Cache-Control: public, max-age=31536000, immutable` (content-hashed keys) and short-lived signed URLs for private member PDFs/uploads.
- **Graceful Degradation:**
  - If Redis is temporarily degraded, QR verification falls back to PostgreSQL `qr_nonces` check or fails closed safely; non-critical caches bypass to DB.
  - If YouTube/Spotify external APIs fail, Member PWA displays fallback exercise instructions/images and offline workout logging continues uninterrupted.
