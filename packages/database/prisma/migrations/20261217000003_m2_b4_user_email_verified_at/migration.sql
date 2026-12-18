-- M2-B4 Final Targeted Remediation (MED-EMAIL-UNVERIFIED):
-- Add nullable email_verified_at to users so existing emails remain unverified (NULL) by default.

ALTER TABLE "users"
    ADD COLUMN "email_verified_at" TIMESTAMPTZ(6);
