-- WE-0: Workout Engine Secure Foundation
-- Forward-only migration: Workout enums, 9 tenant-scoped tables, composite FKs,
-- CHECK constraints, ENABLE + FORCE ROW LEVEL SECURITY, gym_app grants, and workout:write_self RBAC seed.

CREATE TYPE "WorkoutMode" AS ENUM ('STRENGTH', 'RECOVERY');
CREATE TYPE "ExerciseDifficulty" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');
CREATE TYPE "ExerciseStatus" AS ENUM ('ACTIVE', 'ARCHIVED');
CREATE TYPE "WorkoutPlanStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "WorkoutAssignmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ENDED');
CREATE TYPE "WorkoutSessionStatus" AS ENUM ('IN_PROGRESS', 'PAUSED', 'COMPLETED', 'SKIPPED');
CREATE TYPE "ExerciseMediaStatus" AS ENUM ('QUARANTINED', 'READY', 'ARCHIVED');
CREATE TYPE "PersonalRecordType" AS ENUM ('MAX_WEIGHT', 'MAX_REPS', 'ESTIMATED_1RM');

CREATE TABLE "exercises" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "mode" "WorkoutMode" NOT NULL DEFAULT 'STRENGTH',
    "primary_muscle_group" VARCHAR(80) NOT NULL,
    "secondary_muscle_groups" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "equipment" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "difficulty" "ExerciseDifficulty" NOT NULL DEFAULT 'BEGINNER',
    "instructions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "posture_guidance" TEXT,
    "common_mistakes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "safety_instructions" TEXT,
    "alternative_exercises" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "status" "ExerciseStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exercises_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "exercises_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "exercises_name_non_empty_chk" CHECK (char_length(trim("name")) >= 1),
    CONSTRAINT "exercises_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "exercises_creator_fkey" FOREIGN KEY ("gym_id", "created_by") REFERENCES "users"("gym_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE INDEX "exercises_gym_id_status_mode_idx" ON "exercises"("gym_id", "status", "mode");
CREATE INDEX "exercises_gym_id_primary_muscle_group_idx" ON "exercises"("gym_id", "primary_muscle_group");

CREATE TABLE "exercise_media" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "media_type" VARCHAR(32) NOT NULL,
    "mime_type" VARCHAR(64) NOT NULL,
    "file_size" BIGINT NOT NULL,
    "status" "ExerciseMediaStatus" NOT NULL DEFAULT 'QUARANTINED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exercise_media_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "exercise_media_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "exercise_media_gym_id_storage_key_key" UNIQUE ("gym_id", "storage_key"),
    CONSTRAINT "exercise_media_file_size_chk" CHECK ("file_size" > 0 AND "file_size" <= 104857600),
    CONSTRAINT "exercise_media_mime_type_chk" CHECK ("mime_type" = 'video/mp4'),
    CONSTRAINT "exercise_media_storage_key_prefix_chk" CHECK ("storage_key" LIKE ('quarantine/' || "gym_id"::text || '/%') OR "storage_key" LIKE ('media/' || "gym_id"::text || '/%')),
    CONSTRAINT "exercise_media_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "exercise_media_exercise_fkey" FOREIGN KEY ("gym_id", "exercise_id") REFERENCES "exercises"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "exercise_media_gym_id_exercise_id_status_idx" ON "exercise_media"("gym_id", "exercise_id", "status");

CREATE TABLE "workout_plans" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "mode" "WorkoutMode" NOT NULL DEFAULT 'STRENGTH',
    "goal" VARCHAR(100),
    "difficulty" "ExerciseDifficulty" NOT NULL DEFAULT 'BEGINNER',
    "duration" INTEGER NOT NULL DEFAULT 4,
    "status" "WorkoutPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workout_plans_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workout_plans_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "workout_plans_duration_chk" CHECK ("duration" >= 1),
    CONSTRAINT "workout_plans_version_chk" CHECK ("version" >= 1),
    CONSTRAINT "workout_plans_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "workout_plans_creator_fkey" FOREIGN KEY ("gym_id", "created_by") REFERENCES "users"("gym_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE INDEX "workout_plans_gym_id_status_mode_idx" ON "workout_plans"("gym_id", "status", "mode");

CREATE TABLE "workout_plan_days" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "workout_plan_id" UUID NOT NULL,
    "day_number" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "ordering" INTEGER NOT NULL,

    CONSTRAINT "workout_plan_days_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workout_plan_days_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "workout_plan_days_plan_day_number_key" UNIQUE ("gym_id", "workout_plan_id", "day_number"),
    CONSTRAINT "workout_plan_days_plan_ordering_key" UNIQUE ("gym_id", "workout_plan_id", "ordering"),
    CONSTRAINT "workout_plan_days_day_number_chk" CHECK ("day_number" >= 1),
    CONSTRAINT "workout_plan_days_ordering_chk" CHECK ("ordering" >= 0),
    CONSTRAINT "workout_plan_days_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "workout_plan_days_plan_fkey" FOREIGN KEY ("gym_id", "workout_plan_id") REFERENCES "workout_plans"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "workout_plan_exercises" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "workout_plan_day_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "ordering" INTEGER NOT NULL,
    "sets" INTEGER NOT NULL,
    "target_reps" VARCHAR(40) NOT NULL,
    "target_weight" DECIMAL(6, 2),
    "rest_seconds" INTEGER NOT NULL,
    "instructions" TEXT,

    CONSTRAINT "workout_plan_exercises_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workout_plan_exercises_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "workout_plan_exercises_day_ordering_key" UNIQUE ("gym_id", "workout_plan_day_id", "ordering"),
    CONSTRAINT "workout_plan_exercises_sets_chk" CHECK ("sets" >= 1),
    CONSTRAINT "workout_plan_exercises_rest_chk" CHECK ("rest_seconds" >= 0),
    CONSTRAINT "workout_plan_exercises_ordering_chk" CHECK ("ordering" >= 0),
    CONSTRAINT "workout_plan_exercises_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "workout_plan_exercises_day_fkey" FOREIGN KEY ("gym_id", "workout_plan_day_id") REFERENCES "workout_plan_days"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "workout_plan_exercises_exercise_fkey" FOREIGN KEY ("gym_id", "exercise_id") REFERENCES "exercises"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "member_workout_assignments" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "trainer_id" UUID NOT NULL,
    "workout_plan_id" UUID NOT NULL,
    "assigned_plan_version" INTEGER NOT NULL,
    "plan_snapshot" JSONB NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "status" "WorkoutAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_workout_assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_workout_assignments_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "member_workout_assignments_version_chk" CHECK ("assigned_plan_version" >= 1),
    CONSTRAINT "member_workout_assignments_dates_chk" CHECK ("end_date" IS NULL OR "end_date" >= "start_date"),
    CONSTRAINT "member_workout_assignments_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "member_workout_assignments_member_fkey" FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "member_workout_assignments_trainer_fkey" FOREIGN KEY ("gym_id", "trainer_id") REFERENCES "trainer_profiles"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "member_workout_assignments_plan_fkey" FOREIGN KEY ("gym_id", "workout_plan_id") REFERENCES "workout_plans"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "member_workout_assignments_gym_member_status_idx" ON "member_workout_assignments"("gym_id", "member_id", "status");
CREATE INDEX "member_workout_assignments_gym_trainer_status_idx" ON "member_workout_assignments"("gym_id", "trainer_id", "status");

CREATE TABLE "workout_sessions" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "assignment_id" UUID,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "workout_date" DATE NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "status" "WorkoutSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workout_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workout_sessions_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "workout_sessions_idempotency_key" UNIQUE ("gym_id", "member_id", "idempotency_key"),
    CONSTRAINT "workout_sessions_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "workout_sessions_member_fkey" FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "workout_sessions_assignment_fkey" FOREIGN KEY ("gym_id", "assignment_id") REFERENCES "member_workout_assignments"("gym_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE INDEX "workout_sessions_gym_member_date_idx" ON "workout_sessions"("gym_id", "member_id", "workout_date" DESC);

CREATE TABLE "workout_set_logs" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "workout_session_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "set_number" INTEGER NOT NULL,
    "actual_reps" INTEGER NOT NULL,
    "actual_weight" DECIMAL(6, 2),
    "completed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workout_set_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workout_set_logs_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "workout_set_logs_session_ex_set_key" UNIQUE ("gym_id", "workout_session_id", "exercise_id", "set_number"),
    CONSTRAINT "workout_set_logs_set_number_chk" CHECK ("set_number" >= 1),
    CONSTRAINT "workout_set_logs_reps_chk" CHECK ("actual_reps" >= 0),
    CONSTRAINT "workout_set_logs_weight_chk" CHECK ("actual_weight" IS NULL OR "actual_weight" >= 0),
    CONSTRAINT "workout_set_logs_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "workout_set_logs_session_fkey" FOREIGN KEY ("gym_id", "workout_session_id") REFERENCES "workout_sessions"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "workout_set_logs_exercise_fkey" FOREIGN KEY ("gym_id", "exercise_id") REFERENCES "exercises"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "workout_set_logs_gym_session_idx" ON "workout_set_logs"("gym_id", "workout_session_id");

CREATE TABLE "member_personal_records" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "record_type" "PersonalRecordType" NOT NULL,
    "value" DECIMAL(8, 2) NOT NULL,
    "achieved_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workout_session_id" UUID NOT NULL,

    CONSTRAINT "member_personal_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "member_personal_records_gym_id_id_key" UNIQUE ("gym_id", "id"),
    CONSTRAINT "member_personal_records_member_ex_type_key" UNIQUE ("gym_id", "member_id", "exercise_id", "record_type"),
    CONSTRAINT "member_personal_records_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "member_personal_records_member_fkey" FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "member_personal_records_exercise_fkey" FOREIGN KEY ("gym_id", "exercise_id") REFERENCES "exercises"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "member_personal_records_session_fkey" FOREIGN KEY ("gym_id", "workout_session_id") REFERENCES "workout_sessions"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "member_personal_records_gym_member_idx" ON "member_personal_records"("gym_id", "member_id");

-- Enable & FORCE Row Level Security on all 9 tenant-scoped workout tables
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'exercises',
        'exercise_media',
        'workout_plans',
        'workout_plan_days',
        'workout_plan_exercises',
        'member_workout_assignments',
        'workout_sessions',
        'workout_set_logs',
        'member_personal_records'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format(
            'CREATE POLICY %I ON %I USING ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid) WITH CHECK ("gym_id" = NULLIF(current_setting(''app.current_gym_id'', true), '''')::uuid)',
            t || '_rls',
            t
        );
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM "gym_app"', t);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE %I TO "gym_app"', t);
    END LOOP;
END $$;

-- Draft day/exercise ordering rows may be deleted during DRAFT plan editing; historical & archive-only tables omit DELETE
GRANT DELETE ON TABLE "workout_plan_days", "workout_plan_exercises" TO "gym_app";

-- RBAC: Add workout:write_self for MEMBER only
INSERT INTO "permissions" ("id", "key", "description")
VALUES ('01900000-0000-7000-8100-000000000050', 'workout:write_self', 'Log own workout sessions and set records')
ON CONFLICT ("key") DO UPDATE
SET "description" = EXCLUDED."description";

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."key" = 'workout:write_self'
WHERE r."code" = 'MEMBER'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
