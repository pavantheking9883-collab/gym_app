# Workout Engine WE-0 — Independent Security & Implementation Audit Report

**Audit Date:** `2026-12-19`  
**Audit Mode:** STRICTLY READ-ONLY  
**Executive Verdict:** **`CONDITIONAL PASS`** _(zero `CRITICAL` or `HIGH` findings; 1 `MEDIUM`, 1 `LOW`, and 2 `INFO` observations documented; awaiting owner acceptance / remediation decision)_

---

## 1. Audit Scope & Exact Files Inspected

- `packages/database/prisma/schema.prisma` (8 workout enums, 9 tenant-scoped models)
- `packages/database/prisma/migrations/20261219000001_we0_workout_foundation/migration.sql`
- `packages/database/src/we0-workout-foundation.integration.spec.ts`
- `packages/types/src/index.ts` (`PermissionKey`, `ROLE_PERMISSION_MATRIX`)
- `apps/api/src/infra/storage.service.ts` (`S3StorageService`, `MEDIA_STORAGE_PROVIDER_TOKEN`)
- `apps/api/src/modules/domain-boundaries.module.ts` (`WorkoutModule`)
- `apps/api/src/modules/workouts/workout-storage.service.ts` (`WorkoutMediaStorageService`)
- `apps/api/src/modules/workouts/workout-storage.service.spec.ts`

---

## 2. Database & Migration Findings

- **Forward-Only Migration:** `20261219000001_we0_workout_foundation/migration.sql` is purely additive (8 enums, 9 tables, constraints, RLS policies, grants, `workout:write_self` seed) with zero destructive changes to existing M1/M2 tables or records.
- **Composite Foreign Keys & CHECK Constraints:** All 9 tables carry `gym_id` (`NOT NULL`), composite `UNIQUE (gym_id, id)`, composite tenant FKs, `ON DELETE RESTRICT` on historical references (`exercises`, `member_profiles`, `trainer_profiles`, `workout_plans`, `workout_sessions`), and CHECK constraints (`file_size > 0 AND file_size <= 104857600`, `mime_type = 'video/mp4'`, `storage_key` tenant prefixes, non-negative sets/reps/weights/rest).

---

## 3. RLS & Tenant-Isolation Findings

- Verified against live PostgreSQL (`task-3588`):
  - All 9 workout tables have `ENABLE ROW LEVEL SECURITY` (`relrowsecurity = true`) and `FORCE ROW LEVEL SECURITY` (`relforcerowsecurity = true`).
  - `gym_app` retains `NOBYPASSRLS` (`rolbypassrls = false`).
  - Every policy enforces `"gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid`.
  - Cross-tenant `SELECT` returns `0` rows, missing tenant context returns `[]` on `SELECT` and rejects `INSERT`, and cross-gym FKs are rejected by PostgreSQL.

---

## 4. Historical Integrity Findings (`WE0-MED-01`)

- `ON DELETE RESTRICT` FKs and omitted `DELETE` grants on `exercises`, `exercise_media`, `workout_plans`, `member_workout_assignments`, `workout_sessions`, `workout_set_logs`, and `member_personal_records` prevent `gym_app` from deleting historical records.
- **Gap Identified (`WE0-MED-01`):** `gym_app` has `UPDATE` on `workout_plans` and `member_workout_assignments`, plus `UPDATE` and `DELETE` on `workout_plan_days` and `workout_plan_exercises`, with **no** PostgreSQL `BEFORE UPDATE` / `BEFORE DELETE` trigger blocking modifications to `PUBLISHED` plans/days/exercises or changes to `member_workout_assignments.plan_snapshot` / `assigned_plan_version`. Historical immutability of published plans and snapshots is currently assumed for `WE-2`/`WE-3` application logic rather than enforced at the database layer.

---

## 5. Idempotency & Constraint Findings

- `workout_sessions` enforces a non-null `idempotency_key VARCHAR(128) NOT NULL` with `UNIQUE (gym_id, member_id, idempotency_key)`.
- Verified in live PostgreSQL that duplicate `(gym_id, member_id, idempotency_key)` inserts fail with unique constraint violation.
- `workout_set_logs` (`UNIQUE (gym_id, workout_session_id, exercise_id, set_number)`) and `member_personal_records` (`UNIQUE (gym_id, member_id, exercise_id, record_type)`) enforce composite tenant FKs.

---

## 6. RBAC Findings

Verified in `packages/types/src/index.ts` and live PostgreSQL `permissions` / `role_permissions`:

| Role          | Verified Workout Permissions                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN` | None                                                                                                      |
| `GYM_OWNER`   | `workout:read`, `workout:assign`                                                                          |
| `GYM_ADMIN`   | `workout:read`                                                                                            |
| `TRAINER`     | `workout:read`, `workout:assign` _(trainer-assigned member scoping to be enforced in WE-3/WE-4 services)_ |
| `STAFF`       | None                                                                                                      |
| `MEMBER`      | `workout:read_self`, `workout:write_self` _(self-only scoping to be enforced in WE-4 services)_           |

Unrelated existing permissions were not altered.

---

## 7. Storage Security Findings (`WE0-LOW-01`, `WE0-INFO-01`, `WE0-INFO-02`)

- `WorkoutMediaStorageService` derives `quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` server-side (ignoring client keys), verifies active exercise ownership inside `runWithTenantContext`, enforces `video/mp4`, `.mp4`, and `1B–100MB`, issues `300s` presigned PUT URLs, and clamps presigned GET URLs to `30s–600s` (`180s` default) after verifying tenant ownership and `status !== 'ARCHIVED'`.
- `S3StorageService` lazy-initializes `S3Client` and `bucket` in `getClientAndBucket()` so unconfigured dev/test boots succeed while storage invocations fail closed via `ConfigService.getOrThrow`.
- **Minor Consistency Gap (`WE0-LOW-01`):** `ExerciseMedia` (`QUARANTINED`) is persisted before `createPresignedUploadUrl` is invoked; if presigning throws, an orphaned DB row remains.
- **Limitation (`WE0-INFO-02`):** Remote S3/R2 upload/download round-trip was not executed (mocked `MediaStorageProvider` unit tests only).

---

## 8. Regression & Test Evidence (`task-3588`, Exit Code `0`)

- `@gym/database test` (`src/index.spec.ts`): **PASS** (`1 file, 1/1 passed`)
- `@gym/database test:integration` (`m2b1-auth-foundation`, `rls-isolation`, `m2a-schema-rls`): **PASS** (`3 files, 19/19 passed` against live PostgreSQL)
- `we0-workout-foundation.integration.spec.ts`: **PASS** (`1 file, 5/5 passed` against live PostgreSQL)
- `@gym/api` storage & RBAC tests (`storage.service.spec.ts` + `workout-storage.service.spec.ts`): **PASS** (`2 files, 7/7 passed`, mocked S3)

---

## 9. All Findings & Remediation Summary

| ID            | Severity   | Location                                                                                                                                                        | Impact & Remediation                                                                                                                                                                                                                                                                                                                                                            | Blocks WE-0 Acceptance?                                                                            |
| ------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `WE0-MED-01`  | **MEDIUM** | [migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000001_we0_workout_foundation/migration.sql#L252-L258) | `gym_app` can `UPDATE` `PUBLISHED` `workout_plans` / `plan_snapshot` and `DELETE` `workout_plan_days`/`workout_plan_exercises` regardless of parent `status`. Add a forward-only PostgreSQL immutability trigger blocking mutations on `PUBLISHED` plans/days/exercises and `plan_snapshot`/`assigned_plan_version` (before `WE-2`/`WE-3`, or via targeted `WE-0` remediation). | Non-blocking for `WE-0` schema foundation; **blocking** before `WE-2`/`WE-3` unless remediated now |
| `WE0-LOW-01`  | **LOW**    | [workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts#L50-L80)                     | `ExerciseMedia` row is committed before `createPresignedUploadUrl`; failure leaves an orphaned `QUARANTINED` row. Wrap or compensate on failure in `WE-1`.                                                                                                                                                                                                                      | No                                                                                                 |
| `WE0-INFO-01` | **INFO**   | [workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts#L101)                        | `createExerciseVideoDownloadUrl` allows `QUARANTINED` status; `WE-1`/`WE-4` must restrict `MEMBER` playback to `status === 'READY'`.                                                                                                                                                                                                                                            | No                                                                                                 |
| `WE0-INFO-02` | **INFO**   | [workout-storage.service.spec.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.spec.ts)                   | Remote S3/R2 bucket upload/download round-trip not executed in this environment.                                                                                                                                                                                                                                                                                                | No                                                                                                 |

---

## 10. Acceptance Recommendation

**`CONDITIONAL PASS` — Owner acceptance decision pending.** The `WE-0` schema, composite tenant FKs, `ENABLE`/`FORCE` RLS policies, idempotency constraints, `workout:write_self` RBAC seed, and `S3StorageService` wiring are verified and sound; the owner may either accept `WE-0` conditionally (requiring `WE0-MED-01` DB immutability triggers before `WE-2`/`WE-3`) or authorize immediate `WE0-MED-01` remediation.
