import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, generateUuidV7, runWithTenantContext } from '@gym/database';
import type {
  AdminMemberDetailDto,
  AdminMemberSummaryDto,
  Locale,
  MemberAccountStatus,
  MemberAuditHistoryItemDto,
  PaginatedMembersResponseDto,
  RoleCode,
  TrainerAssignmentDto,
} from '@gym/types';
import {
  type AdminCreateMemberInput,
  type AdminMemberListQuery,
  type AdminUpdateMemberInput,
  parseIsoDateOnly,
} from '@gym/validation';
import { PrismaService } from '../../infra/prisma.service';
import { MemberCodeAllocationService } from './member-code-allocation.service';
import { MembersService } from './members.service';

const IST_OFFSET_MS = 330 * 60 * 1000;

function istDateBoundaryUtc(dateIso: string, addDays = 0): Date {
  const parsed = parseIsoDateOnly(dateIso);
  if (!parsed) {
    throw new BadRequestException({
      errorCode: 'INVALID_DATE_FILTER',
      message: 'Invalid calendar date filter',
    });
  }
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + addDays) - IST_OFFSET_MS);
}

const ALLOWED_ADMIN_STATUS_TRANSITIONS: Record<
  MemberAccountStatus,
  ReadonlySet<MemberAccountStatus>
> = {
  LEAD: new Set<MemberAccountStatus>(['REGISTERED', 'ONBOARDING']),
  REGISTERED: new Set<MemberAccountStatus>(['ONBOARDING']),
  ONBOARDING: new Set<MemberAccountStatus>(),
  ACTIVE: new Set<MemberAccountStatus>(),
  INACTIVE: new Set<MemberAccountStatus>(),
  SUSPENDED: new Set<MemberAccountStatus>(),
};

@Injectable()
export class MembersAdminService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MemberCodeAllocationService)
    private readonly memberCodeAllocation: MemberCodeAllocationService,
    @Inject(MembersService) private readonly membersService: MembersService,
  ) {}

  async listMembers(
    gymId: string,
    query: AdminMemberListQuery,
  ): Promise<PaginatedMembersResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.MemberProfileWhereInput = {
      gymId,
      deletedAt: null,
    };

    if (query.status) {
      where.status = query.status;
    }

    if (query.branchId) {
      where.branchId = query.branchId;
    }

    if (query.registeredFrom || query.registeredTo) {
      where.createdAt = {
        ...(query.registeredFrom ? { gte: istDateBoundaryUtc(query.registeredFrom, 0) } : {}),
        ...(query.registeredTo ? { lt: istDateBoundaryUtc(query.registeredTo, 1) } : {}),
      };
    }

    const searchTerm = query.search?.trim();
    if (searchTerm) {
      where.OR = [
        { fullName: { contains: searchTerm, mode: 'insensitive' } },
        { memberCode: { contains: searchTerm, mode: 'insensitive' } },
        { user: { phone: { contains: searchTerm } } },
      ];
    }

    const { total, rows } = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const [count, list] = await Promise.all([
        tx.memberProfile.count({ where }),
        tx.memberProfile.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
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
        }),
      ]);
      return { total: count, rows: list };
    });

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      items: rows.map((row) => this.toSummaryDto(row)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async getMemberDetail(gymId: string, memberId: string): Promise<AdminMemberDetailDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const row = await tx.memberProfile.findUnique({
        where: { gymId_id: { gymId, id: memberId } },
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
          deletedAt: true,
          branch: { select: { name: true } },
          user: { select: { phone: true, email: true, preferredLocale: true, isActive: true } },
        },
      });

      if (!row || row.deletedAt !== null) {
        throw new NotFoundException({
          errorCode: 'MEMBER_PROFILE_NOT_FOUND',
          message: 'Member profile not found',
        });
      }

      const [auditRows, assignmentRows] = await Promise.all([
        tx.auditLog.findMany({
          where: {
            gymId,
            targetType: 'member_profile',
            targetId: row.id,
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: {
            id: true,
            action: true,
            actorUserId: true,
            metadata: true,
            createdAt: true,
          },
        }),
        tx.trainerAssignment.findMany({
          where: { gymId, memberId: row.id },
          orderBy: { assignedAt: 'desc' },
          take: 25,
          select: {
            id: true,
            gymId: true,
            trainerId: true,
            memberId: true,
            isActive: true,
            assignedAt: true,
            unassignedAt: true,
            trainer: { select: { fullName: true } },
          },
        }),
      ]);

      const registrationHistory: MemberAuditHistoryItemDto[] = auditRows.map((entry) => ({
        id: entry.id,
        action: entry.action,
        actorUserId: entry.actorUserId,
        metadata:
          entry.metadata && typeof entry.metadata === 'object' && !Array.isArray(entry.metadata)
            ? (entry.metadata as Record<string, unknown>)
            : null,
        createdAt: entry.createdAt.toISOString(),
      }));

      const trainerAssignments: TrainerAssignmentDto[] = assignmentRows.map((a) => ({
        id: a.id,
        gymId: a.gymId,
        trainerId: a.trainerId,
        trainerName: a.trainer.fullName,
        memberId: a.memberId,
        isActive: a.isActive,
        assignedAt: a.assignedAt.toISOString(),
        unassignedAt: a.unassignedAt ? a.unassignedAt.toISOString() : null,
      }));

      return {
        ...this.toSummaryDto(row),
        preferredLocale: (row.user.preferredLocale === 'te' ? 'te' : 'en') as Locale,
        isUserActive: row.user.isActive,
        registrationHistory,
        trainerAssignments,
      };
    });
  }

  async createMember(
    gymId: string,
    actorUserId: string,
    input: AdminCreateMemberInput,
  ): Promise<AdminMemberSummaryDto> {
    if (input.status !== 'LEAD' && input.dob === undefined) {
      throw new BadRequestException({
        errorCode: 'DOB_REQUIRED',
        message: 'Date of birth is required for member registration and onboarding',
      });
    }

    const parsedDob =
      input.dob !== undefined ? this.membersService.assertAdultDobKolkata(input.dob) : null;

    try {
      return await runWithTenantContext(this.prisma, gymId, async (tx) => {
        let branchName: string | null = null;
        if (input.branchId) {
          const branch = await tx.branch.findUnique({
            where: { gymId_id: { gymId, id: input.branchId } },
            select: { id: true, name: true, isActive: true },
          });
          if (!branch || !branch.isActive) {
            throw new BadRequestException({
              errorCode: 'INVALID_BRANCH',
              message: 'Selected branch was not found in this gym',
            });
          }
          branchName = branch.name;
        }

        const existingUser = await tx.user.findUnique({
          where: { gymId_phone: { gymId, phone: input.phone } },
          select: {
            id: true,
            deletedAt: true,
            phone: true,
            email: true,
            memberProfile: { select: { id: true, deletedAt: true } },
            userRoles: {
              where: { revokedAt: null },
              select: { role: { select: { code: true } } },
            },
          },
        });

        let userId: string;
        let resolvedEmail: string | null = input.email ?? null;

        if (existingUser) {
          if (existingUser.deletedAt !== null) {
            throw new ConflictException({
              errorCode: 'USER_ACCOUNT_ARCHIVED',
              message: 'Phone number belongs to an archived user account',
            });
          }
          if (existingUser.memberProfile && existingUser.memberProfile.deletedAt === null) {
            throw new ConflictException({
              errorCode: 'MEMBER_ALREADY_EXISTS',
              message: 'A member profile already exists for this phone number',
            });
          }
          const activeRoles = existingUser.userRoles.map((ur) => ur.role.code as RoleCode);
          if (activeRoles.some((role) => role !== 'MEMBER')) {
            throw new ConflictException({
              errorCode: 'PHONE_BELONGS_TO_STAFF',
              message: 'Phone number belongs to a staff or trainer account',
            });
          }
          userId = existingUser.id;
          resolvedEmail = existingUser.email ?? resolvedEmail;
        } else {
          const memberRole = await tx.role.findUnique({
            where: { code: 'MEMBER' },
            select: { id: true },
          });
          if (!memberRole) {
            throw new Error('MEMBER role is not seeded in database');
          }

          userId = generateUuidV7();
          await tx.user.create({
            data: {
              id: userId,
              gymId,
              phone: input.phone,
              email: resolvedEmail,
              preferredLocale: input.preferredLocale ?? 'en',
              isActive: true,
              mfaRequired: false,
              mfaEnabled: false,
            },
          });

          await tx.userRole.create({
            data: {
              id: generateUuidV7(),
              gymId,
              userId,
              roleId: memberRole.id,
              assignedByUserId: actorUserId,
            },
          });
        }

        const allocated = await this.memberCodeAllocation.allocateNextMemberCode(tx, gymId);

        const created = await tx.memberProfile.create({
          data: {
            id: generateUuidV7(),
            gymId,
            branchId: input.branchId ?? null,
            userId,
            memberCode: allocated.memberCode,
            fullName: input.fullName,
            status: input.status,
            dob: parsedDob,
            gender: input.gender ?? null,
            heightCm: input.heightCm ?? null,
            emergencyContactName: input.emergencyContactName ?? null,
            emergencyContactPhone: input.emergencyContactPhone ?? null,
          },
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
          },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId,
            action: input.status === 'LEAD' ? 'MEMBER_LEAD_CREATED' : 'MEMBER_REGISTERED_BY_ADMIN',
            targetType: 'member_profile',
            targetId: created.id,
            metadata: {
              memberCode: created.memberCode,
              status: created.status,
              branchId: created.branchId,
            },
          },
        });

        return this.toSummaryDto({
          ...created,
          branch: branchName ? { name: branchName } : null,
          user: { phone: input.phone, email: resolvedEmail },
        });
      });
    } catch (err: unknown) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException({
          errorCode: 'MEMBER_CONFLICT',
          message: 'Phone number or email is already registered in this gym',
        });
      }
      throw err;
    }
  }

  async updateMember(
    gymId: string,
    actorUserId: string,
    memberId: string,
    input: AdminUpdateMemberInput,
  ): Promise<AdminMemberSummaryDto> {
    const parsedDob =
      input.dob !== undefined ? this.membersService.assertAdultDobKolkata(input.dob) : undefined;

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const existing = await tx.memberProfile.findUnique({
        where: { gymId_id: { gymId, id: memberId } },
        select: {
          id: true,
          status: true,
          dob: true,
          deletedAt: true,
        },
      });

      if (!existing || existing.deletedAt !== null) {
        throw new NotFoundException({
          errorCode: 'MEMBER_PROFILE_NOT_FOUND',
          message: 'Member profile not found',
        });
      }

      if (input.status !== undefined && input.status !== existing.status) {
        const allowedTargets = ALLOWED_ADMIN_STATUS_TRANSITIONS[existing.status];
        if (!allowedTargets.has(input.status)) {
          throw new BadRequestException({
            errorCode: 'INVALID_STATUS_TRANSITION',
            message: `Cannot transition member status from ${existing.status} to ${input.status}`,
          });
        }
        if (existing.dob === null && parsedDob === undefined) {
          throw new BadRequestException({
            errorCode: 'DOB_REQUIRED_FOR_ONBOARDING',
            message: 'Adult date of birth is required before advancing a lead to onboarding',
          });
        }
      }

      if (input.branchId !== undefined && input.branchId !== null) {
        const branch = await tx.branch.findUnique({
          where: { gymId_id: { gymId, id: input.branchId } },
          select: { id: true, isActive: true },
        });
        if (!branch || !branch.isActive) {
          throw new BadRequestException({
            errorCode: 'INVALID_BRANCH',
            message: 'Selected branch was not found in this gym',
          });
        }
      }

      const data: Prisma.MemberProfileUncheckedUpdateInput = {};
      const updatedFields: string[] = [];

      if (input.fullName !== undefined) {
        data.fullName = input.fullName;
        updatedFields.push('fullName');
      }
      if (parsedDob !== undefined) {
        data.dob = parsedDob;
        updatedFields.push('dob');
      }
      if (input.gender !== undefined) {
        data.gender = input.gender;
        updatedFields.push('gender');
      }
      if (input.heightCm !== undefined) {
        data.heightCm = input.heightCm;
        updatedFields.push('heightCm');
      }
      if (input.emergencyContactName !== undefined) {
        data.emergencyContactName = input.emergencyContactName;
        updatedFields.push('emergencyContactName');
      }
      if (input.emergencyContactPhone !== undefined) {
        data.emergencyContactPhone = input.emergencyContactPhone;
        updatedFields.push('emergencyContactPhone');
      }
      if (input.branchId !== undefined) {
        data.branchId = input.branchId;
        updatedFields.push('branchId');
      }
      if (input.status !== undefined && input.status !== existing.status) {
        data.status = input.status;
        updatedFields.push('status');
      }

      const updated = await tx.memberProfile.update({
        where: { gymId_id: { gymId, id: existing.id } },
        data,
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
          gymId,
          actorUserId,
          action: 'MEMBER_PROFILE_UPDATED',
          targetType: 'member_profile',
          targetId: updated.id,
          metadata: {
            updatedFields,
            ...(input.status !== undefined && input.status !== existing.status
              ? { previousStatus: existing.status, newStatus: updated.status }
              : {}),
          },
        },
      });

      return this.toSummaryDto(updated);
    });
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
