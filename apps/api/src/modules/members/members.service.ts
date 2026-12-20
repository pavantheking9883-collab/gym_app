import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, generateUuidV7, runWithTenantContext } from '@gym/database';
import { calculateAgeYearsInKolkata, parseIsoDateOnly } from '@gym/validation';
import { PrismaService } from '../../infra/prisma.service';
import { MemberCodeAllocationService } from './member-code-allocation.service';

export interface MemberOnboardingInput {
  fullName: string;
  dob: string;
  gender?: string;
  heightCm?: number;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  branchId?: string;
}

export interface MemberSelfProfileUpdateInput {
  fullName?: string;
  dob?: string;
  gender?: string | null;
  heightCm?: number | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
}

export interface SafeMemberProfileDto {
  id: string;
  gymId: string;
  branchId: string | null;
  userId: string;
  memberCode: string;
  fullName: string;
  status: string;
  dob: string | null;
  gender: string | null;
  heightCm: number | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class MembersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MemberCodeAllocationService)
    private readonly memberCodeAllocation: MemberCodeAllocationService,
  ) {}

  assertAdultDobKolkata(dobIso: string, now: Date = new Date()): Date {
    const parsed = parseIsoDateOnly(dobIso);
    const age = calculateAgeYearsInKolkata(dobIso, now);
    if (!parsed || age === null || age < 18) {
      throw new BadRequestException({
        errorCode: 'AGE_ELIGIBILITY_FAILED',
        message: 'Member registration is restricted to adults aged 18 and above',
      });
    }
    return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  }

  async getMyProfile(gymId: string, userId: string): Promise<SafeMemberProfileDto> {
    const profile = await runWithTenantContext(this.prisma, gymId, (tx) =>
      tx.memberProfile.findUnique({
        where: { gymId_userId: { gymId, userId } },
      }),
    );

    if (!profile || profile.deletedAt !== null) {
      throw new NotFoundException({
        errorCode: 'MEMBER_PROFILE_NOT_FOUND',
        message: 'Member profile not found',
      });
    }

    return this.toSafeDto(profile);
  }

  async onboardMember(
    gymId: string,
    userId: string,
    input: MemberOnboardingInput,
  ): Promise<SafeMemberProfileDto> {
    const parsedDob = this.assertAdultDobKolkata(input.dob);

    try {
      const created = await runWithTenantContext(this.prisma, gymId, async (tx) => {
        const existing = await tx.memberProfile.findUnique({
          where: { gymId_userId: { gymId, userId } },
          select: { id: true, deletedAt: true },
        });
        if (existing && existing.deletedAt === null) {
          throw new ConflictException({
            errorCode: 'MEMBER_ALREADY_ONBOARDED',
            message: 'Member profile already exists',
          });
        }

        const allocated = await this.memberCodeAllocation.allocateNextMemberCode(tx, gymId);

        const row = await tx.memberProfile.create({
          data: {
            id: generateUuidV7(),
            gymId,
            branchId: input.branchId ?? null,
            userId,
            memberCode: allocated.memberCode,
            fullName: input.fullName,
            status: 'ONBOARDING',
            dob: parsedDob,
            gender: input.gender ?? null,
            heightCm: input.heightCm ?? null,
            emergencyContactName: input.emergencyContactName ?? null,
            emergencyContactPhone: input.emergencyContactPhone ?? null,
          },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId: userId,
            action: 'MEMBER_ONBOARDING_STARTED',
            targetType: 'member_profile',
            targetId: row.id,
            metadata: {
              memberCode: row.memberCode,
              status: row.status,
            },
          },
        });

        return row;
      });

      return this.toSafeDto(created);
    } catch (err: unknown) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException({
          errorCode: 'MEMBER_ALREADY_ONBOARDED',
          message: 'Member profile already exists',
        });
      }
      throw err;
    }
  }

  async updateMyProfile(
    gymId: string,
    userId: string,
    input: MemberSelfProfileUpdateInput,
  ): Promise<SafeMemberProfileDto> {
    const parsedDob = input.dob !== undefined ? this.assertAdultDobKolkata(input.dob) : undefined;

    const updated = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const existing = await tx.memberProfile.findUnique({
        where: { gymId_userId: { gymId, userId } },
        select: { id: true, deletedAt: true },
      });
      if (!existing || existing.deletedAt !== null) {
        throw new NotFoundException({
          errorCode: 'MEMBER_PROFILE_NOT_FOUND',
          message: 'Member profile not found',
        });
      }

      const data: {
        fullName?: string;
        dob?: Date;
        gender?: string | null;
        heightCm?: number | null;
        emergencyContactName?: string | null;
        emergencyContactPhone?: string | null;
      } = {};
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

      const row = await tx.memberProfile.update({
        where: { gymId_id: { gymId, id: existing.id } },
        data,
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'MEMBER_PROFILE_UPDATED',
          targetType: 'member_profile',
          targetId: row.id,
          metadata: { updatedFields },
        },
      });

      return row;
    });

    return this.toSafeDto(updated);
  }

  private toSafeDto(row: {
    id: string;
    gymId: string;
    branchId: string | null;
    userId: string;
    memberCode: string;
    fullName: string;
    status: string;
    dob: Date | null;
    gender: string | null;
    heightCm: { toNumber(): number } | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): SafeMemberProfileDto {
    return {
      id: row.id,
      gymId: row.gymId,
      branchId: row.branchId,
      userId: row.userId,
      memberCode: row.memberCode,
      fullName: row.fullName,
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
