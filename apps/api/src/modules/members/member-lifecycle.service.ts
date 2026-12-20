import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { AdminMemberSummaryDto, MemberAccountStatus } from '@gym/types';
import { PrismaService } from '../../infra/prisma.service';
import { AccountSecurityService, type TenantTx } from '../identity/account-security.service';

interface LockedMemberRow {
  id: string;
  user_id: string;
  status: MemberAccountStatus;
  dob: Date | null;
  deleted_at: Date | null;
}

@Injectable()
export class MemberLifecycleService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AccountSecurityService) private readonly accountSecurity: AccountSecurityService,
  ) {}

  async suspendMember(
    gymId: string,
    actorUserId: string,
    memberId: string,
    reason: string,
  ): Promise<AdminMemberSummaryDto> {
    const committed = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const locked = await this.lockAndValidateTargetInTx(tx, gymId, memberId, 'SUSPEND');

      const security = await this.accountSecurity.suspendAccountInTx(tx, {
        gymId,
        actorUserId,
        targetUserId: locked.user_id,
        reason,
      });

      const dto = await this.applyMemberStatusUpdateInTx(tx, {
        gymId,
        actorUserId,
        memberId: locked.id,
        previousStatus: locked.status,
        newStatus: 'SUSPENDED',
        action: 'MEMBER_SUSPENDED',
        reason,
      });

      return { dto, security };
    });

    await this.accountSecurity.syncRevokedTokenEpoch(
      gymId,
      committed.security.userId,
      committed.security.tokenEpoch,
      committed.security.familyIds,
    );

    return committed.dto;
  }

  async deactivateMember(
    gymId: string,
    actorUserId: string,
    memberId: string,
    reason: string,
  ): Promise<AdminMemberSummaryDto> {
    const committed = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const locked = await this.lockAndValidateTargetInTx(tx, gymId, memberId, 'DEACTIVATE');

      const security = await this.accountSecurity.deactivateAccountInTx(tx, {
        gymId,
        actorUserId,
        targetUserId: locked.user_id,
        reason,
      });

      const dto = await this.applyMemberStatusUpdateInTx(tx, {
        gymId,
        actorUserId,
        memberId: locked.id,
        previousStatus: locked.status,
        newStatus: 'INACTIVE',
        action: 'MEMBER_DEACTIVATED',
        reason,
      });

      return { dto, security };
    });

    await this.accountSecurity.syncRevokedTokenEpoch(
      gymId,
      committed.security.userId,
      committed.security.tokenEpoch,
      committed.security.familyIds,
    );

    return committed.dto;
  }

  async reactivateMember(
    gymId: string,
    actorUserId: string,
    memberId: string,
    reason: string,
  ): Promise<AdminMemberSummaryDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const locked = await this.lockAndValidateTargetInTx(tx, gymId, memberId, 'REACTIVATE');

      await this.accountSecurity.reactivateAccountInTx(tx, {
        gymId,
        actorUserId,
        targetUserId: locked.user_id,
        reason,
      });

      const priorLifecycleLog = await tx.auditLog.findFirst({
        where: {
          gymId,
          targetType: 'member_profile',
          targetId: locked.id,
          action: { in: ['MEMBER_SUSPENDED', 'MEMBER_DEACTIVATED'] },
        },
        orderBy: { createdAt: 'desc' },
        select: { metadata: true },
      });

      const meta =
        priorLifecycleLog?.metadata &&
        typeof priorLifecycleLog.metadata === 'object' &&
        !Array.isArray(priorLifecycleLog.metadata)
          ? (priorLifecycleLog.metadata as Record<string, unknown>)
          : null;

      const recordedPrev =
        typeof meta?.previousStatus === 'string'
          ? (meta.previousStatus as MemberAccountStatus)
          : null;

      let restoredStatus: MemberAccountStatus = 'ONBOARDING';
      if (recordedPrev === 'ACTIVE' && locked.dob !== null) {
        restoredStatus = 'ACTIVE';
      } else if (recordedPrev === 'REGISTERED' || recordedPrev === 'ONBOARDING') {
        restoredStatus = recordedPrev;
      }

      return this.applyMemberStatusUpdateInTx(tx, {
        gymId,
        actorUserId,
        memberId: locked.id,
        previousStatus: locked.status,
        newStatus: restoredStatus,
        action: 'MEMBER_REACTIVATED',
        reason,
      });
    });
  }

  private async lockAndValidateTargetInTx(
    tx: TenantTx,
    gymId: string,
    memberId: string,
    op: 'SUSPEND' | 'DEACTIVATE' | 'REACTIVATE',
  ): Promise<LockedMemberRow> {
    const rows = await tx.$queryRaw<LockedMemberRow[]>`
      SELECT id, user_id, status::text AS status, dob, deleted_at
      FROM member_profiles
      WHERE gym_id = ${gymId}::uuid AND id = ${memberId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row || row.deleted_at !== null) {
      throw new NotFoundException({
        errorCode: 'MEMBER_PROFILE_NOT_FOUND',
        message: 'Member profile not found',
      });
    }

    if (op === 'SUSPEND') {
      if (row.status === 'SUSPENDED') {
        throw new BadRequestException({
          errorCode: 'MEMBER_ALREADY_SUSPENDED',
          message: 'Member account is already suspended',
        });
      }
      if (row.status !== 'ACTIVE' && row.status !== 'ONBOARDING' && row.status !== 'REGISTERED') {
        throw new BadRequestException({
          errorCode: 'INVALID_STATUS_TRANSITION',
          message: `Cannot suspend member from status ${row.status}`,
        });
      }
    } else if (op === 'DEACTIVATE') {
      if (row.status === 'INACTIVE') {
        throw new BadRequestException({
          errorCode: 'MEMBER_ALREADY_INACTIVE',
          message: 'Member account is already inactive',
        });
      }
      if (row.status === 'LEAD') {
        throw new BadRequestException({
          errorCode: 'INVALID_STATUS_TRANSITION',
          message: 'Cannot deactivate a LEAD profile',
        });
      }
    } else {
      if (row.status !== 'SUSPENDED' && row.status !== 'INACTIVE') {
        throw new BadRequestException({
          errorCode: 'INVALID_STATUS_TRANSITION',
          message: `Cannot reactivate member from status ${row.status}`,
        });
      }
    }

    return row;
  }

  private async applyMemberStatusUpdateInTx(
    tx: TenantTx,
    params: {
      gymId: string;
      actorUserId: string;
      memberId: string;
      previousStatus: MemberAccountStatus;
      newStatus: MemberAccountStatus;
      action: 'MEMBER_SUSPENDED' | 'MEMBER_DEACTIVATED' | 'MEMBER_REACTIVATED';
      reason: string;
    },
  ): Promise<AdminMemberSummaryDto> {
    const row = await tx.memberProfile.update({
      where: { gymId_id: { gymId: params.gymId, id: params.memberId } },
      data: { status: params.newStatus },
      select: {
        id: true,
        gymId: true,
        branchId: true,
        userId: true,
        memberCode: true,
        fullName: true,
        status: true,
        dob: true,
        gender: true,
        heightCm: true,
        emergencyContactName: true,
        emergencyContactPhone: true,
        createdAt: true,
        updatedAt: true,
        branch: { select: { name: true } },
        user: { select: { phone: true, email: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        id: generateUuidV7(),
        gymId: params.gymId,
        actorUserId: params.actorUserId,
        action: params.action,
        targetType: 'member_profile',
        targetId: params.memberId,
        metadata: {
          previousStatus: params.previousStatus,
          newStatus: params.newStatus,
          reason: params.reason,
        },
      },
    });

    return this.toSummaryDto(row);
  }

  private toSummaryDto(row: {
    id: string;
    gymId: string;
    branchId: string | null;
    userId: string;
    memberCode: string;
    fullName: string;
    status: MemberAccountStatus;
    dob: Date | null;
    gender: string | null;
    heightCm: { toNumber(): number } | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    createdAt: Date;
    updatedAt: Date;
    branch: { name: string } | null;
    user: { phone: string; email: string | null };
  }): AdminMemberSummaryDto {
    return {
      id: row.id,
      gymId: row.gymId,
      branchId: row.branchId,
      branchName: row.branch?.name ?? null,
      userId: row.userId,
      memberCode: row.memberCode,
      fullName: row.fullName,
      phone: row.user.phone,
      email: row.user.email,
      status: row.status,
      dob: row.dob ? row.dob.toISOString().slice(0, 10) : null,
      gender: row.gender,
      heightCm: row.heightCm !== null ? row.heightCm.toNumber() : null,
      emergencyContactName: row.emergencyContactName,
      emergencyContactPhone: row.emergencyContactPhone,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
