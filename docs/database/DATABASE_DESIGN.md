# Logical Database Design

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review (No Migrations Generated)  
**Engine:** PostgreSQL 16+ with Prisma ORM & Row-Level Security (RLS)  
**Primary Keys:** `UUIDv7` (time-ordered UUIDs) across all entities

---

## 1. Tenancy & Conventions

- Every tenant-owned table includes `gym_id UUID NOT NULL REFERENCES gyms(id)` and (where branch-specific) `branch_id UUID REFERENCES branches(id)`.
- Every table includes `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` and `updated_at TIMESTAMPTZ NOT NULL`.
- Soft deletes (`deleted_at TIMESTAMPTZ`) are used on user profiles, plans, and content; financial ledgers and audit logs are **immutable** (append-only).
- Localized content uses `title_en`, `title_te` (or normalized `*_translations` tables for large catalogues).

---

## 2. Core Entities Specification

### 2.1 Tenancy & Identity

1. **`gyms`** — _Purpose:_ Root tenant entity. _PK:_ `id`. _Fields:_ `name`, `slug` (UNIQUE), `default_locale` (`en`/`te`), `timezone` (`Asia/Kolkata`), `currency` (`INR`), `status`. _Indexes:_ `slug`. _Retention:_ Permanent while active + 7 yrs legal archive.
2. **`branches`** — _Purpose:_ Physical gym locations. _PK:_ `id`. _FK:_ `gym_id`. _Fields:_ `name`, `address`, `geo_lat`, `geo_lng`, `qr_secret_key_id`, `is_active`. _Indexes:_ `(gym_id, is_active)`. _Retention:_ Tied to gym.
3. **`users`** — _Purpose:_ Authentication principal. _PK:_ `id`. _FK:_ `gym_id` (nullable only for `SUPER_ADMIN`). _Fields:_ `phone` (E.164), `email`, `password_hash` (Argon2id), `preferred_locale`, `is_active`, `mfa_enabled`. _Constraints:_ `UNIQUE(gym_id, phone)`, `UNIQUE(gym_id, email)`. _Retention:_ Active + DPDP deletion/anonymization policy.
4. **`roles` & `permissions` & `user_roles`** — _Purpose:_ RBAC definitions. _PK:_ `id`. _FK:_ `gym_id` (custom roles), `user_id`, `role_id`. _Fields:_ `code` (`GYM_OWNER`, `GYM_ADMIN`, `TRAINER`, `MEMBER`, `STAFF`), `permission_key`. _Constraints:_ `UNIQUE(user_id, role_id, branch_id)`.
5. **`refresh_tokens`** — _Purpose:_ Session & token rotation tracking. _PK:_ `id`. _FK:_ `user_id`, `gym_id`. _Fields:_ `token_hash`, `family_id`, `expires_at`, `revoked_at`, `device_info`. _Indexes:_ `(user_id, revoked_at)`, `(family_id)`. _Retention:_ Purge 30 days after expiry.

### 2.2 Profiles & Assignments

6. **`member_profiles`** — _Purpose:_ Member fitness & personal details. _PK:_ `id`. _FK:_ `user_id` (UNIQUE), `gym_id`, `branch_id`. _Fields:_ `member_code` (UNIQUE per gym), `dob`, `gender`, `height_cm`, `emergency_contact_name`, `emergency_contact_phone`, `dietary_preference` (`VEG`/`NON_VEG`/`EGGETARIAN`), `consent_accepted_at`. _Indexes:_ `(gym_id, member_code)`.
7. **`trainer_profiles`** — _Purpose:_ Trainer credentials & specialization. _PK:_ `id`. _FK:_ `user_id` (UNIQUE), `gym_id`, `branch_id`. _Fields:_ `specializations[]`, `bio_en`, `bio_te`, `certifications`, `is_accepting_clients`.
8. **`trainer_assignments`** — _Purpose:_ Enforces trainer-to-member isolation. _PK:_ `id`. _FK:_ `gym_id`, `trainer_id`, `member_id`. _Fields:_ `assigned_at`, `unassigned_at`, `is_active`. _Constraints:_ Partial unique index on `(trainer_id, member_id) WHERE is_active = true`.

### 2.3 Memberships & Billing

9. **`membership_plans`** — _Purpose:_ Purchasable plans. _PK:_ `id`. _FK:_ `gym_id`. _Fields:_ `name_en`, `name_te`, `duration_days`, `price_paise` (BIGINT), `max_freeze_days`, `guest_passes_included`, `is_active`.
10. **`membership_subscriptions`** — _Purpose:_ Active/historical member plans. _PK:_ `id`. _FK:_ `gym_id`, `branch_id`, `member_id`, `plan_id`. _Fields:_ `status` (`ACTIVE`, `EXPIRED`, `FROZEN`, `CANCELLED`, `PENDING`), `starts_at`, `ends_at`, `frozen_days_used`. _Indexes:_ `(gym_id, member_id, status)`, `(gym_id, ends_at)`.
11. **`payment_records`** — _Purpose:_ Invoice / receivable ledger. _PK:_ `id`. _FK:_ `gym_id`, `member_id`, `subscription_id`, `coupon_id`. _Fields:_ `invoice_number` (UNIQUE per gym), `amount_paise`, `discount_paise`, `tax_paise`, `status` (`PENDING`, `PAID`, `PARTIAL`, `REFUNDED`, `FAILED`), `due_date`. _Retention:_ 8 years (Indian tax/accounting compliance).
12. **`payment_transactions`** — _Purpose:_ Immutable gateway/cash transaction attempts. _PK:_ `id`. _FK:_ `gym_id`, `payment_record_id`. _Fields:_ `provider` (`RAZORPAY`, `CASHFREE`, `CASH`, `UPI_MANUAL`), `provider_order_id`, `provider_payment_id`, `idempotency_key` (UNIQUE), `amount_paise`, `status`, `raw_webhook_verified_at`. _Retention:_ 8 years immutable.

### 2.4 Attendance & QR Security

13. **`qr_tokens`** — _Purpose:_ Audit record of issued/consumed entrance QR nonces (hot check in Redis). _PK:_ `id`. _FK:_ `gym_id`, `branch_id`. _Fields:_ `nonce` (UNIQUE), `issued_at`, `expires_at`, `consumed_by_member_id`, `consumed_at`. _Retention:_ 90 days.
14. **`attendance_sessions`** — _Purpose:_ Member & staff check-in/out records. _PK:_ `id`. _FK:_ `gym_id`, `branch_id`, `user_id`, `corrected_by_admin_id`. _Fields:_ `role_type` (`MEMBER`/`STAFF`), `check_in_at`, `check_out_at`, `source` (`QR_SCAN`, `ADMIN_MANUAL`), `correction_reason`. _Indexes:_ `(gym_id, user_id, check_in_at DESC)`. _Retention:_ 3 years.

### 2.5 Workout Engine (Strength & Recovery Only)

15. **`exercises`** — _Purpose:_ Global + gym-specific exercise catalogue. _PK:_ `id`. _FK:_ `gym_id` (nullable for platform-wide), `equipment_id`. _Fields:_ `mode` (`STRENGTH` | `RECOVERY` — CHECK constraint), `name_en`, `name_te`, `muscle_groups[]`, `difficulty`, `instructions_en`, `instructions_te`, `common_mistakes_en`, `common_mistakes_te`, `safety_notes_en`, `safety_notes_te`, `alternative_exercise_ids[]`.
16. **`exercise_videos`** — _Purpose:_ Video demonstrations (S3 or YouTube). _PK:_ `id`. _FK:_ `exercise_id`, `media_asset_id`. _Fields:_ `source_type` (`S3_VIDEO`, `YOUTUBE`), `youtube_video_id`, `thumbnail_url`, `duration_sec`.
17. **`gym_equipment`** — _Purpose:_ Machines with unique Equipment QR codes. _PK:_ `id`. _FK:_ `gym_id`, `branch_id`. _Fields:_ `qr_code_slug` (UNIQUE), `name_en`, `name_te`, `supported_exercise_ids[]`.
18. **`workout_plans` & `workout_assignments`** — _Purpose:_ Templates and member-assigned programs. _PK:_ `id`. _FK:_ `gym_id`, `trainer_id`, `member_id`, `plan_id`. _Fields:_ `mode` (`STRENGTH` | `RECOVERY`), `title_en`, `title_te`, `schedule_json`, `is_active`.
19. **`workout_sessions` & `exercise_sets` & `workout_history`** — _Purpose:_ Live/completed workouts and set-by-set logs. _PK:_ `id`. _FK:_ `gym_id`, `member_id`, `assignment_id`, `exercise_id`. _Fields:_ `mode` (`STRENGTH` | `RECOVERY`), `status` (`IN_PROGRESS`, `PAUSED`, `COMPLETED`, `ABANDONED`), `started_at`, `completed_at`, `duration_sec`, `set_number`, `reps`, `weight_kg`, `is_pr`, `client_idempotency_key` (UNIQUE for offline sync). _Indexes:_ `(gym_id, member_id, started_at DESC)`.

### 2.6 Diet & Nutrition

20. **`food_catalogue`** — _Purpose:_ Indian & Telugu food database. _PK:_ `id`. _FK:_ `gym_id` (nullable for global). _Fields:_ `name_en`, `name_te`, `diet_type` (`VEG`, `NON_VEG`, `EGGETARIAN`), `serving_unit`, `serving_grams`, `calories_kcal`, `protein_g`, `carbs_g`, `fat_g`. _Indexes:_ GIN/trigram on `name_en`, `name_te`.
21. **`diet_plans` & `meals`** — _Purpose:_ Structured meal plans (`BREAKFAST`, `LUNCH`, `SNACKS`, `DINNER`). _PK:_ `id`. _FK:_ `gym_id`, `trainer_id`, `member_id`. _Fields:_ `target_calories`, `target_protein_g`, `target_carbs_g`, `target_fat_g`, `meal_slot`, `items_json`.
22. **`nutrition_logs`** — _Purpose:_ Daily member food intake logs. _PK:_ `id`. _FK:_ `gym_id`, `member_id`, `food_id`. _Fields:_ `logged_date`, `meal_slot`, `servings`, `calories_kcal`, `protein_g`, `carbs_g`, `fat_g`, `provenance` (`MANUAL`).

### 2.7 Unified Tracker Engine (All 16 Trackers)

23. **`tracker_definitions`** — _Purpose:_ Registry of the 16 supported tracker types. _PK:_ `id`. _Fields:_ `code` (`WATER`, `SLEEP_DURATION`, `SLEEP_SCHEDULE`, `BODY_WEIGHT`, `BODY_MEASUREMENT`, `CALORIES_CONSUMED`, `CALORIES_BURNED`, `PROTEIN`, `CARBS`, `FAT`, `STEPS`, `HEART_RATE`, `WORKOUT_ACTIVITY`, `SUPPLEMENTS`, `CONSISTENCY`, `PERSONAL_GOAL`), `unit`, `allowed_provenances[]`.
24. **`tracker_entries`** — _Purpose:_ Unified time-series measurements. _PK:_ `id`. _FK:_ `gym_id`, `member_id`, `tracker_definition_id`. _Fields:_ `recorded_at`, `value_numeric`, `metadata_json`, `provenance` (`MANUAL`, `WEARABLE`, `CALCULATED_ESTIMATE`), `is_private`, `edited_from_entry_id`. _Indexes:_ `(gym_id, member_id, tracker_definition_id, recorded_at DESC)`.
25. **`fitness_goals`**, **`body_measurements`**, **`sleep_records`**, **`water_records`**, **`wearable_integrations`** — _Purpose:_ Specialized structured tables linked to `tracker_entries` for fast domain queries (e.g., waist/chest/arm cm, bedtime/wake-up timestamps, HealthKit/Health Connect OAuth/sync cursors).

### 2.8 Communication, Safety, Engagement & Admin Ops

26. **`notifications` & `notification_deliveries`** — _Purpose:_ Alert records, preferences, and per-channel delivery audit. _FK:_ `gym_id`, `user_id`. _Fields:_ `event_type`, `title_en`, `title_te`, `channel`, `status`, `dedup_key`.
27. **`chat_conversations` & `messages`** — _Purpose:_ Trainer-member 1:1 messaging. _FK:_ `gym_id`, `trainer_id`, `member_id`, `sender_id`. _Fields:_ `body`, `media_asset_id`, `read_at`. _Indexes:_ `(conversation_id, created_at DESC)`.
28. **`guest_passes`** — _Purpose:_ Visitor QR passes. _FK:_ `gym_id`, `branch_id`, `issued_by_member_id`. _Fields:_ `guest_name`, `guest_phone`, `qr_token_hash`, `expires_at`, `redeemed_at`.
29. **`freeze_requests`** — _Purpose:_ Membership pause workflow. _FK:_ `gym_id`, `subscription_id`, `member_id`, `reviewed_by_admin_id`. _Fields:_ `start_date`, `end_date`, `reason`, `status` (`PENDING`, `APPROVED`, `REJECTED`).
30. **`emergency_incidents`** — _Purpose:_ One-tap SOS & gym safety log. _FK:_ `gym_id`, `branch_id`, `member_id`, `resolved_by_user_id`. _Fields:_ `lat`, `lng`, `consent_location_shared`, `status` (`OPEN`, `ACKNOWLEDGED`, `RESOLVED`), `notes`. _Retention:_ 7 years.
31. **`music_catalogues` & `user_playlists`** — _Purpose:_ Licensed in-app audio metadata & user favourites/playlists. _Fields:_ `title`, `category` (`WORKOUT`, `MOTIVATIONAL`, `WARMUP`, `COOLDOWN`), `license_type`, `rights_holder`, `media_asset_id`.
32. **`media_assets`** — _Purpose:_ S3 object registry. _FK:_ `gym_id`, `uploaded_by_user_id`. _Fields:_ `bucket`, `object_key`, `mime_type`, `size_bytes`, `scan_status` (`PENDING`, `CLEAN`, `INFECTED`).
33. **`audit_logs`** — _Purpose:_ Immutable security & compliance trail. _FK:_ `gym_id`, `actor_user_id`. _Fields:_ `action`, `target_type`, `target_id`, `ip_address`, `user_agent`, `before_json`, `after_json`. _Constraints:_ `REVOKE UPDATE, DELETE` at DB role level. _Retention:_ 7 years.
34. **Admin Ops Entities:** `expenses`, `leads`, `trial_bookings`, `coupons`, `referrals`, `feedback_complaints`, `announcements` (all tenant-scoped with `gym_id`).
