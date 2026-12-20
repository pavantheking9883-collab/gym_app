-- WE-1A-2: Exercise Backfill, Default & Database-Level Immutability Triggers
-- Executes only after WE-1A-1 has committed DRAFT and PUBLISHED to pg_enum.

-- 1. Safe backfill of legacy ACTIVE exercises to PUBLISHED (preserving all IDs and FKs)
UPDATE "public"."exercises"
SET "status" = 'PUBLISHED'
WHERE "status" = 'ACTIVE';

-- 2. Set default status for new exercises to DRAFT
ALTER TABLE "public"."exercises"
ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- 3. Exercise immutability trigger:
--    - DRAFT exercises are editable.
--    - PUBLISHED exercises cannot be deleted or edited in place; only status -> ARCHIVED with metadata/identity unchanged.
--    - ARCHIVED exercises are completely immutable.
CREATE OR REPLACE FUNCTION "public"."fn_enforce_exercise_immutability"()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."status" IN ('PUBLISHED', 'ARCHIVED') THEN
            RAISE EXCEPTION 'Cannot delete % exercise (%)', OLD."status", OLD."id";
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD."status" = 'DRAFT' THEN
            RETURN NEW;
        END IF;

        IF OLD."status" = 'ARCHIVED' THEN
            RAISE EXCEPTION 'ARCHIVED exercise (%) is immutable', OLD."id";
        END IF;

        -- OLD.status = 'PUBLISHED': allow only status transition to ARCHIVED with zero identity or content changes
        IF NEW."status" = 'ARCHIVED'
           AND NEW."id" = OLD."id"
           AND NEW."gym_id" = OLD."gym_id"
           AND NEW."name" = OLD."name"
           AND NEW."description" IS NOT DISTINCT FROM OLD."description"
           AND NEW."mode" = OLD."mode"
           AND NEW."primary_muscle_group" = OLD."primary_muscle_group"
           AND NEW."secondary_muscle_groups" = OLD."secondary_muscle_groups"
           AND NEW."equipment" = OLD."equipment"
           AND NEW."difficulty" = OLD."difficulty"
           AND NEW."instructions" = OLD."instructions"
           AND NEW."posture_guidance" IS NOT DISTINCT FROM OLD."posture_guidance"
           AND NEW."common_mistakes" = OLD."common_mistakes"
           AND NEW."safety_instructions" IS NOT DISTINCT FROM OLD."safety_instructions"
           AND NEW."alternative_exercises" = OLD."alternative_exercises"
           AND NEW."created_by" IS NOT DISTINCT FROM OLD."created_by"
           AND NEW."created_at" = OLD."created_at" THEN
            RETURN NEW;
        END IF;

        RAISE EXCEPTION 'PUBLISHED exercise (%) cannot be modified in place', OLD."id";
    END IF;

    RETURN NULL;
END;
$$;

CREATE TRIGGER "trg_exercises_immutable"
BEFORE UPDATE OR DELETE ON "public"."exercises"
FOR EACH ROW
EXECUTE FUNCTION "public"."fn_enforce_exercise_immutability"();

-- 4. ExerciseMedia immutability trigger:
--    - INSERT, UPDATE, DELETE permitted only when parent exercise is DRAFT.
--    - Acquires FOR SHARE OF e on parent exercises row to serialize against publication under READ COMMITTED.
--    - Rejects reparenting (exercise_id) and tenant reassignment (gym_id) before locking.
CREATE OR REPLACE FUNCTION "public"."fn_enforce_exercise_media_immutability"()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_status "ExerciseStatus";
    v_gym_id UUID;
    v_exercise_id UUID;
BEGIN
    IF TG_OP = 'UPDATE' AND (NEW."exercise_id" <> OLD."exercise_id" OR NEW."gym_id" <> OLD."gym_id") THEN
        RAISE EXCEPTION 'Cannot reparent exercise_media (%)', OLD."id";
    END IF;

    v_gym_id := COALESCE(NEW."gym_id", OLD."gym_id");
    v_exercise_id := COALESCE(NEW."exercise_id", OLD."exercise_id");

    SELECT e."status"
    INTO v_status
    FROM "public"."exercises" e
    WHERE e."gym_id" = v_gym_id
      AND e."id" = v_exercise_id
    FOR SHARE OF e;

    IF v_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'Cannot modify exercise_media for non-DRAFT exercise (%)', v_exercise_id;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "trg_exercise_media_immutable"
BEFORE INSERT OR UPDATE OR DELETE ON "public"."exercise_media"
FOR EACH ROW
EXECUTE FUNCTION "public"."fn_enforce_exercise_media_immutability"();
