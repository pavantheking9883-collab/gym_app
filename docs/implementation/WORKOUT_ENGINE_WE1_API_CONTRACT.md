# Workout Engine WE-1 — API Contract & Permission Matrix

**Status:** `WE-1 PLANNING REMEDIATION COMPLETE — FINAL INDEPENDENT VERIFICATION REQUIRED — IMPLEMENTATION NOT AUTHORIZED`  
**Date:** `2026-12-19`  
**Global Prefix & Versioning:** `/api/v1/workouts/...`  
**Mandatory Guards:** `JwtAuthGuard`, `MfaGuard`, `@RequiredAuthLevel('FULL')`, `PermissionsGuard`

---

## 1. Permission Matrix (Preserves WE-0 Approved RBAC)

| Endpoint                                                     | `SUPER_ADMIN` | `GYM_OWNER`          | `GYM_ADMIN`          | `TRAINER`            | `STAFF` | `MEMBER`                           | Required Permission                   |
| ------------------------------------------------------------ | ------------- | -------------------- | -------------------- | -------------------- | ------- | ---------------------------------- | ------------------------------------- |
| `POST /api/v1/workouts/exercises`                            | 403           | Allow (`DRAFT`)      | 403                  | Allow (`DRAFT`)      | 403     | 403                                | `workout:assign`                      |
| `PATCH /api/v1/workouts/exercises/:id`                       | 403           | Allow (`DRAFT` only) | 403                  | Allow (`DRAFT` only) | 403     | 403                                | `workout:assign`                      |
| `POST /api/v1/workouts/exercises/:id/clone`                  | 403           | Allow                | 403                  | Allow                | 403     | 403                                | `workout:assign`                      |
| `POST /api/v1/workouts/exercises/:id/publish`                | 403           | Allow                | 403                  | Allow                | 403     | 403                                | `workout:assign`                      |
| `POST /api/v1/workouts/exercises/:id/archive`                | 403           | Allow                | 403                  | Allow                | 403     | 403                                | `workout:assign`                      |
| `POST /api/v1/workouts/exercises/:id/video-upload-url`       | 403           | Allow (`DRAFT` only) | 403                  | Allow (`DRAFT` only) | 403     | 403                                | `workout:assign`                      |
| `POST /api/v1/workouts/exercises/:id/media/:mediaId/confirm` | 403           | Allow (`DRAFT` only) | 403                  | Allow (`DRAFT` only) | 403     | 403                                | `workout:assign`                      |
| `GET /api/v1/workouts/exercises`                             | 403           | Allow (all gym)      | Allow (all gym)      | Allow (all gym)      | 403     | Allow (`PUBLISHED` only)           | `workout:read` or `workout:read_self` |
| `GET /api/v1/workouts/exercises/:id`                         | 403           | Allow (all gym)      | Allow (all gym)      | Allow (all gym)      | 403     | Allow (`PUBLISHED` only)           | `workout:read` or `workout:read_self` |
| `GET /api/v1/workouts/exercises/:id/video-url`               | 403           | Allow                | Allow (`READY` only) | Allow                | 403     | Allow (`PUBLISHED` + `READY` only) | `workout:read` or `workout:read_self` |

> `gymId` and `actorUserId` are **always** derived from the verified JWT/tenant context — never from request body, query, or params.

---

## 2. Endpoint Contracts & Zod Validation (`@gym/validation`)

### A. `POST /api/v1/workouts/exercises`

- **Request Body (`createExerciseSchema`, `.strict()`):** `name` (`1..150`), `description` (`<=4000`, nullable), `mode` (`STRENGTH` | `RECOVERY`), `primaryMuscleGroup` (`1..80`), `secondaryMuscleGroups` (`<=20`), `equipment` (`<=20`), `difficulty` (`BEGINNER` | `INTERMEDIATE` | `ADVANCED`), `instructions` (`1..30` steps), `postureGuidance`, `commonMistakes`, `safetyInstructions`, `alternativeExerciseIds` (`uuid[]`, verified same-gym & non-self).
- **Response (`201 Created`):** `ExerciseDto` with `status: 'DRAFT'`.
- **Audit:** `WORKOUT_EXERCISE_CREATED` inside `runWithTenantContext`.

### B. `PATCH /api/v1/workouts/exercises/:id`

- **Params:** `id` (`ParseUUIDPipe`)
- **Request Body (`updateExerciseSchema`, `.strict()`):** Partial subset of `createExerciseSchema` (`status` forbidden).
- **Immutability (`WE1-PLAN-MED-01`):** Only `DRAFT` exercises may be updated. `PUBLISHED` and `ARCHIVED` exercises return `409 Conflict` (enforced both in service and PostgreSQL trigger).
- **Audit:** `WORKOUT_EXERCISE_UPDATED`.

### C. `POST /api/v1/workouts/exercises/:id/clone`

- **Behavior:** Creates a new `DRAFT` exercise with a new UUIDv7 `id`, copying the source exercise's metadata/content from `PUBLISHED` or `ARCHIVED` source within the same `gymId`. Does **not** mutate the source exercise or existing `WorkoutPlanExercise` references.
- **Audit:** `WORKOUT_EXERCISE_CLONED`.

### D. `POST /api/v1/workouts/exercises/:id/publish` & `POST /api/v1/workouts/exercises/:id/archive`

- **Publish:** Transitions `DRAFT -> PUBLISHED` (`409` if `PUBLISHED` or `ARCHIVED`). Writes `WORKOUT_EXERCISE_PUBLISHED`.
- **Archive:** Transitions `DRAFT | PUBLISHED -> ARCHIVED` (`409` if already `ARCHIVED`). Writes `WORKOUT_EXERCISE_ARCHIVED`.

### E. `GET /api/v1/workouts/exercises` & `GET /api/v1/workouts/exercises/:id`

- **List Query (`listExercisesQuerySchema`, `.strict()`):** `search`, `mode`, `primaryMuscleGroup`, `equipment`, `difficulty`, `status` (`DRAFT` | `PUBLISHED` | `ARCHIVED` — `MEMBER` always forced to `PUBLISHED`), `page` (`>=1`), `pageSize` (`1..50`).
- **Detail (`:id`):** `MEMBER` receives `404` for `DRAFT` or `ARCHIVED` exercises; `MEMBER` media list includes `READY` items only; raw `storageKey` and permanent URLs are never returned.

### F. `POST /api/v1/workouts/exercises/:id/video-upload-url`

- **Request Body (`createExerciseVideoUploadSchema`, `.strict()`):** `filename` (`.mp4`), `mimeType` (`'video/mp4'`), `sizeBytes` (`1..104857600`).
- **Rules:** Exercise must be `DRAFT` in tenant (`409` if `PUBLISHED`/`ARCHIVED`). Server derives `quarantine/${gymId}/exercises/${exerciseId}/${mediaId}.mp4`.
- **Response (`201 Created`):** `{ mediaId, uploadUrl, expiresInSeconds: 300 }`.

### G. `POST /api/v1/workouts/exercises/:id/media/:mediaId/confirm` (`WE1-PLAN-LOW-01`, `WE1-VERIF-LOW-01`)

- **Behavior:**
  1. Inside `runWithTenantContext`, locks `ExerciseMedia` by `(gymId, exerciseId, mediaId)` and verifies parent exercise is `DRAFT` (matching DB `exercise_media` trigger) and media is `QUARANTINED` (returns `409` if already `READY` or `ARCHIVED`, preventing duplicate promotion).
  2. Calls `S3StorageService.headObject(quarantineKey)` to verify object existence, `1 <= ContentLength <= 104857600`, and `ContentType === 'video/mp4'`.
  3. Calls `S3StorageService.copyObject(quarantineKey, finalKey)` where `finalKey = media/${gymId}/exercises/${exerciseId}/${mediaId}.mp4` (`ACL: 'private'`).
  4. Atomically updates PostgreSQL row: `storageKey = finalKey`, `status = 'READY'`, and writes `WORKOUT_EXERCISE_MEDIA_READY` audit log.
  5. Best-effort deletes `quarantineKey` after DB commit. If `HeadObject`, `CopyObject`, or DB commit fails, `ExerciseMedia.status` stays `QUARANTINED` (retry-safe) and never exposes `READY`.

### H. `GET /api/v1/workouts/exercises/:id/video-url` (`WE1-PLAN-LOW-01`)

- **Query:** `mediaId` (`ParseUUIDPipe`, optional), `ttlSeconds` (`30..600`, default `180`).
- **Contract (`WorkoutMediaStorageService.createExerciseVideoDownloadUrl(gymId, exerciseId, mediaId, expiresInSec)`):**
  - Scopes lookup strictly by `(gymId, exerciseId, mediaId)` (`404` if media belongs to a different exercise or gym).
  - Verifies `storageKey` prefix matches `media/${gymId}/exercises/${exerciseId}/` (or `quarantine/${gymId}/exercises/${exerciseId}/` only for `workout:assign`).
  - `MEMBER` (`workout:read_self`): requires `exercise.status === 'PUBLISHED'` AND `media.status === 'READY'`.
  - `GYM_ADMIN` (`workout:read` without `workout:assign`): requires `media.status === 'READY'`.
