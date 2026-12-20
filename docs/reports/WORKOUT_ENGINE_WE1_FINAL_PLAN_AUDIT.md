# Workout Engine WE-1 — Final Independent Plan Audit Report

**Audit Date:** `2026-12-19`  
**Audit Mode:** STRICTLY READ-ONLY  
**Executive Verdict:** **`CONDITIONAL PASS`** _(zero `CRITICAL` or `HIGH` findings; 1 `MEDIUM` specification ambiguity requiring clarification before `WE-1` authorization, 2 `LOW` implementation-detail refinements, and 1 `INFO` note)_  
**Authorization State:** **`WE-1 IMPLEMENTATION NOT AUTHORIZED`**

---

## 1. Audited Documents & Inspected Repository Sources

- **WE-1 Planning Documents:**
  - [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md)
  - [WORKOUT_ENGINE_WE1_API_CONTRACT.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_API_CONTRACT.md)
  - [WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md)
  - [WORKOUT_ENGINE_WE1_READINESS_ASSESSMENT.md](file:///c:/Users/Administrator/Downloads/GYM/docs/reports/WORKOUT_ENGINE_WE1_READINESS_ASSESSMENT.md)
  - [WORKOUT_ENGINE_IMPLEMENTATION_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_IMPLEMENTATION_PLAN.md)
- **WE-0 Baseline & Repository Code:**
  - [WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE0_ACCEPTANCE_RECORD.md)
  - [WORKOUT_ENGINE_WE0_FINAL_INDEPENDENT_AUDIT.md](file:///c:/Users/Administrator/Downloads/GYM/docs/reports/WORKOUT_ENGINE_WE0_FINAL_INDEPENDENT_AUDIT.md)
  - [schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma#L222-L236), [schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma#L850-L938)
  - [20261219000001_we0_workout_foundation/migration.sql](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/migrations/20261219000001_we0_workout_foundation/migration.sql)
  - [storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/infra/storage.service.ts)
  - [workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts)
  - [packages/types/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/types/src/index.ts)
  - [packages/ui/src/index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/ui/src/index.ts)

---

## 2. Verified Repository Facts & Cross-Document Consistency

- **Cross-Document Consistency:** All four WE-1 documents and `WORKOUT_ENGINE_IMPLEMENTATION_PLAN.md` consistently record `WE-0: ACCEPTED` (`2026-12-19`), `WE-1: PLANNING COMPLETE`, and `WE-1 implementation: NOT AUTHORIZED`.
- **RBAC Alignment:** Proposed permissions (`workout:assign`, `workout:read`, `workout:read_self`) match `ROLE_PERMISSION_MATRIX` in `packages/types/src/index.ts` and live PostgreSQL `role_permissions`.
- **Guards & Tenant Isolation:** Proposed controller design (`JwtAuthGuard`, `MfaGuard`, `@RequiredAuthLevel('FULL')`, `PermissionsGuard`, `ZodValidationPipe`, `runWithTenantContext`) matches existing `MembersAdminController` conventions.
- **Audit Logging:** `AuditLog.action` in `schema.prisma#L226` is `String @db.VarChar(120)` — no `AuditAction` enum migration is required for `WORKOUT_EXERCISE_*` events.
- **UI Honesty:** Planning documents accurately record that `PortraitExerciseVideoPlayer` and `/app/trainer/exercises` do **not** yet exist and that remote S3/R2 bucket testing (`WE0-INFO-02`) has **not** yet been executed.
- **Read-Only Repo Check:** `pnpm format:check` passed (exit code `0`); no source code, schema, migrations, or DB records were modified.

---

## 3. Audit Findings

### `WE1-PLAN-MED-01` — Ambiguous Published-Exercise Mutability Policy (MEDIUM — Clarify Before WE-1 Authorization)

- **Reference:** [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md) Section 3.1 vs [schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma#L886-L917)
- **Technical Explanation:** Section 3.1 states _"Edits to published exercises update metadata carefully or require archive + clone if referenced by published plans"_. In `schema.prisma`, `WorkoutPlanExercise` references `Exercise` via `(gymId, exerciseId)` without duplicating exercise instructions/safety text (snapshots are only frozen at assignment time in `MemberWorkoutAssignment.planSnapshot`). Allowing unrestricted in-place edits to `PUBLISHED` exercise names/instructions/safety precautions would retroactively alter existing `PUBLISHED` `WorkoutPlan` definitions.
- **Impact:** Ambiguity can lead to accidental historical plan mutation or inconsistent `PATCH /api/v1/workouts/exercises/:id` validation.
- **Required Remediation:** Choose and document one explicit rule before authorizing WE-1: either block in-place `PATCH` on `PUBLISHED` exercises (requiring archive + clone) or restrict `PATCH` on `PUBLISHED` exercises to non-breaking metadata once referenced.
- **Blocks WE-1 Authorization:** Yes (policy decision required before coding `PATCH /api/v1/workouts/exercises/:id`).

### `WE1-PLAN-LOW-01` — Media Promotion `storageKey` Update & `exerciseId` Download Scoping (LOW — Non-Blocking)

- **Reference:** [WORKOUT_ENGINE_WE1_API_CONTRACT.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_API_CONTRACT.md) Sections 2G & 2H vs [workout-storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/modules/workouts/workout-storage.service.ts#L124-L150) & [storage.service.ts](file:///c:/Users/Administrator/Downloads/GYM/apps/api/src/infra/storage.service.ts)
- **Technical Explanation:**
  1. `confirm` promotes the S3 object from `quarantine/${gymId}/...` to `media/${gymId}/...`, which also requires updating `ExerciseMedia.storageKey` in PostgreSQL (and handling S3 `CopyObject` + `HeadObject` size/MIME verification idempotently).
  2. Existing `WorkoutMediaStorageService.createExerciseVideoDownloadUrl(gymId, mediaId, expiresInSec)` queries by `{ gymId_id: { gymId, id: mediaId } }` without verifying `exerciseId`, so the `:id` route parameter in `GET /api/v1/workouts/exercises/:id/video-url` must also be checked against `media.exerciseId`.
- **Required Remediation:** Add `storageKey` DB update on `confirm`, `HeadObjectCommand`/`CopyObjectCommand` in `S3StorageService`, and `(gymId, exerciseId, mediaId)` scoping in `createExerciseVideoDownloadUrl` during `WE-1B`.
- **Blocks WE-1 Authorization:** No.

### `WE1-PLAN-LOW-02` — `ExerciseStatus` `ACTIVE` Deprecation/Migration Handling (LOW — Non-Blocking)

- **Reference:** [WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_EXERCISE_LIBRARY_PLAN.md) Section 2.1 vs [schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma#L850-L905)
- **Technical Explanation:** `ExerciseStatus` currently defines `ACTIVE` and `ARCHIVED` (`@default(ACTIVE)`). Adding `DRAFT` and `PUBLISHED` in PostgreSQL (`ALTER TYPE ... ADD VALUE`) requires updating `@default(DRAFT)` and explicitly handling/migrating `ACTIVE` so API queries and Zod schemas do not leave an unreachable legacy status.
- **Required Remediation:** Specify exact `ACTIVE -> PUBLISHED` backfill and `@default(DRAFT)` update in the `WE-1A` migration.
- **Blocks WE-1 Authorization:** No.

### `WE1-PLAN-INFO-01` — Staging S3/R2 Round-Trip Gate Retained (INFO)

- **Reference:** [WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md](file:///c:/Users/Administrator/Downloads/GYM/docs/implementation/WORKOUT_ENGINE_WE1_SECURITY_TEST_PLAN.md) Section 3
- **Note:** Correctly retains `WE0-INFO-02` as a mandatory staging verification gate prior to `WE-1` acceptance.

---

## 4. Recommended WE-1 Implementation Gates

1. **Pre-Authorization Gate:** Resolve `WE1-PLAN-MED-01` (published exercise editability rule) and issue explicit owner authorization for `WE-1`.
2. **WE-1A Gate:** `ExerciseStatus` migration (`DRAFT`, `PUBLISHED`, `@default(DRAFT)`) + Zod schemas + DTOs.
3. **WE-1B Gate:** Exercise & Media APIs with `(gymId, exerciseId, mediaId)` scoping, `READY`-only `MEMBER` playback, `HeadObject`/`CopyObject` promotion, and `AuditLog` coverage.
4. **WE-1C & Audit Gate:** `PortraitExerciseVideoPlayer`, `/app/trainer/exercises`, EN/TE localization, staging S3/R2 round-trip, and independent read-only security audit before `WE-2`.
