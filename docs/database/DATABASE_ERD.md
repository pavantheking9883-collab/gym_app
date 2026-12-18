# Database Entity-Relationship Diagram (ERD)

## Gym Management & Fitness Platform

**Document Status:** Stage 0 — Draft for Review

```mermaid
erDiagram
    gyms ||--o{ branches : "has"
    gyms ||--o{ users : "owns"
    gyms ||--o{ membership_plans : "offers"
    gyms ||--o{ audit_logs : "records"

    users ||--o| member_profiles : "is member"
    users ||--o| trainer_profiles : "is trainer"
    users ||--o{ user_roles : "has"
    roles ||--o{ user_roles : "assigned"
    users ||--o{ refresh_tokens : "holds"

    trainer_profiles ||--o{ trainer_assignments : "coaches"
    member_profiles ||--o{ trainer_assignments : "assigned to"

    member_profiles ||--o{ membership_subscriptions : "subscribes"
    membership_plans ||--o{ membership_subscriptions : "defines"
    membership_subscriptions ||--o{ payment_records : "billed via"
    payment_records ||--o{ payment_transactions : "settled by"
    membership_subscriptions ||--o{ freeze_requests : "pauses"

    member_profiles ||--o{ attendance_sessions : "checks in"
    branches ||--o{ qr_tokens : "issues"
    qr_tokens ||--o| attendance_sessions : "validates"

    exercises ||--o{ exercise_videos : "demonstrated by"
    gym_equipment ||--o{ exercises : "supports"
    workout_plans ||--o{ workout_assignments : "assigned as"
    member_profiles ||--o{ workout_assignments : "receives"
    workout_assignments ||--o{ workout_sessions : "executes"
    workout_sessions ||--o{ exercise_sets : "logs"

    diet_plans ||--o{ meals : "contains"
    member_profiles ||--o{ nutrition_logs : "logs"
    food_catalogue ||--o{ nutrition_logs : "referenced by"

    tracker_definitions ||--o{ tracker_entries : "defines"
    member_profiles ||--o{ tracker_entries : "tracks"
    member_profiles ||--o{ fitness_goals : "sets"
    member_profiles ||--o{ wearable_integrations : "connects"

    member_profiles ||--o{ chat_conversations : "participates"
    trainer_profiles ||--o{ chat_conversations : "participates"
    chat_conversations ||--o{ messages : "contains"

    member_profiles ||--o{ guest_passes : "issues"
    member_profiles ||--o{ emergency_incidents : "triggers"
    users ||--o{ notifications : "receives"
```
