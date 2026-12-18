import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionKey } from '@gym/types';
import type { AuthenticatedRequest } from './jwt-auth.guard';
import { PERMISSIONS_KEY } from '../rbac/rbac.decorators';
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

    // Deny-by-default: missing or empty @RequirePermissions() metadata never grants access
    if (!requiredPermissions || requiredPermissions.length === 0) {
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

    const missing = requiredPermissions.filter((perm) => !authoritative.permissions.has(perm));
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
