-- WE-0 Final Database Hardening:
-- 1. WE0-REAUDIT-LOW-01: Acquire FOR SHARE OF wp in child immutability triggers so concurrent
--    DRAFT -> PUBLISHED transitions serialize against child-row INSERT/UPDATE/DELETE under READ COMMITTED.
-- 2. WE0-REAUDIT-LOW-02: Enforce NEW."id" = OLD."id" in PUBLISHED -> ARCHIVED transition.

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

        -- OLD.status = 'PUBLISHED': allow only status transition to ARCHIVED with zero identity or metadata changes
        IF NEW."status" = 'ARCHIVED'
           AND NEW."id" = OLD."id"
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
    IF TG_OP = 'UPDATE' AND (NEW."workout_plan_id" <> OLD."workout_plan_id" OR NEW."gym_id" <> OLD."gym_id") THEN
        RAISE EXCEPTION 'Cannot reparent workout_plan_day (%)', OLD."id";
    END IF;

    v_gym_id := COALESCE(NEW."gym_id", OLD."gym_id");
    v_plan_id := COALESCE(NEW."workout_plan_id", OLD."workout_plan_id");

    SELECT wp."status"
    INTO v_status
    FROM "public"."workout_plans" wp
    WHERE wp."gym_id" = v_gym_id
      AND wp."id" = v_plan_id
    FOR SHARE OF wp;

    IF v_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'Cannot modify workout_plan_days for non-DRAFT workout_plan (%)', v_plan_id;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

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
    IF TG_OP = 'UPDATE' AND (NEW."workout_plan_day_id" <> OLD."workout_plan_day_id" OR NEW."gym_id" <> OLD."gym_id") THEN
        RAISE EXCEPTION 'Cannot reparent workout_plan_exercise (%)', OLD."id";
    END IF;

    v_gym_id := COALESCE(NEW."gym_id", OLD."gym_id");
    v_day_id := COALESCE(NEW."workout_plan_day_id", OLD."workout_plan_day_id");

    SELECT wp."status"
    INTO v_status
    FROM "public"."workout_plan_days" wpd
    JOIN "public"."workout_plans" wp
      ON wp."gym_id" = wpd."gym_id"
     AND wp."id" = wpd."workout_plan_id"
    WHERE wpd."gym_id" = v_gym_id
      AND wpd."id" = v_day_id
    FOR SHARE OF wp;

    IF v_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'Cannot modify workout_plan_exercises for non-DRAFT workout_plan_day (%)', v_day_id;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;
