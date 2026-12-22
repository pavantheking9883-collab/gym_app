import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@gym/database';
import type { PrismaService } from '../../infra/prisma.service';
import { MembershipsService } from './memberships.service';

const GYM_ID = '01900000-0000-7000-8000-000000000010';
const MEMBER_ID = '01900000-0000-7000-8000-000000000020';
const ADMIN_ID = '01900000-0000-7000-8000-000000000040';
const SUB_ID = '01900000-0000-7000-8000-000000000060';
const FREEZE_ID = '01900000-0000-7000-8000-000000000070';
const PLAN_ID = '01900000-0000-7000-8000-000000000080';

describe('MembershipsService (unit/mocked — MAB-MED-01)', () => {
  it('locks freeze request row and rejects already-decided retry', async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ id: FREEZE_ID, subscription_id: SUB_ID, status: 'APPROVED' }]),
      membershipFreezeRequest: {
        findFirst: vi.fn().mockResolvedValue({
          id: FREEZE_ID,
          subscriptionId: SUB_ID,
          status: 'APPROVED',
          member: { memberCode: 'TFC-001', fullName: 'Test Member' },
        }),
      },
    };
    const prisma = {
      $transaction: vi.fn(async (cb: (client: unknown) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;
    const service = new MembershipsService(prisma);

    await expect(
      service.decideFreezeRequest(GYM_ID, ADMIN_ID, FREEZE_ID, {
        decision: 'APPROVED',
        decisionReason: 'Duplicate approval retry',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('locks member_profiles row and queues early renewal as UPCOMING after active subscription', async () => {
    const activeEnds = new Date('2027-01-31T06:30:00.000Z');
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([{ id: MEMBER_ID }]),
      membershipSubscription: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({ id: SUB_ID, endsAtExclusive: activeEnds, status: 'ACTIVE' })
          .mockResolvedValueOnce(null),
        create: vi.fn().mockResolvedValue({}),
      },
      membershipHistory: { create: vi.fn().mockResolvedValue({}) },
      memberProfile: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    } as unknown as Prisma.TransactionClient;

    const service = new MembershipsService({} as PrismaService);
    const result = await service.activateOrQueueSubscriptionInTx(tx, {
      gymId: GYM_ID,
      memberId: MEMBER_ID,
      plan: { id: PLAN_ID, durationType: 'CALENDAR_MONTHS', durationValue: 1 },
      orderType: 'RENEWAL',
      netPaidPaise: 150000n,
      actorUserId: ADMIN_ID,
      reason: 'Early renewal verified',
    });

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('UPCOMING');
    expect(result.startsAt.toISOString()).toBe(activeEnds.toISOString());
  });
});
