import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey } from '@gym/types';
import type { AuthenticatedRequest } from './jwt-auth.guard';
import { ANY_PERMISSIONS_KEY, PERMISSIONS_KEY } from '../rbac/rbac.decorators';
import { RbacAuthorizationService } from '../rbac/rbac-authorization.service';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbacAuth: RbacAuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = req.user;
    if (!principal) {
      throw new ForbiddenException({
        errorCode: 'AUTHENTICATION_REQUIRED',
        message: 'Authentication required',
      });
    }

    const requiredPermissions = this.reflector.getAllAndOverride<PermissionKey[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredAnyPermissions = this.reflector.getAllAndOverride<PermissionKey[]>(
      ANY_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    const hasAllPolicy = Boolean(requiredPermissions && requiredPermissions.length > 0);
    const hasAnyPolicy = Boolean(requiredAnyPermissions && requiredAnyPermissions.length > 0);

    // Deny-by-default: missing or empty permission metadata never grants access
    if (!hasAllPolicy && !hasAnyPolicy) {
      await this.rbacAuth.recordAuthorizationFailure({
        gymId: principal.gymId,
        actorUserId: principal.userId,
        action: 'RBAC_PERMISSION_DENIED',
        targetType: 'route',
        metadata: { reason: 'MISSING_PERMISSION_METADATA', path: req.path },
      });
      throw new ForbiddenException({
        errorCode: 'RBAC_PERMISSION_METADATA_REQUIRED',
        message: 'Route permission policy is not configured',
      });
    }

    const authoritative = await this.rbacAuth.getUserAuthoritativeRbac(
      principal.gymId,
      principal.userId,
    );

    if (hasAnyPolicy) {
      const matchedAny = requiredAnyPermissions!.some((perm) => authoritative.permissions.has(perm));
      if (!matchedAny) {
        await this.rbacAuth.recordAuthorizationFailure({
          gymId: principal.gymId,
          actorUserId: principal.userId,
          action: 'RBAC_PERMISSION_DENIED',
          targetType: 'route',
          metadata: { requiredAnyPermissions, path: req.path },
        });
        throw new ForbiddenException({
          errorCode: 'INSUFFICIENT_PERMISSION',
          message: 'Insufficient permissions',
        });
      }
    }

    const missing = hasAllPolicy
      ? requiredPermissions!.filter((perm) => !authoritative.permissions.has(perm))
      : [];
    if (missing.length > 0) {
      await this.rbacAuth.recordAuthorizationFailure({
        gymId: principal.gymId,
        actorUserId: principal.userId,
        action: 'RBAC_PERMISSION_DENIED',
        targetType: 'route',
        metadata: {
          requiredPermissions,
          missingPermissions: missing,
          path: req.path,
        },
      });
      throw new ForbiddenException({
        errorCode: 'INSUFFICIENT_PERMISSION',
        message: 'Insufficient permissions',
      });
    }

    return true;
  }
}
