-- WE-2: Workout Schedule Planner, Combination Components, Member Assignments & Audit History
-- Forward-only, tenant-isolated with ENABLE + FORCE ROW LEVEL SECURITY

CREATE TYPE "WorkoutScheduleType" AS ENUM ('SINGLE', 'COMBINATION');
CREATE TYPE "WorkoutScheduleStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "WorkoutRecurrenceFrequency" AS ENUM ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY');

CREATE TABLE "workout_schedules" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" TEXT,
    "schedule_type" "WorkoutScheduleType" NOT NULL DEFAULT 'SINGLE',
    "mode" "WorkoutMode" NOT NULL DEFAULT 'STRENGTH',
    "trainer_id" UUID NOT NULL,
    "primary_plan_id" UUID,
    "scheduled_date" DATE NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "recurrence_group_id" UUID,
    "recurrence_frequency" "WorkoutRecurrenceFrequency" NOT NULL DEFAULT 'NONE',
    "recurrence_weekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
    "recurrence_end_date" DATE,
    "recurrence_count" INTEGER,
    "status" "WorkoutScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "plan_snapshot" JSONB NOT NULL,
    "cancellation_reason" VARCHAR(500),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by_user_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "workout_schedules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workout_schedules_duration_check" CHECK ("duration_minutes" > 0 AND "duration_minutes" <= 480),
    CONSTRAINT "workout_schedules_start_time_check" CHECK ("start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    CONSTRAINT "workout_schedules_recurrence_count_check" CHECK ("recurrence_count" IS NULL OR ("recurrence_count" >= 1 AND "recurrence_count" <= 90))
);

CREATE TABLE "workout_schedule_components" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "workout_plan_id" UUID NOT NULL,
    "ordering" INTEGER NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "plan_version" INTEGER NOT NULL,
    "plan_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workout_schedule_components_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workout_schedule_components_ordering_check" CHECK ("ordering" >= 1),
    CONSTRAINT "workout_schedule_components_duration_check" CHECK ("duration_minutes" > 0 AND "duration_minutes" <= 240),
    CONSTRAINT "workout_schedule_components_version_check" CHECK ("plan_version" >= 1)
);

CREATE TABLE "workout_schedule_members" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "status" "WorkoutScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "workout_session_id" UUID,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "workout_schedule_members_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "workout_schedule_history" (
    "id" UUID NOT NULL,
    "gym_id" UUID NOT NULL,
    "schedule_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "previous_values" JSONB,
    "next_values" JSONB,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workout_schedule_history_pkey" PRIMARY KEY ("id")
);

-- Unique Constraints & Indexes
CREATE UNIQUE INDEX "workout_schedules_gym_id_id_key" ON "workout_schedules"("gym_id", "id");
CREATE INDEX "workout_schedules_gym_id_scheduled_date_status_idx" ON "workout_schedules"("gym_id", "scheduled_date", "status");
CREATE INDEX "workout_schedules_gym_id_trainer_id_scheduled_date_idx" ON "workout_schedules"("gym_id", "trainer_id", "scheduled_date");
CREATE INDEX "workout_schedules_gym_id_recurrence_group_id_idx" ON "workout_schedules"("gym_id", "recurrence_group_id");

CREATE UNIQUE INDEX "workout_schedule_components_gym_id_id_key" ON "workout_schedule_components"("gym_id", "id");
CREATE UNIQUE INDEX "workout_schedule_components_gym_id_schedule_id_ordering_key" ON "workout_schedule_components"("gym_id", "schedule_id", "ordering");
CREATE UNIQUE INDEX "workout_schedule_components_gym_id_schedule_id_plan_id_key" ON "workout_schedule_components"("gym_id", "schedule_id", "workout_plan_id");
CREATE INDEX "workout_schedule_components_gym_id_workout_plan_id_idx" ON "workout_schedule_components"("gym_id", "workout_plan_id");

CREATE UNIQUE INDEX "workout_schedule_members_gym_id_id_key" ON "workout_schedule_members"("gym_id", "id");
CREATE UNIQUE INDEX "workout_schedule_members_gym_id_schedule_id_member_id_key" ON "workout_schedule_members"("gym_id", "schedule_id", "member_id");
CREATE INDEX "workout_schedule_members_gym_id_member_id_status_idx" ON "workout_schedule_members"("gym_id", "member_id", "status");

CREATE INDEX "workout_schedule_history_gym_id_schedule_id_created_at_idx" ON "workout_schedule_history"("gym_id", "schedule_id", "created_at" DESC);

-- Composite Tenant Foreign Keys
ALTER TABLE "workout_schedules"
    ADD CONSTRAINT "workout_schedules_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedules_gym_id_trainer_id_fkey" FOREIGN KEY ("gym_id", "trainer_id") REFERENCES "trainer_profiles"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedules_gym_id_primary_plan_id_fkey" FOREIGN KEY ("gym_id", "primary_plan_id") REFERENCES "workout_plans"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "workout_schedule_components"
    ADD CONSTRAINT "workout_schedule_components_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedule_components_gym_id_schedule_id_fkey" FOREIGN KEY ("gym_id", "schedule_id") REFERENCES "workout_schedules"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedule_components_gym_id_workout_plan_id_fkey" FOREIGN KEY ("gym_id", "workout_plan_id") REFERENCES "workout_plans"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "workout_schedule_members"
    ADD CONSTRAINT "workout_schedule_members_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedule_members_gym_id_schedule_id_fkey" FOREIGN KEY ("gym_id", "schedule_id") REFERENCES "workout_schedules"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedule_members_gym_id_member_id_fkey" FOREIGN KEY ("gym_id", "member_id") REFERENCES "member_profiles"("gym_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedule_members_gym_id_workout_session_id_fkey" FOREIGN KEY ("gym_id", "workout_session_id") REFERENCES "workout_sessions"("gym_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "workout_schedule_history"
    ADD CONSTRAINT "workout_schedule_history_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "workout_schedule_history_gym_id_schedule_id_fkey" FOREIGN KEY ("gym_id", "schedule_id") REFERENCES "workout_schedules"("gym_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security (ENABLE + FORCE)
ALTER TABLE "workout_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_schedules" FORCE ROW LEVEL SECURITY;
CREATE POLICY "workout_schedules_tenant_isolation" ON "workout_schedules"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

ALTER TABLE "workout_schedule_components" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_schedule_components" FORCE ROW LEVEL SECURITY;
CREATE POLICY "workout_schedule_components_tenant_isolation" ON "workout_schedule_components"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

ALTER TABLE "workout_schedule_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_schedule_members" FORCE ROW LEVEL SECURITY;
CREATE POLICY "workout_schedule_members_tenant_isolation" ON "workout_schedule_members"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

ALTER TABLE "workout_schedule_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_schedule_history" FORCE ROW LEVEL SECURITY;
CREATE POLICY "workout_schedule_history_tenant_isolation" ON "workout_schedule_history"
    USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
    WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

-- Least-privilege runtime role grants (no DELETE on schedules or append-only history)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gym_app') THEN
        GRANT SELECT, INSERT, UPDATE ON "workout_schedules" TO gym_app;
        GRANT SELECT, INSERT ON "workout_schedule_components" TO gym_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON "workout_schedule_members" TO gym_app;
        GRANT SELECT, INSERT ON "workout_schedule_history" TO gym_app;
    END IF;
END $$;
