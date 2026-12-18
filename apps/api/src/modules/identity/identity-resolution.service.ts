import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, generateUuidV7, runWithTenantContext } from '@gym/database';
import type { OtpTemplatePurpose, RoleCode } from '@gym/types';
import { PrismaService } from '../../infra/prisma.service';

export interface IdentityResolutionResult {
  status: 'EXISTING_ACCOUNT' | 'ONBOARDING_REQUIRED';
  userId: string;
  gymId: string;
  phoneVerified: boolean;
  onboardingRequired: boolean;
  roles: RoleCode[];
  mfaRequired: boolean;
  mfaEnabled: boolean;
  tokenEpoch: number;
}

@Injectable()
export class IdentityResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveVerifiedPhoneIdentity(
    gymId: string,
    phoneE164: string,
    phoneHash: string,
    purpose: OtpTemplatePurpose,
    challengeId: string,
  ): Promise<IdentityResolutionResult> {
    try {
      return await this.resolveInsideTenantTx(gymId, phoneE164, phoneHash, purpose, challengeId);
    } catch (err: unknown) {
      // Handle concurrent duplicate creation race on UNIQUE(gym_id, phone)
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return this.resolveInsideTenantTx(gymId, phoneE164, phoneHash, purpose, challengeId);
      }
      throw err;
    }
  }

  private async resolveInsideTenantTx(
    gymId: string,
    phoneE164: string,
    phoneHash: string,
    purpose: OtpTemplatePurpose,
    challengeId: string,
  ): Promise<IdentityResolutionResult> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const now = new Date();
      const existing = await tx.user.findUnique({
        where: { gymId_phone: { gymId, phone: phoneE164 } },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          phoneVerifiedAt: true,
          mfaRequired: true,
          mfaEnabled: true,
          tokenEpoch: true,
          memberProfile: { select: { id: true } },
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      });

      if (existing) {
        if (existing.deletedAt !== null || !existing.isActive || existing.suspendedAt !== null) {
          await tx.auditLog.create({
            data: {
              id: generateUuidV7(),
              gymId,
              actorUserId: existing.id,
              action: 'AUTH_IDENTITY_SUSPENDED_REJECTED',
              targetType: 'user',
              targetId: existing.id,
              metadata: { challengeId, phoneHash, purpose },
            },
          });
          throw new ForbiddenException({
            errorCode: 'ACCOUNT_SUSPENDED',
            message: 'Account is suspended or inactive',
          });
        }

        if (!existing.phoneVerifiedAt) {
          await tx.user.update({
            where: { id: existing.id },
            data: { phoneVerifiedAt: now },
          });
        }

        const onboardingRequired = !existing.memberProfile;
        const roles = existing.userRoles.map((ur) => ur.role.code as RoleCode);

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId: existing.id,
            action: 'AUTH_IDENTITY_RESOLVED',
            targetType: 'user',
            targetId: existing.id,
            metadata: {
              challengeId,
              phoneHash,
              purpose,
              status: 'EXISTING_ACCOUNT',
              onboardingRequired,
            },
          },
        });

        return {
          status: 'EXISTING_ACCOUNT',
          userId: existing.id,
          gymId,
          phoneVerified: true,
          onboardingRequired,
          roles,
          mfaRequired: existing.mfaRequired,
          mfaEnabled: existing.mfaEnabled,
          tokenEpoch: existing.tokenEpoch,
        };
      }

      if (purpose !== 'MEMBER_LOGIN') {
        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            action: 'AUTH_IDENTITY_NOT_FOUND',
            targetType: 'user',
            metadata: { challengeId, phoneHash, purpose },
          },
        });
        throw new UnauthorizedException({
          errorCode: 'OTP_INVALID',
          message: 'Invalid or expired OTP',
        });
      }

      // Controlled new-member onboarding: creates phone-verified User only;
      // never assigns staff roles.
      const created = await tx.user.create({
        data: {
          id: generateUuidV7(),
          gymId,
          phone: phoneE164,
          phoneVerifiedAt: now,
          isActive: true,
          mfaRequired: false,
          mfaEnabled: false,
        },
        select: { id: true, tokenEpoch: true },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: created.id,
          action: 'AUTH_IDENTITY_ONBOARDING_REQUIRED',
          targetType: 'user',
          targetId: created.id,
          metadata: { challengeId, phoneHash, purpose, status: 'ONBOARDING_REQUIRED' },
        },
      });

      return {
        status: 'ONBOARDING_REQUIRED',
        userId: created.id,
        gymId,
        phoneVerified: true,
        onboardingRequired: true,
        roles: [],
        mfaRequired: false,
        mfaEnabled: false,
        tokenEpoch: created.tokenEpoch,
      };
    });
  }

  async completeAuthenticatedPhoneChange(
    gymId: string,
    userId: string,
    newPhoneE164: string,
    newPhoneHash: string,
    challengeId: string,
  ): Promise<{ phoneUpdated: true; newTokenEpoch: number }> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const targetUser = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, isActive: true, suspendedAt: true, deletedAt: true },
      });

      if (
        !targetUser ||
        targetUser.deletedAt !== null ||
        !targetUser.isActive ||
        targetUser.suspendedAt !== null
      ) {
        throw new ForbiddenException({
          errorCode: 'ACCOUNT_SUSPENDED',
          message: 'Account is suspended or inactive',
        });
      }

      const conflict = await tx.user.findUnique({
        where: { gymId_phone: { gymId, phone: newPhoneE164 } },
        select: { id: true },
      });
      if (conflict && conflict.id !== userId) {
        throw new ConflictException({
          errorCode: 'PHONE_ALREADY_IN_USE',
          message: 'Phone number is already registered to another account',
        });
      }

      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          phone: newPhoneE164,
          phoneVerifiedAt: new Date(),
          tokenEpoch: { increment: 1 },
        },
        select: { tokenEpoch: true },
      });

      await tx.refreshToken.updateMany({
        where: { gymId, userId, revokedAt: null },
        data: { revokedAt: new Date(), revocationReason: 'PHONE_CHANGED' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_PHONE_CHANGED',
          targetType: 'user',
          targetId: userId,
          metadata: { challengeId, newPhoneHash, newTokenEpoch: updated.tokenEpoch },
        },
      });

      return { phoneUpdated: true, newTokenEpoch: updated.tokenEpoch };
    });
  }
}
