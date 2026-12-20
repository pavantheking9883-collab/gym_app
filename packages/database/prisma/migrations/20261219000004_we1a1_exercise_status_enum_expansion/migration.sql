-- WE-1A-1: ExerciseStatus Enum Expansion Only
-- Separated from backfill/default/triggers to avoid PostgreSQL SQLSTATE 55P04
-- ("unsafe use of new value of enum type") inside Prisma Migrate's per-file transaction.

ALTER TYPE "ExerciseStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "ExerciseStatus" ADD VALUE IF NOT EXISTS 'PUBLISHED';
