import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { decideRefundSchema } from '@gym/validation';
import { describe, expect, it, vi } from 'vitest';
import type { PermissionKey } from '@gym/types';
import type { RbacAuthorizationService } from '../identity/rbac/rbac-authorization.service';
import type { MembershipsService } from '../memberships/memberships.service';
import type { PrismaService } from '../../infra/prisma.service';
import { BillingService } from './billing.service';

const GYM_ID = '01900000-0000-7000-8000-000000000010';
const MEMBER_ID = '01900000-0000-7000-8000-000000000020';
const USER_ID = '01900000-0000-7000-8000-000000000030';
const ADMIN_ID = '01900000-0000-7000-8000-000000000040';
const ORDER_ID = '01900000-0000-7000-8000-000000000050';
const SUB_ID = '01900000-0000-7000-8000-000000000060';
const MEMBERSHIP_SUB_ID = '01900000-0000-7000-8000-000000000061';
const TXN_ID = '01900000-0000-7000-8000-000000000070';
const REFUND_ID = '01900000-0000-7000-8000-000000000080';

function makeHarness(grantedPermissions: PermissionKey[] = []) {
  const tx: Record<string, unknown> = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    $queryRaw: vi.fn(),
    memberProfile: { findFirst: vi.fn() },
    refundRecord: {
      findFirst: vi.fn(),
      findFirstOrThrow: vi.fn(),
      aggregate: vi.fn().mockResolvedValue({ _sum: { amountPaise: 0n } }),
      create: vi.fn(),
      update: vi.fn(),
    },
    paymentOrder: { findFirst: vi.fn(), update: vi.fn() },
    membershipSubscription: { findFirst: vi.fn() },
    attendanceRecord: { count: vi.fn().mockResolvedValue(0) },
    paymentTransaction: { create: vi.fn() },
    manualUpiSubmission: { findFirst: vi.fn(), update: vi.fn() },
    receipt: { create: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };

  const prisma = {
    $transaction: vi.fn(async (cb: (client: unknown) => Promise<unknown>) => cb(tx)),
  } as unknown as PrismaService;

  const memberships = {
    activateOrQueueSubscriptionInTx: vi.fn().mockResolvedValue({
      id: MEMBERSHIP_SUB_ID,
      status: 'ACTIVE',
      startsAt: new Date(),
      endsAtExclusive: new Date(Date.now() + 30 * 86400_000),
    }),
  } as unknown as MembershipsService;

  const rbac = {
    getUserAuthoritativeRbac: vi.fn().mockResolvedValue({
      roles: [],
      permissions: new Set<PermissionKey>(grantedPermissions),
      tokenEpoch: 1,
    }),
    recordAuthorizationFailure: vi.fn().mockResolvedValue(undefined),
  } as unknown as RbacAuthorizationService;

  return { service: new BillingService(prisma, memberships, rbac), tx, memberships, rbac };
}

function mockLockedRefundAndTxn(tx: Record<string, unknown>) {
  (tx.$queryRaw as ReturnType<typeof vi.fn>)
    .mockResolvedValueOnce([
      {
        id: REFUND_ID,
        transaction_id: TXN_ID,
        status: 'REQUESTED',
        amount_paise: 50000n,
        payout_utr: null,
      },
    ])
    .mockResolvedValueOnce([
      {
        id: TXN_ID,
        order_id: ORDER_ID,
        amount_paise: 100000n,
        status: 'CAPTURED',
      },
    ]);
}

describe('BillingService (unit/mocked — MAB-HIGH-01/02/03)', () => {
  it('MAB-HIGH-03: decideRefundSchema rejects client-supplied isException flag', () => {
    expect(decideRefundSchema.safeParse({ decision: 'APPROVED', isException: true }).success).toBe(
      false,
    );
    expect(decideRefundSchema.safeParse({ decision: 'APPROVED', isException: false }).success).toBe(
      false,
    );
  });

  it('MAB-HIGH-01: rejects cross-member refund request without disclosing order data', async () => {
    const { service, tx } = makeHarness();
    (tx.memberProfile as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: MEMBER_ID,
    });
    (tx.refundRecord as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue(null);
    (tx.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: TXN_ID, order_id: ORDER_ID, amount_paise: 150000n, status: 'CAPTURED' },
    ]);
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue(null);

    await expect(
      service.requestRefund(GYM_ID, USER_ID, {
        transactionId: TXN_ID,
        amountPaise: 50000,
        reason: 'Member cancellation request',
        idempotencyKey: 'ref-key-0001',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('MAB-HIGH-01: rejects refund request when cumulative pending+settled refunds exceed captured amount', async () => {
    const { service, tx } = makeHarness();
    (tx.memberProfile as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: MEMBER_ID,
    });
    (tx.refundRecord as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue(null);
    (tx.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValue([
      { id: TXN_ID, order_id: ORDER_ID, amount_paise: 100000n, status: 'CAPTURED' },
    ]);
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: ORDER_ID,
      memberId: MEMBER_ID,
    });
    (tx.refundRecord as { aggregate: ReturnType<typeof vi.fn> }).aggregate.mockResolvedValue({
      _sum: { amountPaise: 70000n },
    });

    await expect(
      service.requestRefund(GYM_ID, USER_ID, {
        transactionId: TXN_ID,
        amountPaise: 40000,
        reason: 'Second refund attempt over cap',
        idempotencyKey: 'ref-key-0002',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('MAB-HIGH-02: rejects duplicate retry of already-finalized submission', async () => {
    const { service, tx } = makeHarness();
    (tx.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { id: SUB_ID, order_id: ORDER_ID, status: 'APPROVED' },
    ]);
    (tx.manualUpiSubmission as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue(
      {
        id: SUB_ID,
        orderId: ORDER_ID,
        status: 'APPROVED',
        member: { memberCode: 'TFC-001', fullName: 'Test Member' },
      },
    );

    await expect(
      service.verifyManualUpi(GYM_ID, ADMIN_ID, SUB_ID, {
        decision: 'APPROVE',
        verifiedAmountPaise: 150000,
        bankReference: 'UTR123456',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('MAB-HIGH-02: flags excess payment without activating membership or issuing receipt', async () => {
    const { service, tx, memberships } = makeHarness();
    (tx.$queryRaw as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce([{ id: SUB_ID, order_id: ORDER_ID, status: 'PENDING_VERIFICATION' }])
      .mockResolvedValueOnce([{ id: ORDER_ID }]);

    (tx.manualUpiSubmission as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue(
      {
        id: SUB_ID,
        gymId: GYM_ID,
        memberId: MEMBER_ID,
        orderId: ORDER_ID,
        submissionCode: 'UPI-TEST',
        payableAmountPaise: 100000n,
        submittedAmountPaise: 120000n,
        verifiedAmountPaise: 0n,
        utrReference: 'UTR999999',
        paidAt: new Date(),
        screenshotObjectKey: null,
        status: 'PENDING_VERIFICATION',
        resolutionType: null,
        rejectionReason: null,
        reviewedAt: null,
        createdAt: new Date(),
        member: { memberCode: 'TFC-001', fullName: 'Test Member' },
      },
    );

    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: ORDER_ID,
      memberId: MEMBER_ID,
      orderType: 'NEW_PURCHASE',
      status: 'PENDING',
      payableAmountPaise: 100000n,
      verifiedAmountPaise: 0n,
      plan: { id: 'p1', durationType: 'CALENDAR_MONTHS', durationValue: 1 },
    });

    (tx.manualUpiSubmission as { update: ReturnType<typeof vi.fn> }).update.mockResolvedValue({
      id: SUB_ID,
      gymId: GYM_ID,
      memberId: MEMBER_ID,
      orderId: ORDER_ID,
      submissionCode: 'UPI-TEST',
      payableAmountPaise: 100000n,
      submittedAmountPaise: 120000n,
      verifiedAmountPaise: 120000n,
      utrReference: 'UTR999999',
      paidAt: new Date(),
      screenshotObjectKey: null,
      status: 'EXCESS_PAYMENT_REVIEW',
      resolutionType: 'EXCESS_MANUAL_REVIEW_NO_WALLET_NO_ACTIVATION',
      rejectionReason: null,
      reviewedAt: new Date(),
      createdAt: new Date(),
      member: { memberCode: 'TFC-001', fullName: 'Test Member' },
    });

    const result = await service.verifyManualUpi(GYM_ID, ADMIN_ID, SUB_ID, {
      decision: 'APPROVE',
      verifiedAmountPaise: 120000,
      bankReference: 'UTR999999',
    });

    expect(result.submission.status).toBe('EXCESS_PAYMENT_REVIEW');
    expect(result.receipt).toBeNull();
    expect(result.activatedSubscriptionId).toBeNull();
    expect(
      memberships.activateOrQueueSubscriptionInTx as ReturnType<typeof vi.fn>,
    ).not.toHaveBeenCalled();
    expect((tx.receipt as { create: ReturnType<typeof vi.fn> }).create).not.toHaveBeenCalled();
  });

  it('MAB-HIGH-03: blocks post-grace exceptional refund when caller lacks refund:approve_exception', async () => {
    const { service, tx, rbac } = makeHarness(['refund:approve']);
    mockLockedRefundAndTxn(tx);
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: ORDER_ID,
      subscriptionId: MEMBERSHIP_SUB_ID,
      status: 'PAID',
    });
    (
      tx.membershipSubscription as { findFirst: ReturnType<typeof vi.fn> }
    ).findFirst.mockResolvedValue({
      id: MEMBERSHIP_SUB_ID,
      startsAt: new Date(Date.now() - 72 * 60 * 60 * 1000),
      status: 'ACTIVE',
    });
    (tx.attendanceRecord as { count: ReturnType<typeof vi.fn> }).count.mockResolvedValue(1);

    await expect(
      service.decideRefund(GYM_ID, ADMIN_ID, REFUND_ID, { decision: 'APPROVED' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(rbac.recordAuthorizationFailure as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
  });

  it('MAB-HIGH-03: allows exceptional refund when caller has authoritative refund:approve_exception', async () => {
    const { service, tx } = makeHarness(['refund:approve', 'refund:approve_exception']);
    mockLockedRefundAndTxn(tx);
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: ORDER_ID,
      subscriptionId: MEMBERSHIP_SUB_ID,
      status: 'PAID',
    });
    (
      tx.membershipSubscription as { findFirst: ReturnType<typeof vi.fn> }
    ).findFirst.mockResolvedValue({
      id: MEMBERSHIP_SUB_ID,
      startsAt: new Date(Date.now() - 72 * 60 * 60 * 1000),
      status: 'ACTIVE',
    });
    (tx.attendanceRecord as { count: ReturnType<typeof vi.fn> }).count.mockResolvedValue(2);
    (tx.refundRecord as { update: ReturnType<typeof vi.fn> }).update.mockResolvedValue({
      id: REFUND_ID,
      gymId: GYM_ID,
      transactionId: TXN_ID,
      amountPaise: 50000n,
      status: 'APPROVED',
      reason: 'Exception approved by owner',
      payoutUtr: null,
      requestedByUserId: USER_ID,
      approvedAt: new Date(),
      settledAt: null,
      createdAt: new Date(),
    });

    const res = await service.decideRefund(GYM_ID, ADMIN_ID, REFUND_ID, { decision: 'APPROVED' });
    expect(res.status).toBe('APPROVED');
  });

  it('MAB-HIGH-03: fails closed when order evidence is missing', async () => {
    const { service, tx } = makeHarness(['refund:approve']);
    mockLockedRefundAndTxn(tx);
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue(null);

    await expect(
      service.decideRefund(GYM_ID, ADMIN_ID, REFUND_ID, { decision: 'APPROVED' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('MAB-HIGH-03: allows unactivated/duplicate payment refund under ordinary refund:approve', async () => {
    const { service, tx } = makeHarness(['refund:approve']);
    mockLockedRefundAndTxn(tx);
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: ORDER_ID,
      subscriptionId: null,
      status: 'PAID',
    });
    (tx.refundRecord as { update: ReturnType<typeof vi.fn> }).update.mockResolvedValue({
      id: REFUND_ID,
      gymId: GYM_ID,
      transactionId: TXN_ID,
      amountPaise: 50000n,
      status: 'APPROVED',
      reason: 'Duplicate unactivated payment',
      payoutUtr: null,
      requestedByUserId: USER_ID,
      approvedAt: new Date(),
      settledAt: null,
      createdAt: new Date(),
    });

    const res = await service.decideRefund(GYM_ID, ADMIN_ID, REFUND_ID, { decision: 'APPROVED' });
    expect(res.status).toBe('APPROVED');
  });

  it('MAB-HIGH-03: rejects settling refund as REFUNDED without payoutUtr', async () => {
    const { service } = makeHarness(['refund:approve', 'refund:approve_exception']);
    await expect(
      service.decideRefund(GYM_ID, ADMIN_ID, REFUND_ID, {
        decision: 'REFUNDED',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('MAB-HIGH-03: handles idempotent retry on already-settled refund with matching payoutUtr without double increment', async () => {
    const { service, tx } = makeHarness(['refund:approve']);
    const settledRow = {
      id: REFUND_ID,
      gymId: GYM_ID,
      transactionId: TXN_ID,
      amountPaise: 50000n,
      status: 'REFUNDED',
      reason: 'Duplicate payment',
      payoutUtr: 'PAYOUT12345',
      requestedByUserId: USER_ID,
      approvedAt: new Date(),
      settledAt: new Date(),
      createdAt: new Date(),
    };

    (tx.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      {
        id: REFUND_ID,
        transaction_id: TXN_ID,
        status: 'REFUNDED',
        amount_paise: 50000n,
        payout_utr: 'PAYOUT12345',
      },
    ]);
    (
      tx.refundRecord as { findFirstOrThrow: ReturnType<typeof vi.fn> }
    ).findFirstOrThrow.mockResolvedValue(settledRow);

    const res = await service.decideRefund(GYM_ID, ADMIN_ID, REFUND_ID, {
      decision: 'REFUNDED',
      payoutUtr: 'payout12345',
    });

    expect(res.status).toBe('REFUNDED');
    expect((tx.paymentOrder as { update: ReturnType<typeof vi.fn> }).update).not.toHaveBeenCalled();
  });

  it('MAB-MED-03: rejects cross-member idempotency key reuse without disclosing other member order', async () => {
    const { service, tx } = makeHarness();
    (tx.memberProfile as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: MEMBER_ID,
    });
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: ORDER_ID,
      gymId: GYM_ID,
      memberId: '01900000-0000-7000-8000-999999999999',
      planId: '01900000-0000-7000-8000-0000000000aa',
      orderType: 'NEW_PURCHASE',
      plan: { nameEn: 'Monthly' },
    });

    await expect(
      service.createMembershipOrder(GYM_ID, USER_ID, {
        planId: '01900000-0000-7000-8000-0000000000aa',
        orderType: 'NEW_PURCHASE',
        idempotencyKey: 'shared-idem-key-01',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('MAB-MED-03: rejects same-member idempotency key reuse with different planId/orderType', async () => {
    const { service, tx } = makeHarness();
    (tx.memberProfile as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: MEMBER_ID,
    });
    (tx.paymentOrder as { findFirst: ReturnType<typeof vi.fn> }).findFirst.mockResolvedValue({
      id: ORDER_ID,
      gymId: GYM_ID,
      memberId: MEMBER_ID,
      planId: '01900000-0000-7000-8000-0000000000aa',
      orderType: 'NEW_PURCHASE',
      plan: { nameEn: 'Monthly' },
    });

    await expect(
      service.createMembershipOrder(GYM_ID, USER_ID, {
        planId: '01900000-0000-7000-8000-0000000000bb',
        orderType: 'RENEWAL',
        idempotencyKey: 'same-member-idem-01',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
