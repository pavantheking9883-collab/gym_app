import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { RoleCode } from '@gym/types';
import { PrismaService } from '../../../infra/prisma.service';
import { AccountSecurityService } from '../account-security.service';

const MANDATORY_MFA_ROLE_SET = new Set<RoleCode>([
  'SUPER_ADMIN',
  'GYM_OWNER',
  'GYM_ADMIN',
  'TRAINER',
  'STAFF',
]);

export interface UserRoleRecord {
  id: string;
  roleCode: RoleCode;
  roleName: string;
  assignedAt: string;
  assignedByUserId: string | null;
  revokedAt: string | null;
}

@Injectable()
export class RbacService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountSecurity: AccountSecurityService,
  ) {}

  async listUserRoles(gymId: string, targetUserId: string): Promise<UserRoleRecord[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const target = await tx.user.findUnique({
        where: { gymId_id: { gymId, id: targetUserId } },
        select: { id: true, deletedAt: true },
      });
      if (!target || target.deletedAt !== null) {
        throw new NotFoundException({
          errorCode: 'USER_NOT_FOUND',
          message: 'Target user not found',
        });
      }

      const rows = await tx.userRole.findMany({
        where: { gymId, userId: targetUserId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          createdAt: true,
          assignedByUserId: true,
          revokedAt: true,
          role: { select: { code: true, name: true } },
        },
      });

      return rows.map((r) => ({
        id: r.id,
        roleCode: r.role.code as RoleCode,
        roleName: r.role.name,
        assignedAt: r.createdAt.toISOString(),
        assignedByUserId: r.assignedByUserId,
        revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
      }));
    });
  }

  async assignRole(params: {
    gymId: string;
    actorUserId: string;
    targetUserId: string;
    roleCode: RoleCode;
    reason: string;
  }): Promise<{ userId: string; roleCode: RoleCode; tokenEpoch: number; mfaRequired: boolean }> {
    const outcome = await runWithTenantContext(this.prisma, params.gymId, async (tx) => {
      if (params.actorUserId === params.targetUserId) {
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: params.gymId,
            actorUserId: params.actorUserId,
            action: 'RBAC_AUTHORIZATION_FAILURE',
            targetType: 'user_role',
            targetId: params.targetUserId,
            metadata: { reason: 'SELF_ELEVATION_FORBIDDEN', roleCode: params.roleCode },
          },
        });
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'SELF_ROLE_MUTATION_FORBIDDEN',
          message: 'Cannot assign roles to your own account',
        };
      }

      const actor = await tx.user.findUnique({
        where: { gymId_id: { gymId: params.gymId, id: params.actorUserId } },
        select: {
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          userRoles: { where: { revokedAt: null }, select: { role: { select: { code: true } } } },
        },
      });
      if (!actor || actor.deletedAt !== null || !actor.isActive || actor.suspendedAt !== null) {
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'ACTOR_INACTIVE',
          message: 'Actor account is not active',
        };
      }

      const actorRoles = actor.userRoles.map((ur) => ur.role.code as RoleCode);
      const isSuperAdmin = actorRoles.includes('SUPER_ADMIN');
      const isGymOwner = actorRoles.includes('GYM_OWNER');

      if (!isSuperAdmin && !isGymOwner) {
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: params.gymId,
            actorUserId: params.actorUserId,
            action: 'RBAC_AUTHORIZATION_FAILURE',
            targetType: 'user_role',
            targetId: params.targetUserId,
            metadata: { reason: 'UNAUTHORIZED_ROLE_ASSIGNMENT', roleCode: params.roleCode },
          },
        });
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'INSUFFICIENT_ROLE',
          message: 'Only GYM_OWNER or SUPER_ADMIN may assign roles',
        };
      }

      if (params.roleCode === 'SUPER_ADMIN' && !isSuperAdmin) {
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: params.gymId,
            actorUserId: params.actorUserId,
            action: 'RBAC_AUTHORIZATION_FAILURE',
            targetType: 'user_role',
            targetId: params.targetUserId,
            metadata: { reason: 'SUPER_ADMIN_ASSIGN_FORBIDDEN', roleCode: params.roleCode },
          },
        });
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'SUPER_ADMIN_REQUIRED',
          message: 'Only SUPER_ADMIN may assign SUPER_ADMIN role',
        };
      }

      // Lock target user row to serialize concurrent role mutations
      const lockedTargets = await tx.$queryRaw<
        Array<{ id: string; deleted_at: Date | null; mfa_required: boolean; token_epoch: number }>
      >`
        SELECT id, deleted_at, mfa_required, token_epoch
        FROM users
        WHERE gym_id = ${params.gymId}::uuid AND id = ${params.targetUserId}::uuid
        FOR UPDATE
      `;
      const target = lockedTargets[0];
      if (!target || target.deleted_at !== null) {
        return {
          ok: false as const,
          status: 404 as const,
          errorCode: 'USER_NOT_FOUND',
          message: 'Target user not found',
        };
      }

      const role = await tx.role.findUnique({
        where: { code: params.roleCode },
        select: { id: true, code: true },
      });
      if (!role) {
        return {
          ok: false as const,
          status: 404 as const,
          errorCode: 'ROLE_NOT_FOUND',
          message: 'Role not found',
        };
      }

      await tx.userRole.upsert({
        where: {
          gymId_userId_roleId: {
            gymId: params.gymId,
            userId: params.targetUserId,
            roleId: role.id,
          },
        },
        create: {
          id: generateUuidV7(),
          gymId: params.gymId,
          userId: params.targetUserId,
          roleId: role.id,
          assignedByUserId: params.actorUserId,
          revokedAt: null,
          revokedByUserId: null,
        },
        update: {
          assignedByUserId: params.actorUserId,
          revokedAt: null,
          revokedByUserId: null,
        },
      });

      const enforceMfa = target.mfa_required || MANDATORY_MFA_ROLE_SET.has(params.roleCode);
      const updatedUser = await tx.user.update({
        where: { gymId_id: { gymId: params.gymId, id: params.targetUserId } },
        data: {
          mfaRequired: enforceMfa,
          tokenEpoch: { increment: 1 },
        },
        select: { tokenEpoch: true, mfaRequired: true },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.actorUserId,
          action: 'RBAC_ROLE_ASSIGNED',
          targetType: 'user_role',
          targetId: params.targetUserId,
          metadata: {
            roleCode: params.roleCode,
            reason: params.reason,
            mfaRequired: updatedUser.mfaRequired,
            newTokenEpoch: updatedUser.tokenEpoch,
          },
        },
      });

      return {
        ok: true as const,
        userId: params.targetUserId,
        roleCode: params.roleCode,
        tokenEpoch: updatedUser.tokenEpoch,
        mfaRequired: updatedUser.mfaRequired,
      };
    });

    if (!outcome.ok) {
      if (outcome.status === 404) {
        throw new NotFoundException({ errorCode: outcome.errorCode, message: outcome.message });
      }
      throw new ForbiddenException({ errorCode: outcome.errorCode, message: outcome.message });
    }

    await this.accountSecurity.syncRevokedTokenEpoch(
      params.gymId,
      outcome.userId,
      outcome.tokenEpoch,
      [],
    );

    return {
      userId: outcome.userId,
      roleCode: outcome.roleCode,
      tokenEpoch: outcome.tokenEpoch,
      mfaRequired: outcome.mfaRequired,
    };
  }

  async revokeRole(params: {
    gymId: string;
    actorUserId: string;
    targetUserId: string;
    roleCode: RoleCode;
    reason: string;
  }): Promise<{ userId: string; roleCode: RoleCode; tokenEpoch: number; mfaRequired: boolean }> {
    const outcome = await runWithTenantContext(this.prisma, params.gymId, async (tx) => {
      if (params.actorUserId === params.targetUserId) {
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: params.gymId,
            actorUserId: params.actorUserId,
            action: 'RBAC_AUTHORIZATION_FAILURE',
            targetType: 'user_role',
            targetId: params.targetUserId,
            metadata: { reason: 'SELF_ROLE_MUTATION_FORBIDDEN', roleCode: params.roleCode },
          },
        });
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'SELF_ROLE_MUTATION_FORBIDDEN',
          message: 'Cannot revoke roles from your own account',
        };
      }

      const actor = await tx.user.findUnique({
        where: { gymId_id: { gymId: params.gymId, id: params.actorUserId } },
        select: {
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          userRoles: { where: { revokedAt: null }, select: { role: { select: { code: true } } } },
        },
      });
      if (!actor || actor.deletedAt !== null || !actor.isActive || actor.suspendedAt !== null) {
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'ACTOR_INACTIVE',
          message: 'Actor account is not active',
        };
      }

      const actorRoles = actor.userRoles.map((ur) => ur.role.code as RoleCode);
      const isSuperAdmin = actorRoles.includes('SUPER_ADMIN');
      const isGymOwner = actorRoles.includes('GYM_OWNER');

      if (!isSuperAdmin && !isGymOwner) {
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: params.gymId,
            actorUserId: params.actorUserId,
            action: 'RBAC_AUTHORIZATION_FAILURE',
            targetType: 'user_role',
            targetId: params.targetUserId,
            metadata: { reason: 'UNAUTHORIZED_ROLE_REVOCATION', roleCode: params.roleCode },
          },
        });
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'INSUFFICIENT_ROLE',
          message: 'Only GYM_OWNER or SUPER_ADMIN may revoke roles',
        };
      }

      if (params.roleCode === 'SUPER_ADMIN' && !isSuperAdmin) {
        return {
          ok: false as const,
          status: 403 as const,
          errorCode: 'SUPER_ADMIN_REQUIRED',
          message: 'Only SUPER_ADMIN may revoke SUPER_ADMIN role',
        };
      }

      const lockedTargets = await tx.$queryRaw<Array<{ id: string; deleted_at: Date | null }>>`
        SELECT id, deleted_at
        FROM users
        WHERE gym_id = ${params.gymId}::uuid AND id = ${params.targetUserId}::uuid
        FOR UPDATE
      `;
      const target = lockedTargets[0];
      if (!target || target.deleted_at !== null) {
        return {
          ok: false as const,
          status: 404 as const,
          errorCode: 'USER_NOT_FOUND',
          message: 'Target user not found',
        };
      }

      const role = await tx.role.findUnique({
        where: { code: params.roleCode },
        select: { id: true },
      });
      if (!role) {
        return {
          ok: false as const,
          status: 404 as const,
          errorCode: 'ROLE_NOT_FOUND',
          message: 'Role not found',
        };
      }

      const existing = await tx.userRole.findUnique({
        where: {
          gymId_userId_roleId: {
            gymId: params.gymId,
            userId: params.targetUserId,
            roleId: role.id,
          },
        },
        select: { id: true, revokedAt: true },
      });
      if (!existing || existing.revokedAt !== null) {
        return {
          ok: false as const,
          status: 404 as const,
          errorCode: 'ROLE_NOT_ASSIGNED',
          message: 'Active role assignment not found',
        };
      }

      await tx.userRole.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), revokedByUserId: params.actorUserId },
      });

      const remainingRoles = await tx.userRole.findMany({
        where: { gymId: params.gymId, userId: params.targetUserId, revokedAt: null },
        select: { role: { select: { code: true } } },
      });
      const stillRequiresMfa = remainingRoles.some((ur) =>
        MANDATORY_MFA_ROLE_SET.has(ur.role.code as RoleCode),
      );

      const updatedUser = await tx.user.update({
        where: { gymId_id: { gymId: params.gymId, id: params.targetUserId } },
        data: {
          mfaRequired: stillRequiresMfa,
          tokenEpoch: { increment: 1 },
        },
        select: { tokenEpoch: true, mfaRequired: true },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.actorUserId,
          action: 'RBAC_ROLE_REVOKED',
          targetType: 'user_role',
          targetId: params.targetUserId,
          metadata: {
            roleCode: params.roleCode,
            reason: params.reason,
            mfaRequired: updatedUser.mfaRequired,
            newTokenEpoch: updatedUser.tokenEpoch,
          },
        },
      });

      return {
        ok: true as const,
        userId: params.targetUserId,
        roleCode: params.roleCode,
        tokenEpoch: updatedUser.tokenEpoch,
        mfaRequired: updatedUser.mfaRequired,
      };
    });

    if (!outcome.ok) {
      if (outcome.status === 404) {
        throw new NotFoundException({ errorCode: outcome.errorCode, message: outcome.message });
      }
      throw new ForbiddenException({ errorCode: outcome.errorCode, message: outcome.message });
    }

    await this.accountSecurity.syncRevokedTokenEpoch(
      params.gymId,
      outcome.userId,
      outcome.tokenEpoch,
      [],
    );

    return {
      userId: outcome.userId,
      roleCode: outcome.roleCode,
      tokenEpoch: outcome.tokenEpoch,
      mfaRequired: outcome.mfaRequired,
    };
  }
}
