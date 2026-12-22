-- MAB Round 3: Database-Enforced Membership & Payment Integrity Constraints
-- Forward-only migration:
--   1. MAB-MED-01: Prevent multiple overlapping ACTIVE/EXPIRING subscriptions per (gym_id, member_id)
--      while preserving unlimited UPCOMING, PENDING_PAYMENT, and historical records.
--   2. MAB-MED-02: Enforce case- and whitespace-insensitive UTR uniqueness for active manual UPI
--      submissions while permitting legitimate resubmission only after REJECTED/CANCELLED/EXPIRED.

CREATE UNIQUE INDEX "membership_subscriptions_one_active_per_member_key"
  ON "membership_subscriptions"("gym_id", "member_id")
  WHERE "status" IN ('ACTIVE', 'EXPIRING');

CREATE UNIQUE INDEX "manual_upi_submissions_active_utr_key"
  ON "manual_upi_submissions"("gym_id", upper(btrim("utr_reference")))
  WHERE "status" NOT IN ('REJECTED', 'CANCELLED', 'EXPIRED');
