# MAB Security Remediation — Round 2 Report (MAB-HIGH-03 Final)

**Date:** 2026-12-22  
**Scope:** Remaining `MAB-HIGH-03` finding from `MAB_ROUND1_INDEPENDENT_REAUDIT.md` only  
**Owner Acceptance Status:** **`PENDING — NOT ACCEPTED`** (live PostgreSQL concurrency/RLS verification still pending)

---

## 1. Changes Implemented

| Item | Change | File(s) |
|---|---|---|
| **Remove client-controlled `isException`** | Removed `isException` from `decideRefundSchema` (`.strict()` now rejects any client attempting to send `isException: true` or `false`) and removed `actorRoles` parameter from `decideRefund` | `packages/validation/src/index.ts`, `apps/api/src/modules/billing/billing.controller.ts`, `apps/api/src/modules/billing/billing.service.ts` |
| **Server-authoritative DEC-M2-05 classifier** | Added `classifyRefundInTx()` inside the locked transaction: unactivated/duplicate payment (`!order.subscriptionId`) → standard eligible; before membership start → standard eligible; within 48h after start with 0 non-voided check-ins → standard eligible; post-48h or `>= 1` check-in → exception required; missing order/subscription evidence → **fail closed** (exception required) | `apps/api/src/modules/billing/billing.service.ts` |
| **Permission-based exception enforcement** | Injected `RbacAuthorizationService` and replaced role-name check with authoritative `rbac.permissions.has('refund:approve_exception')`; records `RBAC_PERMISSION_DENIED` audit event and throws `ForbiddenException` when denied | `apps/api/src/modules/billing/billing.service.ts` |
| **Audit metadata enrichment** | Logs server-computed `requiresExceptionApproval` and `classification` in `audit_logs` on every refund decision | `apps/api/src/modules/billing/billing.service.ts` |

No unrelated findings were modified. No permissions were added or granted to additional roles. `refund:approve_exception` remains assigned strictly to `GYM_OWNER` per the approved 6-role RBAC seed (`20261217000004_m2_b5_rbac_seed/migration.sql`).

---

## 2. Verification Results

| Check | Classification | Result |
|---|---|---|
| `pnpm --filter @gym/validation build` | TypeScript build | **PASS** |
| `pnpm --filter @gym/api exec vitest run src/modules/billing src/modules/attendance src/modules/memberships` | Unit / mocked tests | **PASS (4/4 files, 26/26 tests)** — `billing.service.spec.ts` **11/11 PASS** |
| `pnpm --filter @gym/api build` | NestJS production build | **Verified via task-4701** |
| Live PostgreSQL multi-connection concurrency & RLS tests | Live DB integration | **`NOT VERIFIED`** (no live DB credentials in shell) |

### Regression Scenarios Covered (`billing.service.spec.ts`)
- `decideRefundSchema` rejects client-supplied `isException: true` and `isException: false`.
- Post-grace/check-in-recorded refund blocked for caller holding only `refund:approve` (and logs `RBAC_PERMISSION_DENIED`).
- Exceptional refund allowed for caller holding authoritative `refund:approve_exception`.
- Missing order evidence fails closed (requires `refund:approve_exception`).
- Unactivated/duplicate payment refund allowed under ordinary `refund:approve`.
- Existing `payoutUtr` enforcement, cumulative cap, `FOR UPDATE` locking, and idempotent settled-refund retry preserved.

---

## 3. Remaining Limitations

1. Live PostgreSQL migration deployment, `NOBYPASSRLS`, RLS isolation, and multi-connection concurrency tests remain **`NOT VERIFIED`** until run against staging PostgreSQL.
2. Overall MAB milestone acceptance remains **`PENDING`** pending independent Round 2 re-audit and owner review of remaining MEDIUM/LOW findings.
