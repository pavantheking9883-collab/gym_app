# DEC-M2-10 — Role Alignment (Final Owner Decision & RBAC Policy)

**Decision ID:** `DEC-M2-10`  
**Current Status:** `RESOLVED — OWNER APPROVED (2026-12-17; DOCUMENTATION ONLY — M2-B5 IMPLEMENTATION NOT AUTHORIZED)`  
**Implementation Authorization:** `NOT GRANTED (Awaiting Separate M2-B5 Authorization)`

---

## 1. Approved Owner Decisions

### `DEC-M2-10-A` — Role Model (`APPROVED: Option A`)

- **Selected:** **Option A — Retain the existing six roles** in [schema.prisma](file:///c:/Users/Administrator/Downloads/GYM/packages/database/prisma/schema.prisma#L15-L22) and [index.ts](file:///c:/Users/Administrator/Downloads/GYM/packages/types/src/index.ts#L5):
  - `SUPER_ADMIN`
  - `GYM_OWNER`
  - `GYM_ADMIN`
  - `TRAINER`
  - `STAFF`
  - `MEMBER`
- **Exclusion:** Do **not** introduce `RECEPTIONIST` or `ACCOUNTANT` as system roles at this stage.
- **Rationale:** Avoids unnecessary role proliferation, preserves the accepted M1–M2-B4 database and authentication architecture, uses granular permissions to govern operational access, and maintains multi-branch / multi-gym SaaS compatibility.

### `DEC-M2-10-B` — `STAFF` MFA Policy (`APPROVED: Mandatory TOTP MFA`)

- **Selected:** **Mandatory TOTP MFA for every `STAFF` account.**
- **Mandatory Requirements:**
  1. `STAFF` accounts must enroll and verify TOTP before obtaining a `FULL` authenticated session (restricted to `MFA_ENROLLMENT_REQUIRED` / `MFA_PENDING` until completed).
  2. `STAFF` must not bypass MFA through restricted-session endpoints or OTP-only login.
  3. `STAFF` MFA recovery/resets must follow the accepted M2-B4 non-owner MFA reset architecture (`GYM_OWNER` / `SUPER_ADMIN` with fresh TOTP + full session revocation).
  4. Role assignment endpoints that grant `STAFF` must enforce `mfaRequired = true` server-side.
  5. Enforcement must be strictly server-side (`StaffAuthService`, `OtpAuthService`, `MfaGuard`, `JwtAuthGuard`), never merely a frontend check.

### `DEC-M2-10-C` — Permission Architecture (`APPROVED: Role-Level Permissions Initially`)

- **Selected:** **Role-level permissions (`RolePermission`) initially; no `UserPermission` overrides in M2-B5.**
- **Mandatory Requirements:**
  1. `roles` -> `role_permissions` -> `permissions` (`RolePermission`) is the authoritative permission mapping.
  2. Do **not** introduce a `UserPermission` table or per-user `STAFF` permission overrides in M2-B5.
  3. All users with the same role receive the same role-level permission set within their tenant (`gym_id`).
  4. Tenant-scoped permissions must never create cross-tenant access.
  5. Sensitive role and permission changes must be written to `audit_logs`.

---

## 2. Explicit Clarification — Receptionist vs. Accountant Limitation

- The platform will **not** introduce separate `RECEPTIONIST` or `ACCOUNTANT` roles at this stage, nor per-user `UserPermission` overrides.
- Consequently:
  - All `STAFF` users share the **exact same** `RolePermission` set.
  - Receptionist-specific and accountant-specific permissions **cannot** be independently assigned to two different users who both hold the `STAFF` role.
  - The system **must not** grant financial permissions to `STAFF` merely to accommodate an accountant.
  - Financial operations (manual UPI verification, refunds, financial settings, financial analytics) remain strictly restricted to `GYM_OWNER` and explicitly authorized `GYM_ADMIN` permissions.
  - If separate per-user operational/accounting access is required before individual overrides are introduced, a future owner decision must formally approve either separate roles or a `UserPermission` architecture extension.

---

## 3. Mandatory Role Security Boundaries

| Role          | Security Boundary                                                                                                                                     |
| :------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN` | Platform-level access only through explicitly authorized support operations; audited cross-gym access; never treated as an ordinary gym administrator |
| `GYM_OWNER`   | Full authority within owned gym and authorized branches                                                                                               |
| `GYM_ADMIN`   | Only explicitly granted gym-level administrative permissions (no `GYM_OWNER` MFA reset, no `GYM_OWNER`/`SUPER_ADMIN` suspension, no self-elevation)   |
| `TRAINER`     | Assigned-member scope (`trainer_assignments.is_active = true`); no implicit financial permissions                                                     |
| `STAFF`       | Shared operational permission set; **no financial permissions by default**; mandatory TOTP MFA                                                        |
| `MEMBER`      | Own profile, membership, payments, attendance, and fitness data only (`Phone + OTP`)                                                                  |

**Additional Mandatory Requirements:**

1. Mandatory TOTP MFA for `GYM_OWNER`, `GYM_ADMIN`, `TRAINER`, and `STAFF`.
2. Existing member Phone + OTP authentication (`DEC-M2-02`) remains unchanged.
3. No implicit cross-tenant permission inheritance.
4. Trainer assignment scope (`trainer_assignments`) must be independently enforced (`TrainerScopeGuard`).
5. Role assignment must require explicit authorization (`GYM_OWNER` within gym; `SUPER_ADMIN` for platform roles).
6. Users cannot grant themselves higher privileges or mutate their own roles.
7. Sensitive role and permission changes must generate immutable `audit_logs` records.
8. Frontend visibility must never substitute for backend authorization.
9. Financial actions require explicit permission checks.
10. `SUPER_ADMIN` must not be treated as an ordinary gym administrator.

---

## 4. Evidence-Based Permission Matrix (Approved Policy Target for M2-B5)

Legend: `ALLOW` | `DENY` | `CONDITIONAL`

| Capability                            | `SUPER_ADMIN`                                         | `GYM_OWNER`                              | `GYM_ADMIN`                                                                     | `TRAINER`                               | `STAFF`                                                   | `MEMBER`                                 |
| :------------------------------------ | :---------------------------------------------------- | :--------------------------------------- | :------------------------------------------------------------------------------ | :-------------------------------------- | :-------------------------------------------------------- | :--------------------------------------- |
| **Member read / write**               | `DENY` _(support-authorized only)_                    | `ALLOW`                                  | `ALLOW`                                                                         | `CONDITIONAL` _(assigned members only)_ | `CONDITIONAL` _(shared front-desk lookup/assist)_         | `CONDITIONAL` _(own profile only)_       |
| **Member suspend / reactivate**       | `ALLOW` _(implemented)_                               | `ALLOW` _(implemented)_                  | `DENY`                                                                          | `DENY`                                  | `DENY`                                                    | `DENY`                                   |
| **Membership create / renew**         | `DENY`                                                | `ALLOW`                                  | `ALLOW`                                                                         | `DENY`                                  | `CONDITIONAL` _(front-desk assist if granted to `STAFF`)_ | `CONDITIONAL` _(own membership only)_    |
| **Membership freeze approval**        | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL` _(policy-bounded)_                                                | `DENY`                                  | `DENY`                                                    | `CONDITIONAL` _(request own freeze)_     |
| **Payment verification (Manual UPI)** | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL` _(explicit financial permission `DEC-M2-09`)_                     | `DENY`                                  | `DENY`                                                    | `CONDITIONAL` _(submit own proof only)_  |
| **Refund approval**                   | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL` _(standard policy only; post-grace `GYM_OWNER` only `DEC-M2-05`)_ | `DENY`                                  | `DENY`                                                    | `CONDITIONAL` _(request own refund)_     |
| **Receipt access**                    | `DENY`                                                | `ALLOW`                                  | `ALLOW`                                                                         | `DENY`                                  | `DENY` _(financial doc)_                                  | `CONDITIONAL` _(own receipts only)_      |
| **Workout assignment**                | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL`                                                                   | `CONDITIONAL` _(assigned members only)_ | `DENY`                                                    | `CONDITIONAL` _(view own)_               |
| **Diet-plan assignment**              | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL`                                                                   | `CONDITIONAL` _(assigned members only)_ | `DENY`                                                    | `CONDITIONAL` _(own purchased/assigned)_ |
| **Trainer assignment**                | `DENY`                                                | `ALLOW`                                  | `ALLOW`                                                                         | `DENY`                                  | `DENY`                                                    | `DENY`                                   |
| **Staff management**                  | `CONDITIONAL` _(platform break-glass)_                | `ALLOW`                                  | `CONDITIONAL` _(non-owner only)_                                                | `DENY`                                  | `DENY`                                                    | `DENY`                                   |
| **Gym settings (incl. UPI QR)**       | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL` _(explicitly authorized `GYM_ADMIN`)_                             | `DENY`                                  | `DENY`                                                    | `DENY`                                   |
| **Branch management**                 | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL` _(assigned branch)_                                               | `DENY`                                  | `DENY`                                                    | `DENY`                                   |
| **Financial reports & analytics**     | `DENY`                                                | `ALLOW`                                  | `CONDITIONAL` _(explicit financial permission)_                                 | `DENY`                                  | `DENY`                                                    | `DENY`                                   |
| **Role & permission management**      | `CONDITIONAL` _(platform roles)_                      | `ALLOW` _(within own gym)_               | `DENY`                                                                          | `DENY`                                  | `DENY`                                                    | `DENY`                                   |
| **MFA recovery / reset**              | `ALLOW` _(sole `GYM_OWNER` `DEC-M2-11` + fresh TOTP)_ | `ALLOW` _(non-owner staff + fresh TOTP)_ | `DENY`                                                                          | `DENY`                                  | `DENY`                                                    | `N/A` _(Phone + OTP)_                    |
| **Audit-log access**                  | `CONDITIONAL` _(platform security)_                   | `ALLOW` _(own gym read-only)_            | `CONDITIONAL` _(operational audit)_                                             | `DENY`                                  | `DENY`                                                    | `DENY`                                   |

---

## 5. M2-B5 Implementation Readiness Analysis (Verified Against Codebase)

### A. Already Implemented (M1 – M2-B4)

- **Schema:** `RoleCode` (6 roles), `Role`, `Permission`, `RolePermission`, `UserRole` (`FORCE RLS` + composite `(gym_id, user_id)` FK), `TrainerMemberAssignment` (`trainer_assignments`), `AuditLog`.
- **Guards:** `JwtAuthGuard` (EdDSA, `X-Gym-Id`, `@AllowRestrictedAuth()`, authoritative PostgreSQL fallback for `GYM_OWNER`, `SUPER_ADMIN`, restricted tokens) and `MfaGuard` (`FULL`, `MFA_PENDING`, `MFA_ENROLLMENT_REQUIRED`).
- **Service-level M2-B4 checks:** `AccountSecurityService.assertActorAuthorized`, `MfaService.resetNonOwnerMfa`, `OwnerMfaRecoveryService` (`GYM_OWNER` initiate/cancel, `SUPER_ADMIN` approve/cancel).

### B. Documented but NOT Implemented

- `RolesGuard` and `PermissionsGuard` (and `@Roles()` / `@RequirePermissions()` decorators).
- `TrainerScopeGuard` (checking `trainer_assignments.is_active = true` — planned for M2-B6).
- Seeded `roles`, `permissions`, and `role_permissions` catalog rows.
- Role assignment/revocation APIs (`POST/DELETE /user-roles`).
- `STAFF` in mandatory MFA sets (`StaffAuthService.MFA_MANDATORY_ROLES` and `OtpAuthService.STAFF_MFA_ROLES` currently only list `SUPER_ADMIN`, `GYM_OWNER`, `GYM_ADMIN`, `TRAINER`).

### C. Required in M2-B5 (Awaiting Separate Authorization)

1. **`STAFF` Mandatory MFA Alignment:** Add `'STAFF'` to `MFA_MANDATORY_ROLES` in `StaffAuthService` and `STAFF_MFA_ROLES` in `OtpAuthService`, and set `users.mfa_required = true` when assigning `STAFF` (plus test `STAFF` MFA enrollment/verification & OTP-login denial).
2. **Role & Permission Catalog Seeding:** Seed the 6 `Role` rows and canonical `Permission` + `RolePermission` mappings (ensuring `STAFF` has zero financial permissions by default).
3. **`RolesGuard` & `PermissionsGuard`:** Implement deny-by-default NestJS guards evaluating PostgreSQL `user_roles` -> `role_permissions` -> `permissions` inside `runWithTenantContext()` (with safe Redis caching + fail-closed PostgreSQL fallback on Redis outage).
4. **Role Assignment Authorization & Anti-Escalation:** Implement tenant-scoped role assignment/revocation endpoints enforcing:
   - `GYM_OWNER`-only gym role management; `SUPER_ADMIN`-only platform role management.
   - No self-elevation / self-role-mutation.
   - Immediate `users.token_epoch++` + `AccountSecurityService.syncRevokedTokenEpoch` on role/permission changes.
   - Immutable `RBAC_ROLE_ASSIGNED`, `RBAC_ROLE_REVOKED`, `RBAC_PERMISSION_DENIED` audit events.
5. **Financial Permission Boundaries:** Gate payment/refund/financial-report routes explicitly with financial permissions (`GYM_OWNER` / authorized `GYM_ADMIN`, never `STAFF` or `TRAINER`).
6. **M2-B5 Security Integration Tests:** Test cross-tenant role assignment (`403`/`404`), privilege escalation (`403`), `STAFF` financial denial (`403`), `STAFF` mandatory TOTP MFA (`MFA_ENROLLMENT_REQUIRED` / `MFA_PENDING`), and immediate JWT invalidation on role revocation (including during Redis outage).

### D. Future Enhancements (Out of M2-B5 Scope)

- `TrainerScopeGuard` and WebSocket `RealtimeGateway` JWT handshake verification (M2-B6).
- Per-user `UserPermission` overrides or separate `RECEPTIONIST` / `ACCOUNTANT` roles (requires separate future owner decision).
