-- WE-0 Targeted Security Remediation (WE0-MED-01):
-- Database-level immutability triggers for published workout plans, plan days, plan exercises,
-- and assignment snapshots (plan_snapshot / assigned_plan_version).

-- 1. WorkoutPlan immutability:
--    - DRAFT plans may be edited freely (including transitioning to PUBLISHED or ARCHIVED).
--    - PUBLISHED plans cannot be deleted or edited in place; only status -> ARCHIVED is permitted.
--    - ARCHIVED plans cannot be modified or deleted.
CREATE OR REPLACE FUNCTION "public"."fn_enforce_workout_plan_immutability"()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."status" IN ('PUBLISHED', 'ARCHIVED') THEN
            RAISE EXCEPTION 'Cannot delete % workout_plan (%)', OLD."status", OLD."id";
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD."status" = 'DRAFT' THEN
            RETURN NEW;
        END IF;

        IF OLD."status" = 'ARCHIVED' THEN
            RAISE EXCEPTION 'ARCHIVED workout_plan (%) is immutable', OLD."id";
        END IF;

        -- OLD.status = 'PUBLISHED': allow only status transition to ARCHIVED with zero metadata changes
        IF NEW."status" = 'ARCHIVED'
           AND NEW."gym_id" = OLD."gym_id"
           AND NEW."name" = OLD."name"
           AND NEW."description" IS NOT DISTINCT FROM OLD."description"
           AND NEW."mode" = OLD."mode"
           AND NEW."goal" IS NOT DISTINCT FROM OLD."goal"
           AND NEW."difficulty" = OLD."difficulty"
           AND NEW."duration" = OLD."duration"
           AND NEW."version" = OLD."version"
           AND NEW."created_by" IS NOT DISTINCT FROM OLD."created_by"
           AND NEW."created_at" = OLD."created_at" THEN
            RETURN NEW;
        END IF;

        RAISE EXCEPTION 'PUBLISHED workout_plan (%) cannot be modified in place', OLD."id";
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_workout_plans_immutable"
BEFORE UPDATE OR DELETE ON "public"."workout_plans"
FOR EACH ROW
EXECUTE FUNCTION "public"."fn_enforce_workout_plan_immutability"();

-- 2. WorkoutPlanDay immutability:
--    - INSERT, UPDATE, DELETE allowed only when parent workout_plan is in DRAFT status.
CREATE OR REPLACE FUNCTION "public"."fn_enforce_workout_plan_day_immutability"()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_status "WorkoutPlanStatus";
    v_gym_id UUID;
    v_plan_id UUID;
BEGIN
    v_gym_id := COALESCE(NEW."gym_id", OLD."gym_id");
    v_plan_id := COALESCE(NEW."workout_plan_id", OLD."workout_plan_id");

    SELECT wp."status"
    INTO v_status
    FROM "public"."workout_plans" wp
    WHERE wp."gym_id" = v_gym_id
      AND wp."id" = v_plan_id;

    IF v_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'Cannot modify workout_plan_days for non-DRAFT workout_plan (%)', v_plan_id;
    END IF;

    IF TG_OP = 'UPDATE' AND (NEW."workout_plan_id" <> OLD."workout_plan_id" OR NEW."gym_id" <> OLD."gym_id") THEN
        RAISE EXCEPTION 'Cannot reparent workout_plan_day (%)', OLD."id";
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_workout_plan_days_immutable"
BEFORE INSERT OR UPDATE OR DELETE ON "public"."workout_plan_days"
FOR EACH ROW
EXECUTE FUNCTION "public"."fn_enforce_workout_plan_day_immutability"();

-- 3. WorkoutPlanExercise immutability:
--    - INSERT, UPDATE, DELETE allowed only when parent workout_plan is in DRAFT status.
CREATE OR REPLACE FUNCTION "public"."fn_enforce_workout_plan_exercise_immutability"()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_status "WorkoutPlanStatus";
    v_gym_id UUID;
    v_day_id UUID;
BEGIN
    v_gym_id := COALESCE(NEW."gym_id", OLD."gym_id");
    v_day_id := COALESCE(NEW."workout_plan_day_id", OLD."workout_plan_day_id");

    SELECT wp."status"
    INTO v_status
    FROM "public"."workout_plan_days" wpd
    JOIN "public"."workout_plans" wp
      ON wp."gym_id" = wpd."gym_id"
     AND wp."id" = wpd."workout_plan_id"
    WHERE wpd."gym_id" = v_gym_id
      AND wpd."id" = v_day_id;

    IF v_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'Cannot modify workout_plan_exercises for non-DRAFT workout_plan_day (%)', v_day_id;
    END IF;

    IF TG_OP = 'UPDATE' AND (NEW."workout_plan_day_id" <> OLD."workout_plan_day_id" OR NEW."gym_id" <> OLD."gym_id") THEN
        RAISE EXCEPTION 'Cannot reparent workout_plan_exercise (%)', OLD."id";
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_workout_plan_exercises_immutable"
BEFORE INSERT OR UPDATE OR DELETE ON "public"."workout_plan_exercises"
FOR EACH ROW
EXECUTE FUNCTION "public"."fn_enforce_workout_plan_exercise_immutability"();

-- 4. MemberWorkoutAssignment snapshot immutability:
--    - Immutable after creation: id, gym_id, member_id, trainer_id, workout_plan_id,
--      assigned_plan_version, plan_snapshot, start_date, created_at.
--    - Mutable operational lifecycle columns: status, end_date, updated_at.
CREATE OR REPLACE FUNCTION "public"."fn_enforce_assignment_snapshot_immutability"()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF NEW."id" <> OLD."id"
       OR NEW."gym_id" <> OLD."gym_id"
       OR NEW."member_id" <> OLD."member_id"
       OR NEW."trainer_id" <> OLD."trainer_id"
       OR NEW."workout_plan_id" <> OLD."workout_plan_id"
       OR NEW."assigned_plan_version" <> OLD."assigned_plan_version"
       OR NEW."plan_snapshot" IS DISTINCT FROM OLD."plan_snapshot"
       OR NEW."start_date" <> OLD."start_date"
       OR NEW."created_at" <> OLD."created_at" THEN
        RAISE EXCEPTION 'Immutable member_workout_assignment snapshot or reference fields cannot be modified (%)', OLD."id";
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_member_workout_assignments_immutable"
BEFORE UPDATE ON "public"."member_workout_assignments"
FOR EACH ROW
EXECUTE FUNCTION "public"."fn_enforce_assignment_snapshot_immutability"();
