import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { memberOnboardingSchema, memberSelfProfileUpdateSchema } from '@gym/validation';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { type AuthenticatedRequest, JwtAuthGuard } from '../identity/guards/jwt-auth.guard';
import { MfaGuard, RequiredAuthLevel } from '../identity/guards/mfa.guard';
import { PermissionsGuard } from '../identity/guards/permissions.guard';
import { RequirePermissions } from '../identity/rbac/rbac.decorators';
import {
  type MemberOnboardingInput,
  type MemberSelfProfileUpdateInput,
  MembersService,
} from './members.service';

@Controller('members')
@UseGuards(JwtAuthGuard, MfaGuard, PermissionsGuard)
@RequiredAuthLevel('FULL')
export class MembersSelfController {
  constructor(@Inject(MembersService) private readonly membersService: MembersService) {}

  @Get('me')
  @RequirePermissions('member:read_self')
  getMyProfile(@Req() req: AuthenticatedRequest) {
    return this.membersService.getMyProfile(req.user!.gymId, req.user!.userId);
  }

  @Post('onboarding')
  @RequirePermissions('member:write_self')
  @HttpCode(HttpStatus.CREATED)
  onboardMember(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<MemberOnboardingInput>(memberOnboardingSchema))
    body: MemberOnboardingInput,
  ) {
    return this.membersService.onboardMember(req.user!.gymId, req.user!.userId, body);
  }

  @Patch('me')
  @RequirePermissions('member:write_self')
  updateMyProfile(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe<MemberSelfProfileUpdateInput>(memberSelfProfileUpdateSchema))
    body: MemberSelfProfileUpdateInput,
  ) {
    return this.membersService.updateMyProfile(req.user!.gymId, req.user!.userId, body);
  }
}
