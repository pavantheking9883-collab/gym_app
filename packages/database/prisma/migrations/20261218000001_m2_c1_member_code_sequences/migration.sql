-- M2-C1: Per-gym configurable member-code prefix and atomic monotonic sequence counter (DEC-M2-C-03)

CREATE TABLE "gym_member_code_sequences" (
    "gym_id" UUID NOT NULL,
    "prefix" VARCHAR(16) NOT NULL,
    "last_sequence" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gym_member_code_sequences_pkey" PRIMARY KEY ("gym_id"),
    CONSTRAINT "gym_member_code_sequences_non_negative_seq_chk" CHECK ("last_sequence" >= 0),
    CONSTRAINT "gym_member_code_sequences_prefix_non_empty_chk" CHECK (char_length(trim("prefix")) >= 1),
    CONSTRAINT "gym_member_code_sequences_gym_id_fkey" FOREIGN KEY ("gym_id") REFERENCES "gyms"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Safe initialization for existing gyms (verified 0 existing member_profiles before migration)
INSERT INTO "gym_member_code_sequences" ("gym_id", "prefix", "last_sequence", "updated_at")
SELECT
    g."id",
    COALESCE(NULLIF(LEFT(UPPER(REGEXP_REPLACE(g."slug", '[^A-Za-z0-9]', '', 'g')), 8), ''), 'GYM'),
    0,
    CURRENT_TIMESTAMP
FROM "gyms" g
ON CONFLICT ("gym_id") DO NOTHING;

ALTER TABLE "gym_member_code_sequences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "gym_member_code_sequences" FORCE ROW LEVEL SECURITY;

CREATE POLICY "gym_member_code_sequences_rls" ON "gym_member_code_sequences"
USING ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid)
WITH CHECK ("gym_id" = NULLIF(current_setting('app.current_gym_id', true), '')::uuid);

REVOKE ALL PRIVILEGES ON TABLE "gym_member_code_sequences" FROM "gym_app";
GRANT SELECT, INSERT, UPDATE ON TABLE "gym_member_code_sequences" TO "gym_app";
