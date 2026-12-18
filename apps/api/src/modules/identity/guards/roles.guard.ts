import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RoleCode } from '@gym/types';
import type { AuthenticatedRequest } from './jwt-auth.guard';
import { ROLES_KEY } from '../rbac/rbac.decorators';
import { RbacAuthorizationService } from '../rbac/rbac-authorization.service';

@Injectable()
export class RolesGuard implements CanActivate {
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

    const requiredRoles = this.reflector.getAllAndOverride<RoleCode[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Deny-by-default: missing or empty @Roles() metadata never grants access
    if (!requiredRoles || requiredRoles.length === 0) {
      await this.rbacAuth.recordAuthorizationFailure({
        gymId: principal.gymId,
        actorUserId: principal.userId,
        action: 'RBAC_AUTHORIZATION_FAILURE',
        targetType: 'route',
        metadata: { reason: 'MISSING_ROLE_METADATA', path: req.path },
      });
      throw new ForbiddenException({
        errorCode: 'RBAC_ROLE_METADATA_REQUIRED',
        message: 'Route role policy is not configured',
      });
    }

    const authoritative = await this.rbacAuth.getUserAuthoritativeRbac(
      principal.gymId,
      principal.userId,
    );

    const hasRole = requiredRoles.some((role) => authoritative.roles.includes(role));
    if (!hasRole) {
      await this.rbacAuth.recordAuthorizationFailure({
        gymId: principal.gymId,
        actorUserId: principal.userId,
        action: 'RBAC_AUTHORIZATION_FAILURE',
        targetType: 'route',
        metadata: {
          requiredRoles,
          actualRoles: authoritative.roles,
          path: req.path,
        },
      });
      throw new ForbiddenException({
        errorCode: 'INSUFFICIENT_ROLE',
        message: 'Insufficient role privileges',
      });
    }

    return true;
  }
}
