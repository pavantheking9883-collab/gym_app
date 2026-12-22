import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  FreezeRequestDto,
  MembershipHistoryDto,
  MembershipPlanDto,
  MembershipSubscriptionDto,
  MembershipSubscriptionStatus,
  PlanDurationType,
} from '@gym/types';
import type {
  CreateFreezeRequestInput,
  CreateMembershipPlanInput,
  DecideFreezeRequestInput,
  UpdateMembershipPlanInput,
} from '@gym/validation';
import { generateUuidV7, type Prisma, runWithTenantContext } from '@gym/database';
import { PrismaService } from '../../infra/prisma.service';
import {
  calculateEndsAtExclusive,
  inclusiveDaysBetween,
  toDateOnlyUtc,
} from './membership-duration.util';

@Injectable()
export class MembershipsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private toPlanDto(row: {
    id: string;
    gymId: string;
    branchId: string | null;
    nameEn: string;
    nameTe: string;
    descriptionEn: string | null;
    descriptionTe: string | null;
    durationType: string;
    durationValue: number;
    pricePaise: bigint;
    promoPricePaise: bigint | null;
    effectiveFrom: Date | null;
    effectiveUntil: Date | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): MembershipPlanDto {
    return {
      id: row.id,
      gymId: row.gymId,
      branchId: row.branchId,
      nameEn: row.nameEn,
      nameTe: row.nameTe,
      descriptionEn: row.descriptionEn,
      descriptionTe: row.descriptionTe,
      durationType: row.durationType as PlanDurationType,
      durationValue: row.durationValue,
      pricePaise: Number(row.pricePaise),
      promoPricePaise: row.promoPricePaise !== null ? Number(row.promoPricePaise) : null,
      effectiveFrom: row.effectiveFrom ? row.effectiveFrom.toISOString() : null,
      effectiveUntil: row.effectiveUntil ? row.effectiveUntil.toISOString() : null,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toSubscriptionDto(row: {
    id: string;
    gymId: string;
    memberId: string;
    planId: string;
    status: string;
    startsAt: Date;
    endsAtExclusive: Date;
    netPaidPaise: bigint;
    renewedFromSubscriptionId: string | null;
    createdAt: Date;
    updatedAt: Date;
    member?: { memberCode: string; fullName: string };
    plan: {
      nameEn: string;
      nameTe: string;
      durationType: string;
      durationValue: number;
    };
  }): MembershipSubscriptionDto {
    return {
      id: row.id,
      gymId: row.gymId,
      memberId: row.memberId,
      ...(row.member ? { memberCode: row.member.memberCode, memberName: row.member.fullName } : {}),
      planId: row.planId,
      planNameEn: row.plan.nameEn,
      planNameTe: row.plan.nameTe,
      durationType: row.plan.durationType as PlanDurationType,
      durationValue: row.plan.durationValue,
      status: row.status as MembershipSubscriptionStatus,
      startsAt: row.startsAt.toISOString(),
      endsAtExclusive: row.endsAtExclusive.toISOString(),
      netPaidPaise: Number(row.netPaidPaise),
      renewedFromSubscriptionId: row.renewedFromSubscriptionId,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listPlans(gymId: string, includeInactive = false): Promise<MembershipPlanDto[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.membershipPlan.findMany({
        where: {
          gymId,
          deletedAt: null,
          ...(includeInactive ? {} : { isActive: true }),
        },
        orderBy: [{ isActive: 'desc' }, { pricePaise: 'asc' }],
      });
      return rows.map((r) => this.toPlanDto(r));
    });
  }

  async createPlan(
    gymId: string,
    actorUserId: string,
    input: CreateMembershipPlanInput,
  ): Promise<MembershipPlanDto> {
    if (
      input.promoPricePaise !== undefined &&
      input.promoPricePaise !== null &&
      input.promoPricePaise > input.pricePaise
    ) {
      throw new BadRequestException('Promotional price cannot exceed regular price');
    }

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const id = generateUuidV7();
      const row = await tx.membershipPlan.create({
        data: {
          id,
          gymId,
          nameEn: input.nameEn,
          nameTe: input.nameTe ?? input.nameEn,
          descriptionEn: input.descriptionEn ?? null,
          descriptionTe: input.descriptionTe ?? null,
          durationType: input.durationType,
          durationValue: input.durationValue,
          pricePaise: BigInt(input.pricePaise),
          promoPricePaise:
            input.promoPricePaise !== undefined && input.promoPricePaise !== null
              ? BigInt(input.promoPricePaise)
              : null,
          isActive: input.isActive ?? true,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'MEMBERSHIP_PLAN_CREATED',
          targetType: 'MembershipPlan',
          targetId: id,
          metadata: {
            nameEn: row.nameEn,
            durationType: row.durationType,
            durationValue: row.durationValue,
            pricePaise: Number(row.pricePaise),
          },
        },
      });

      return this.toPlanDto(row);
    });
  }

  async updatePlan(
    gymId: string,
    actorUserId: string,
    planId: string,
    input: UpdateMembershipPlanInput,
  ): Promise<MembershipPlanDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const existing = await tx.membershipPlan.findFirst({
        where: { id: planId, gymId, deletedAt: null },
      });
      if (!existing) {
        throw new NotFoundException('Membership plan not found');
      }

      const nextPrice = input.pricePaise ?? Number(existing.pricePaise);
      const nextPromo =
        input.promoPricePaise !== undefined
          ? input.promoPricePaise
          : existing.promoPricePaise !== null
            ? Number(existing.promoPricePaise)
            : null;
      if (nextPromo !== null && nextPromo > nextPrice) {
        throw new BadRequestException('Promotional price cannot exceed regular price');
      }

      const updated = await tx.membershipPlan.update({
        where: { id: planId },
        data: {
          ...(input.nameEn !== undefined ? { nameEn: input.nameEn } : {}),
          ...(input.nameTe !== undefined ? { nameTe: input.nameTe } : {}),
          ...(input.descriptionEn !== undefined ? { descriptionEn: input.descriptionEn } : {}),
          ...(input.descriptionTe !== undefined ? { descriptionTe: input.descriptionTe } : {}),
          ...(input.durationType !== undefined ? { durationType: input.durationType } : {}),
          ...(input.durationValue !== undefined ? { durationValue: input.durationValue } : {}),
          ...(input.pricePaise !== undefined ? { pricePaise: BigInt(input.pricePaise) } : {}),
          ...(input.promoPricePaise !== undefined
            ? {
                promoPricePaise:
                  input.promoPricePaise !== null ? BigInt(input.promoPricePaise) : null,
              }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'MEMBERSHIP_PLAN_UPDATED',
          targetType: 'MembershipPlan',
          targetId: planId,
          metadata: { isActive: updated.isActive, pricePaise: Number(updated.pricePaise) },
        },
      });

      return this.toPlanDto(updated);
    });
  }

  async getMyMemberships(
    gymId: string,
    userId: string,
  ): Promise<{
    current: MembershipSubscriptionDto | null;
    upcoming: MembershipSubscriptionDto[];
    history: MembershipSubscriptionDto[];
    freezeRequests: FreezeRequestDto[];
    memberCode: string;
    memberName: string;
  }> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({
        where: { gymId, userId },
      });
      if (!member) {
        throw new NotFoundException('Member profile not found');
      }

      const now = new Date();
      const subs = await tx.membershipSubscription.findMany({
        where: { gymId, memberId: member.id },
        include: {
          plan: { select: { nameEn: true, nameTe: true, durationType: true, durationValue: true } },
        },
        orderBy: [{ startsAt: 'desc' }],
      });

      const dtos = subs.map((s) => this.toSubscriptionDto(s));
      const current =
        dtos.find(
          (s) =>
            (s.status === 'ACTIVE' || s.status === 'EXPIRING') &&
            new Date(s.endsAtExclusive).getTime() > now.getTime(),
        ) ?? null;
      const upcoming = dtos.filter((s) => s.status === 'UPCOMING');

      const freezes = await tx.membershipFreezeRequest.findMany({
        where: { gymId, memberId: member.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
      });

      return {
        current,
        upcoming,
        history: dtos,
        freezeRequests: freezes.map((f) => ({
          id: f.id,
          gymId: f.gymId,
          memberId: f.memberId,
          subscriptionId: f.subscriptionId,
          startDate: f.startDate.toISOString().slice(0, 10),
          endDate: f.endDate.toISOString().slice(0, 10),
          freezeDays: f.freezeDays,
          reason: f.reason,
          status: f.status as FreezeRequestDto['status'],
          decisionReason: f.decisionReason,
          reviewedAt: f.reviewedAt ? f.reviewedAt.toISOString() : null,
          createdAt: f.createdAt.toISOString(),
        })),
        memberCode: member.memberCode,
        memberName: member.fullName,
      };
    });
  }

  async listSubscriptions(
    gymId: string,
    query: { status?: MembershipSubscriptionStatus; search?: string; expiringWithinDays?: number },
  ): Promise<MembershipSubscriptionDto[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const where: Prisma.MembershipSubscriptionWhereInput = { gymId };
      if (query.status) {
        where.status = query.status;
      }
      if (query.expiringWithinDays && query.expiringWithinDays > 0) {
        const now = new Date();
        const horizon = new Date(now.getTime() + query.expiringWithinDays * 24 * 60 * 60 * 1000);
        where.status = { in: ['ACTIVE', 'EXPIRING'] };
        where.endsAtExclusive = { gte: now, lte: horizon };
      }
      if (query.search) {
        const term = query.search.trim();
        where.member = {
          OR: [
            { fullName: { contains: term, mode: 'insensitive' } },
            { memberCode: { contains: term, mode: 'insensitive' } },
          ],
        };
      }

      const rows = await tx.membershipSubscription.findMany({
        where,
        include: {
          member: { select: { memberCode: true, fullName: true } },
          plan: { select: { nameEn: true, nameTe: true, durationType: true, durationValue: true } },
        },
        orderBy: [{ endsAtExclusive: 'asc' }],
        take: 100,
      });

      return rows.map((r) => this.toSubscriptionDto(r));
    });
  }

  async getSubscriptionHistory(
    gymId: string,
    subscriptionId: string,
  ): Promise<MembershipHistoryDto[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.membershipHistory.findMany({
        where: { gymId, subscriptionId },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((r) => ({
        id: r.id,
        subscriptionId: r.subscriptionId,
        eventType: r.eventType,
        fromStatus: r.fromStatus as MembershipSubscriptionStatus | null,
        toStatus: r.toStatus as MembershipSubscriptionStatus | null,
        oldPlanId: r.oldPlanId,
        newPlanId: r.newPlanId,
        reason: r.reason,
        createdAt: r.createdAt.toISOString(),
      }));
    });
  }

  async requestFreeze(
    gymId: string,
    userId: string,
    input: CreateFreezeRequestInput,
  ): Promise<FreezeRequestDto> {
    const freezeDays = inclusiveDaysBetween(input.startDate, input.endDate);
    if (freezeDays <= 0 || freezeDays > 90) {
      throw new BadRequestException('Freeze duration must be between 1 and 90 days');
    }

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({ where: { gymId, userId } });
      if (!member) throw new NotFoundException('Member profile not found');

      const sub = await tx.membershipSubscription.findFirst({
        where: { id: input.subscriptionId, gymId, memberId: member.id },
      });
      if (!sub) throw new NotFoundException('Subscription not found');
      if (sub.status !== 'ACTIVE' && sub.status !== 'EXPIRING') {
        throw new ConflictException('Only active memberships can request a freeze');
      }

      const existingPending = await tx.membershipFreezeRequest.findFirst({
        where: { gymId, subscriptionId: sub.id, status: 'PENDING' },
      });
      if (existingPending) {
        throw new ConflictException('A pending freeze request already exists for this membership');
      }

      const created = await tx.membershipFreezeRequest.create({
        data: {
          id: generateUuidV7(),
          gymId,
          memberId: member.id,
          subscriptionId: sub.id,
          startDate: toDateOnlyUtc(input.startDate),
          endDate: toDateOnlyUtc(input.endDate),
          freezeDays,
          reason: input.reason,
          status: 'PENDING',
          requestedByUserId: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'MEMBERSHIP_FREEZE_REQUESTED',
          targetType: 'MembershipFreezeRequest',
          targetId: created.id,
          metadata: { subscriptionId: sub.id, freezeDays },
        },
      });

      return {
        id: created.id,
        gymId: created.gymId,
        memberId: created.memberId,
        memberCode: member.memberCode,
        memberName: member.fullName,
        subscriptionId: created.subscriptionId,
        startDate: created.startDate.toISOString().slice(0, 10),
        endDate: created.endDate.toISOString().slice(0, 10),
        freezeDays: created.freezeDays,
        reason: created.reason,
        status: created.status as FreezeRequestDto['status'],
        decisionReason: null,
        reviewedAt: null,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  async listFreezeRequests(
    gymId: string,
    status?: FreezeRequestDto['status'],
  ): Promise<FreezeRequestDto[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.membershipFreezeRequest.findMany({
        where: { gymId, ...(status ? { status } : {}) },
        include: { member: { select: { memberCode: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return rows.map((f) => ({
        id: f.id,
        gymId: f.gymId,
        memberId: f.memberId,
        memberCode: f.member.memberCode,
        memberName: f.member.fullName,
        subscriptionId: f.subscriptionId,
        startDate: f.startDate.toISOString().slice(0, 10),
        endDate: f.endDate.toISOString().slice(0, 10),
        freezeDays: f.freezeDays,
        reason: f.reason,
        status: f.status as FreezeRequestDto['status'],
        decisionReason: f.decisionReason,
        reviewedAt: f.reviewedAt ? f.reviewedAt.toISOString() : null,
        createdAt: f.createdAt.toISOString(),
      }));
    });
  }

  async decideFreezeRequest(
    gymId: string,
    actorUserId: string,
    requestId: string,
    input: DecideFreezeRequestInput,
  ): Promise<FreezeRequestDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      // Lock freeze request first, then subscription in consistent order (MAB-MED-01)
      const lockedReqs = await tx.$queryRaw<
        Array<{ id: string; subscription_id: string; status: string }>
      >`
        SELECT "id", "subscription_id", "status"
        FROM "membership_freeze_requests"
        WHERE "id" = ${requestId}::uuid AND "gym_id" = ${gymId}::uuid
        FOR UPDATE
      `;
      if (!lockedReqs[0]) throw new NotFoundException('Freeze request not found');

      const req = await tx.membershipFreezeRequest.findFirst({
        where: { id: requestId, gymId },
        include: { member: { select: { memberCode: true, fullName: true } } },
      });
      if (!req) throw new NotFoundException('Freeze request not found');
      if (req.status !== 'PENDING') {
        throw new ConflictException(`Freeze request is already ${req.status}`);
      }

      const now = new Date();
      const updatedReq = await tx.membershipFreezeRequest.update({
        where: { id: requestId },
        data: {
          status: input.decision,
          decisionReason: input.decisionReason,
          reviewedByUserId: actorUserId,
          reviewedAt: now,
        },
      });

      if (input.decision === 'APPROVED') {
        const lockedSubs = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "membership_subscriptions"
          WHERE "id" = ${req.subscriptionId}::uuid AND "gym_id" = ${gymId}::uuid
          FOR UPDATE
        `;
        if (!lockedSubs[0]) throw new NotFoundException('Subscription not found');

        const sub = await tx.membershipSubscription.findFirst({
          where: { id: req.subscriptionId, gymId },
        });
        if (!sub) throw new NotFoundException('Subscription not found');

        const newEndsAt = new Date(
          sub.endsAtExclusive.getTime() + req.freezeDays * 24 * 60 * 60 * 1000,
        );
        await tx.membershipSubscription.update({
          where: { id: sub.id },
          data: { endsAtExclusive: newEndsAt },
        });

        await tx.membershipHistory.create({
          data: {
            id: generateUuidV7(),
            gymId,
            subscriptionId: sub.id,
            actorUserId,
            eventType: 'FREEZE_APPROVED',
            fromStatus: sub.status,
            toStatus: sub.status,
            reason: input.decisionReason,
            metadata: {
              freezeRequestId: requestId,
              freezeDays: req.freezeDays,
              previousEndsAt: sub.endsAtExclusive.toISOString(),
              newEndsAt: newEndsAt.toISOString(),
            },
          },
        });
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: `MEMBERSHIP_FREEZE_${input.decision}`,
          targetType: 'MembershipFreezeRequest',
          targetId: requestId,
          metadata: { subscriptionId: req.subscriptionId, freezeDays: req.freezeDays },
        },
      });

      return {
        id: updatedReq.id,
        gymId: updatedReq.gymId,
        memberId: updatedReq.memberId,
        memberCode: req.member.memberCode,
        memberName: req.member.fullName,
        subscriptionId: updatedReq.subscriptionId,
        startDate: updatedReq.startDate.toISOString().slice(0, 10),
        endDate: updatedReq.endDate.toISOString().slice(0, 10),
        freezeDays: updatedReq.freezeDays,
        reason: updatedReq.reason,
        status: updatedReq.status as FreezeRequestDto['status'],
        decisionReason: updatedReq.decisionReason,
        reviewedAt: updatedReq.reviewedAt ? updatedReq.reviewedAt.toISOString() : null,
        createdAt: updatedReq.createdAt.toISOString(),
      };
    });
  }

  /**
   * Transaction-aware atomic membership activation/queueing used exclusively after
   * verified full payment inside BillingService.
   * Early renewals are strictly queued as UPCOMING starting at the current active endsAtExclusive.
   */
  async activateOrQueueSubscriptionInTx(
    tx: Prisma.TransactionClient,
    params: {
      gymId: string;
      memberId: string;
      plan: { id: string; durationType: string; durationValue: number };
      orderType: 'NEW_PURCHASE' | 'RENEWAL' | 'UPGRADE';
      netPaidPaise: bigint;
      actorUserId: string;
      reason: string;
    },
  ): Promise<{
    id: string;
    status: MembershipSubscriptionStatus;
    startsAt: Date;
    endsAtExclusive: Date;
  }> {
    // Lock member_profiles row to serialize concurrent activations, renewals, and upgrades (MAB-MED-01)
    const lockedMembers = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "member_profiles"
      WHERE "id" = ${params.memberId}::uuid AND "gym_id" = ${params.gymId}::uuid
      FOR UPDATE
    `;
    if (!lockedMembers[0]) {
      throw new NotFoundException('Member profile not found');
    }

    const now = new Date();
    const activeSub = await tx.membershipSubscription.findFirst({
      where: {
        gymId: params.gymId,
        memberId: params.memberId,
        status: { in: ['ACTIVE', 'EXPIRING'] },
        endsAtExclusive: { gt: now },
      },
      orderBy: { endsAtExclusive: 'desc' },
    });

    const latestQueued = await tx.membershipSubscription.findFirst({
      where: {
        gymId: params.gymId,
        memberId: params.memberId,
        status: 'UPCOMING',
      },
      orderBy: { endsAtExclusive: 'desc' },
    });

    let startsAt = now;
    let status: MembershipSubscriptionStatus = 'ACTIVE';
    let renewedFromSubscriptionId: string | null = null;

    if (params.orderType === 'RENEWAL' || (params.orderType === 'NEW_PURCHASE' && activeSub)) {
      const anchor = latestQueued ?? activeSub;
      if (anchor) {
        startsAt = anchor.endsAtExclusive;
        status = 'UPCOMING';
        renewedFromSubscriptionId = anchor.id;
      }
    } else if (params.orderType === 'UPGRADE' && activeSub) {
      await tx.membershipSubscription.update({
        where: { id: activeSub.id },
        data: { status: 'CANCELLED' },
      });
      await tx.membershipHistory.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          subscriptionId: activeSub.id,
          actorUserId: params.actorUserId,
          eventType: 'SUPERSEDED_BY_UPGRADE',
          fromStatus: activeSub.status,
          toStatus: 'CANCELLED',
          oldPlanId: activeSub.planId,
          newPlanId: params.plan.id,
          reason: params.reason,
        },
      });
      renewedFromSubscriptionId = activeSub.id;
    }

    const endsAtExclusive = calculateEndsAtExclusive(
      startsAt,
      params.plan.durationType as PlanDurationType,
      params.plan.durationValue,
    );

    const id = generateUuidV7();
    await tx.membershipSubscription.create({
      data: {
        id,
        gymId: params.gymId,
        memberId: params.memberId,
        planId: params.plan.id,
        status,
        startsAt,
        endsAtExclusive,
        netPaidPaise: params.netPaidPaise,
        renewedFromSubscriptionId,
      },
    });

    await tx.membershipHistory.create({
      data: {
        id: generateUuidV7(),
        gymId: params.gymId,
        subscriptionId: id,
        actorUserId: params.actorUserId,
        eventType: status === 'UPCOMING' ? 'RENEWAL_QUEUED' : 'ACTIVATED',
        fromStatus: null,
        toStatus: status,
        newPlanId: params.plan.id,
        reason: params.reason,
      },
    });

    // Ensure member account is marked ACTIVE upon verified membership activation
    await tx.memberProfile.updateMany({
      where: {
        gymId: params.gymId,
        id: params.memberId,
        status: { in: ['REGISTERED', 'ONBOARDING', 'INACTIVE'] },
      },
      data: { status: 'ACTIVE' },
    });

    return { id, status, startsAt, endsAtExclusive };
  }
}
