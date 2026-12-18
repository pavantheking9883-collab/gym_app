-- M2-B5.1: Deterministic, idempotent RBAC Roles, Permissions & RolePermission Seed
-- Aligned with DEC-M2-10 (Option A: 6 roles; RolePermission only; zero financial permissions on STAFF/TRAINER)

INSERT INTO "roles" ("id", "code", "name")
VALUES
    ('01900000-0000-7000-8000-000000000001', 'SUPER_ADMIN', 'Super Admin'),
    ('01900000-0000-7000-8000-000000000002', 'GYM_OWNER', 'Gym Owner'),
    ('01900000-0000-7000-8000-000000000003', 'GYM_ADMIN', 'Gym Admin'),
    ('01900000-0000-7000-8000-000000000004', 'TRAINER', 'Trainer'),
    ('01900000-0000-7000-8000-000000000005', 'STAFF', 'Staff'),
    ('01900000-0000-7000-8000-000000000006', 'MEMBER', 'Member')
ON CONFLICT ("code") DO UPDATE
SET "name" = EXCLUDED."name";

INSERT INTO "permissions" ("id", "key", "description")
VALUES
    ('01900000-0000-7000-8100-000000000001', 'member:read', 'Read gym member directory and profiles'),
    ('01900000-0000-7000-8100-000000000002', 'member:read_assigned', 'Read assigned member profiles only'),
    ('01900000-0000-7000-8100-000000000003', 'member:read_self', 'Read own member profile'),
    ('01900000-0000-7000-8100-000000000004', 'member:write', 'Create or update gym member profiles'),
    ('01900000-0000-7000-8100-000000000005', 'member:write_self', 'Update own member profile'),
    ('01900000-0000-7000-8100-000000000006', 'member:suspend', 'Suspend or reactivate member accounts'),
    ('01900000-0000-7000-8100-000000000007', 'membership:read', 'View gym memberships and plans'),
    ('01900000-0000-7000-8100-000000000008', 'membership:read_self', 'View own memberships'),
    ('01900000-0000-7000-8100-000000000009', 'membership:write', 'Create or renew memberships'),
    ('01900000-0000-7000-8100-000000000010', 'membership:freeze_approve', 'Approve membership freeze requests'),
    ('01900000-0000-7000-8100-000000000011', 'membership:freeze_request_self', 'Request freeze on own membership'),
    ('01900000-0000-7000-8100-000000000012', 'attendance:read', 'View gym attendance records'),
    ('01900000-0000-7000-8100-000000000013', 'attendance:read_self', 'View own attendance history'),
    ('01900000-0000-7000-8100-000000000014', 'attendance:checkin_assist', 'Assist member check-in at front desk'),
    ('01900000-0000-7000-8100-000000000015', 'attendance:correct', 'Correct attendance records'),
    ('01900000-0000-7000-8100-000000000016', 'workout:read', 'View workout plans'),
    ('01900000-0000-7000-8100-000000000017', 'workout:read_self', 'View own assigned workouts'),
    ('01900000-0000-7000-8100-000000000018', 'workout:assign', 'Assign workouts to members'),
    ('01900000-0000-7000-8100-000000000019', 'nutrition:read', 'View nutrition plans'),
    ('01900000-0000-7000-8100-000000000020', 'nutrition:read_self', 'View own nutrition plans and logs'),
    ('01900000-0000-7000-8100-000000000021', 'nutrition:assign', 'Assign nutrition plans to members'),
    ('01900000-0000-7000-8100-000000000022', 'diet_store:read', 'Browse diet plans marketplace'),
    ('01900000-0000-7000-8100-000000000023', 'diet_store:purchase_self', 'Purchase diet plans for self'),
    ('01900000-0000-7000-8100-000000000024', 'trainer:read', 'View trainer directory and assignments'),
    ('01900000-0000-7000-8100-000000000025', 'trainer:assign', 'Assign trainers to members'),
    ('01900000-0000-7000-8100-000000000026', 'staff:read', 'View gym staff directory'),
    ('01900000-0000-7000-8100-000000000027', 'staff:manage', 'Create and manage gym staff accounts'),
    ('01900000-0000-7000-8100-000000000028', 'payment:read_self', 'View own payment history'),
    ('01900000-0000-7000-8100-000000000029', 'payment:submit_self', 'Submit own payment or manual UPI proof'),
    ('01900000-0000-7000-8100-000000000030', 'payment:verify', 'Verify manual UPI and gateway payments'),
    ('01900000-0000-7000-8100-000000000031', 'refund:request_self', 'Request refund on own payment'),
    ('01900000-0000-7000-8100-000000000032', 'refund:approve', 'Approve standard policy refunds'),
    ('01900000-0000-7000-8100-000000000033', 'refund:approve_exception', 'Approve exceptional post-grace refunds'),
    ('01900000-0000-7000-8100-000000000034', 'receipt:read', 'Access gym commercial payment receipts'),
    ('01900000-0000-7000-8100-000000000035', 'receipt:read_self', 'Access own payment receipts'),
    ('01900000-0000-7000-8100-000000000036', 'report:read_operational', 'View operational gym reports'),
    ('01900000-0000-7000-8100-000000000037', 'report:read_financial', 'View financial and revenue analytics'),
    ('01900000-0000-7000-8100-000000000038', 'report:read_platform', 'View platform-wide operational metrics'),
    ('01900000-0000-7000-8100-000000000039', 'gym:settings_write', 'Modify gym business configuration'),
    ('01900000-0000-7000-8100-000000000040', 'gym:upi_config_write', 'Manage gym UPI ID and QR configuration'),
    ('01900000-0000-7000-8100-000000000041', 'branch:manage', 'Create and manage gym branches'),
    ('01900000-0000-7000-8100-000000000042', 'rbac:role_read', 'View user role assignments and permission catalog'),
    ('01900000-0000-7000-8100-000000000043', 'rbac:role_assign', 'Assign and revoke non-owner gym roles'),
    ('01900000-0000-7000-8100-000000000044', 'rbac:role_assign_platform', 'Assign and revoke platform/owner roles'),
    ('01900000-0000-7000-8100-000000000045', 'audit:read_gym', 'View gym security and operational audit logs'),
    ('01900000-0000-7000-8100-000000000046', 'audit:read_platform', 'View platform security audit logs'),
    ('01900000-0000-7000-8100-000000000047', 'security:mfa_reset_staff', 'Reset non-owner staff MFA'),
    ('01900000-0000-7000-8100-000000000048', 'security:mfa_recovery_approve', 'Approve sole GYM_OWNER MFA recovery'),
    ('01900000-0000-7000-8100-000000000049', 'security:account_status_manage', 'Suspend, deactivate, or reactivate user accounts')
ON CONFLICT ("key") DO UPDATE
SET "description" = EXCLUDED."description";

-- Deterministic idempotent role_permissions mapping (replace-free additive sync for canonical matrix)
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON (
    (r."code" = 'SUPER_ADMIN' AND p."key" IN (
        'report:read_platform', 'audit:read_platform', 'rbac:role_read',
        'rbac:role_assign_platform', 'security:mfa_recovery_approve',
        'security:account_status_manage', 'security:mfa_reset_staff'
    ))
    OR (r."code" = 'GYM_OWNER' AND p."key" IN (
        'member:read', 'member:write', 'member:suspend',
        'membership:read', 'membership:write', 'membership:freeze_approve',
        'attendance:read', 'attendance:checkin_assist', 'attendance:correct',
        'workout:read', 'workout:assign', 'nutrition:read', 'nutrition:assign', 'diet_store:read',
        'trainer:read', 'trainer:assign', 'staff:read', 'staff:manage',
        'payment:verify', 'refund:approve', 'refund:approve_exception', 'receipt:read',
        'report:read_operational', 'report:read_financial',
        'gym:settings_write', 'gym:upi_config_write', 'branch:manage',
        'rbac:role_read', 'rbac:role_assign', 'audit:read_gym',
        'security:mfa_reset_staff', 'security:account_status_manage'
    ))
    OR (r."code" = 'GYM_ADMIN' AND p."key" IN (
        'member:read', 'member:write',
        'membership:read', 'membership:write', 'membership:freeze_approve',
        'attendance:read', 'attendance:checkin_assist', 'attendance:correct',
        'workout:read', 'nutrition:read', 'diet_store:read',
        'trainer:read', 'trainer:assign', 'staff:read',
        'payment:verify', 'refund:approve', 'receipt:read',
        'report:read_operational', 'audit:read_gym'
    ))
    OR (r."code" = 'TRAINER' AND p."key" IN (
        'member:read_assigned', 'attendance:read',
        'workout:read', 'workout:assign', 'nutrition:read', 'nutrition:assign'
    ))
    OR (r."code" = 'STAFF' AND p."key" IN (
        'member:read', 'membership:read', 'membership:write',
        'attendance:read', 'attendance:checkin_assist', 'trainer:read'
    ))
    OR (r."code" = 'MEMBER' AND p."key" IN (
        'member:read_self', 'member:write_self',
        'membership:read_self', 'membership:freeze_request_self',
        'attendance:read_self', 'workout:read_self', 'nutrition:read_self',
        'diet_store:read', 'diet_store:purchase_self',
        'payment:read_self', 'payment:submit_self', 'refund:request_self', 'receipt:read_self'
    ))
)
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
