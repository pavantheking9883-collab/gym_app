import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthLevel } from '@gym/types';
import type { AuthenticatedRequest } from './jwt-auth.guard';

export const REQUIRED_AUTH_LEVEL_KEY = 'requiredAuthLevel';
export const RequiredAuthLevel = (level: AuthLevel) => SetMetadata(REQUIRED_AUTH_LEVEL_KEY, level);

@Injectable()
export class MfaGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = req.user;
    if (!user) {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message: 'Authentication required',
      });
    }

    const requiredLevel =
      this.reflector.getAllAndOverride<AuthLevel>(REQUIRED_AUTH_LEVEL_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'FULL';

    if (user.authLevel !== requiredLevel) {
      throw new ForbiddenException({
        errorCode: 'MFA_REQUIRED',
        message: `Endpoint requires ${requiredLevel} authentication state`,
      });
    }

    return true;
  }
}
