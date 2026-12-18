import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RoleCode } from '@gym/types';
import { assignRoleSchema, revokeRoleSchema } from '@gym/validation';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../guards/mfa.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { RolesGuard } from '../guards/roles.guard';
import { RequirePermissions, Roles } from './rbac.decorators';
import { RbacAuthorizationService } from './rbac-authorization.service';
import { RbacService } from './rbac.service';

interface RoleMutationBody {
  roleCode: RoleCode;
  reason: string;
}

@Controller('auth/rbac')
@UseGuards(JwtAuthGuard, MfaGuard)
@RequiredAuthLevel('FULL')
export class RbacController {
  constructor(
    private readonly rbacService: RbacService,
    private readonly rbacAuth: RbacAuthorizationService,
  ) {}

  @Get('me')
  async getMyPermissions(@Req() req: AuthenticatedRequest) {
    const authz = await this.rbacAuth.getUserAuthoritativeRbac(req.user!.gymId, req.user!.userId);
    return {
      userId: req.user!.userId,
      gymId: req.user!.gymId,
      roles: authz.roles,
      permissions: Array.from(authz.permissions),
    };
  }

  @Get('users/:userId/roles')
  @UseGuards(PermissionsGuard)
  @RequirePermissions('rbac:role_read')
  listUserRoles(
    @Req() req: AuthenticatedRequest,
    @Param('userId', new ParseUUIDPipe()) targetUserId: string,
  ) {
    return this.rbacService.listUserRoles(req.user!.gymId, targetUserId);
  }

  @Post('users/:userId/roles')
  @UseGuards(RolesGuard)
  @Roles('GYM_OWNER', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  assignRole(
    @Req() req: AuthenticatedRequest,
    @Param('userId', new ParseUUIDPipe()) targetUserId: string,
    @Body(new ZodValidationPipe<RoleMutationBody>(assignRoleSchema)) body: RoleMutationBody,
  ) {
    return this.rbacService.assignRole({
      gymId: req.user!.gymId,
      actorUserId: req.user!.userId,
      targetUserId,
      roleCode: body.roleCode,
      reason: body.reason,
    });
  }

  @Delete('users/:userId/roles')
  @UseGuards(RolesGuard)
  @Roles('GYM_OWNER', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  revokeRole(
    @Req() req: AuthenticatedRequest,
    @Param('userId', new ParseUUIDPipe()) targetUserId: string,
    @Body(new ZodValidationPipe<RoleMutationBody>(revokeRoleSchema)) body: RoleMutationBody,
  ) {
    return this.rbacService.revokeRole({
      gymId: req.user!.gymId,
      actorUserId: req.user!.userId,
      targetUserId,
      roleCode: body.roleCode,
      reason: body.reason,
    });
  }
}
