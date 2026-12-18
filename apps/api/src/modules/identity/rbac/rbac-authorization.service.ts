import { ForbiddenException, Injectable } from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { PermissionKey, RoleCode } from '@gym/types';
import { PrismaService } from '../../../infra/prisma.service';

export interface AuthoritativeRbacState {
  roles: RoleCode[];
  permissions: Set<PermissionKey>;
  tokenEpoch: number;
}

@Injectable()
export class RbacAuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Authoritative PostgreSQL RBAC evaluation inside `runWithTenantContext()`.
   * Never trusts client-supplied roles/permissions or stale caches.
   */
  async getUserAuthoritativeRbac(gymId: string, userId: string): Promise<AuthoritativeRbacState> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const user = await tx.user.findUnique({
        where: { gymId_id: { gymId, id: userId } },
        select: {
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          tokenEpoch: true,
          userRoles: {
            where: { revokedAt: null },
            select: {
              role: {
                select: {
                  code: true,
                  permissions: {
                    select: {
                      permission: { select: { key: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!user || user.deletedAt !== null || !user.isActive || user.suspendedAt !== null) {
        throw new ForbiddenException({
          errorCode: 'ACCOUNT_SUSPENDED',
          message: 'Account is suspended or inactive',
        });
      }

      const roles: RoleCode[] = [];
      const permissions = new Set<PermissionKey>();

      for (const ur of user.userRoles) {
        roles.push(ur.role.code as RoleCode);
        for (const rp of ur.role.permissions) {
          permissions.add(rp.permission.key as PermissionKey);
        }
      }

      return {
        roles,
        permissions,
        tokenEpoch: user.tokenEpoch,
      };
    });
  }

  async recordAuthorizationFailure(params: {
    gymId: string;
    actorUserId: string;
    action: 'RBAC_PERMISSION_DENIED' | 'RBAC_AUTHORIZATION_FAILURE';
    targetType: string;
    targetId?: string | null;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    await runWithTenantContext(this.prisma, params.gymId, (tx) =>
      tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.actorUserId,
          action: params.action,
          targetType: params.targetType,
          targetId: params.targetId ?? null,
          metadata: params.metadata as Record<string, string | number | boolean | string[]>,
        },
      }),
    );
  }
}
