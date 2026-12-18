import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { generateUuidV7, runWithTenantContext } from './tenant-context.js';

describe('M2-A Schema, Constraints, Immutability & Tenant RLS (Live PostgreSQL)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();

  const userA = generateUuidV7();
  const userB = generateUuidV7();
  const memberA = generateUuidV7();
  const memberB = generateUuidV7();
  const planA = generateUuidV7();
  const planB = generateUuidV7();
  const subA = generateUuidV7();
  const subB = generateUuidV7();
  const upiCfgA = generateUuidV7();
  const upiCfgB = generateUuidV7();
  const orderA = generateUuidV7();
  const orderB = generateUuidV7();
  const txA = generateUuidV7();
  const txB = generateUuidV7();

  const startDate = new Date('2026-01-01T00:00:00+05:30');
  const endDate = new Date('2026-04-01T00:00:00+05:30');

  beforeAll(async () => {
    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'M2A Gym Alpha', slug: `m2a-alpha-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'M2A Gym Beta', slug: `m2a-beta-${gymB.slice(0, 8)}` },
      ],
    });

    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.user.create({
        data: { id: userA, gymId: gymA, phone: '+919000000001' },
      });
      await tx.memberProfile.create({
        data: {
          id: memberA,
          gymId: gymA,
          userId: userA,
          memberCode: 'MEM-A-001',
          fullName: 'Member Alpha',
          status: 'ACTIVE',
        },
      });
      await tx.memberConsent.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          memberId: memberA,
          consentType: 'DPDP',
          version: 'v1',
        },
      });
      await tx.membershipPlan.create({
        data: {
          id: planA,
          gymId: gymA,
          nameEn: 'Basic 90D',
          nameTe: 'బేసిక్ 90D',
          durationType: 'FIXED_DAYS',
          durationValue: 90,
          pricePaise: 300000n,
        },
      });
      await tx.membershipSubscription.create({
        data: {
          id: subA,
          gymId: gymA,
          memberId: memberA,
          planId: planA,
          status: 'ACTIVE',
          startsAt: startDate,
          endsAtExclusive: endDate,
          netPaidPaise: 300000n,
        },
      });
      await tx.membershipHistory.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          subscriptionId: subA,
          eventType: 'SUBSCRIPTION_ACTIVATED',
          toStatus: 'ACTIVE',
        },
      });
      await tx.gymUpiConfig.create({
        data: {
          id: upiCfgA,
          gymId: gymA,
          businessDisplayName: 'Alpha Gym',
          upiVpa: 'alpha@upi',
          qrMediaObjectKey: `verified/${gymA}/qr.png`,
          whatsappNumber: '+919000000009',
          createdByUserId: userA,
        },
      });
      await tx.paymentOrder.create({
        data: {
          id: orderA,
          gymId: gymA,
          memberId: memberA,
          planId: planA,
          subscriptionId: subA,
          status: 'PENDING',
          payableAmountPaise: 300000n,
          remainingDuePaise: 300000n,
          idempotencyKey: 'order-a-1',
        },
      });
      await tx.paymentTransaction.create({
        data: {
          id: txA,
          gymId: gymA,
          orderId: orderA,
          provider: 'MANUAL_UPI',
          externalReference: 'UTR-A-100',
          amountPaise: 300000n,
          status: 'CAPTURED',
        },
      });
      await tx.receipt.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          memberId: memberA,
          orderId: orderA,
          receiptNumber: 'RCPT-A-001',
          amountReceivedPaise: 300000n,
          paymentMethod: 'MANUAL_UPI',
          paymentReference: 'UTR-A-100',
        },
      });
    });

    await runWithTenantContext(appPrisma, gymB, async (tx) => {
      await tx.user.create({
        data: { id: userB, gymId: gymB, phone: '+919000000002' },
      });
      await tx.memberProfile.create({
        data: {
          id: memberB,
          gymId: gymB,
          userId: userB,
          memberCode: 'MEM-B-001',
          fullName: 'Member Beta',
          status: 'ACTIVE',
        },
      });
      await tx.membershipPlan.create({
        data: {
          id: planB,
          gymId: gymB,
          nameEn: 'Basic 90D',
          nameTe: 'బేసిక్ 90D',
          durationType: 'FIXED_DAYS',
          durationValue: 90,
          pricePaise: 300000n,
        },
      });
      await tx.membershipSubscription.create({
        data: {
          id: subB,
          gymId: gymB,
          memberId: memberB,
          planId: planB,
          status: 'ACTIVE',
          startsAt: startDate,
          endsAtExclusive: endDate,
          netPaidPaise: 300000n,
        },
      });
      await tx.gymUpiConfig.create({
        data: {
          id: upiCfgB,
          gymId: gymB,
          businessDisplayName: 'Beta Gym',
          upiVpa: 'beta@upi',
          qrMediaObjectKey: `verified/${gymB}/qr.png`,
          whatsappNumber: '+919000000008',
          createdByUserId: userB,
        },
      });
      await tx.paymentOrder.create({
        data: {
          id: orderB,
          gymId: gymB,
          memberId: memberB,
          planId: planB,
          subscriptionId: subB,
          status: 'PENDING',
          payableAmountPaise: 300000n,
          remainingDuePaise: 300000n,
          idempotencyKey: 'order-b-1',
        },
      });
      await tx.paymentTransaction.create({
        data: {
          id: txB,
          gymId: gymB,
          orderId: orderB,
          provider: 'MANUAL_UPI',
          externalReference: 'UTR-B-100',
          amountPaise: 300000n,
          status: 'CAPTURED',
        },
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('verifies FORCE ROW LEVEL SECURITY on all 18 M2 tenant-scoped tables', async () => {
    const tables = await migratorPrisma.$queryRaw<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >`
      SELECT relname, relrowsecurity, relforcerowsecurity
      FROM pg_class
      WHERE relname IN (
        'branches', 'users', 'user_roles', 'refresh_tokens', 'user_mfa_secrets',
        'member_profiles', 'member_consents', 'trainer_profiles', 'trainer_assignments',
        'membership_plans', 'membership_subscriptions', 'membership_history',
        'gym_upi_configs', 'payment_orders', 'manual_upi_submissions',
        'payment_transactions', 'refund_records', 'receipts'
      )
    `;
    expect(tables).toHaveLength(18);
    for (const t of tables) {
      expect(t.relrowsecurity).toBe(true);
      expect(t.relforcerowsecurity).toBe(true);
    }
  });

  it('enforces cross-tenant SELECT, INSERT, UPDATE, DELETE isolation on M2 tables', async () => {
    const membersInA = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.memberProfile.findMany(),
    );
    expect(membersInA.map((m) => m.id)).toEqual([memberA]);

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentOrder.create({
          data: {
            id: generateUuidV7(),
            gymId: gymB,
            memberId: memberB,
            planId: planB,
            payableAmountPaise: 100000n,
            remainingDuePaise: 100000n,
            idempotencyKey: 'cross-insert',
          },
        }),
      ),
    ).rejects.toThrow();

    const updated = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.paymentOrder.updateMany({ where: { id: orderB }, data: { payableAmountPaise: 1n } }),
    );
    expect(updated.count).toBe(0);

    const deleted = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.membershipPlan.deleteMany({ where: { id: planB } }),
    );
    expect(deleted.count).toBe(0);
  });

  it('fails closed on missing or invalid tenant context and cleans up on rollback', async () => {
    expect(await appPrisma.memberProfile.findMany()).toHaveLength(0);
    expect(await appPrisma.paymentOrder.findMany()).toHaveLength(0);

    await expect(
      runWithTenantContext(appPrisma, 'invalid-uuid', (tx) => tx.memberProfile.findMany()),
    ).rejects.toThrow(/Invalid gymId UUID/);

    await expect(
      runWithTenantContext(appPrisma, gymA, async (tx) => {
        await tx.membershipPlan.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            nameEn: 'Rollback Plan',
            nameTe: 'రోల్‌బ్యాక్',
            durationType: 'FIXED_DAYS',
            durationValue: 30,
            pricePaise: 100000n,
          },
        });
        throw new Error('Force rollback');
      }),
    ).rejects.toThrow('Force rollback');

    expect(await appPrisma.membershipPlan.findMany()).toHaveLength(0);
  });

  it('enforces immutability (denies UPDATE/DELETE) on ledger and compliance tables for gym_app', async () => {
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentTransaction.updateMany({ where: { id: txA }, data: { amountPaise: 1n } }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentTransaction.deleteMany({ where: { id: txA } }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.membershipHistory.deleteMany({ where: { gymId: gymA } }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.memberConsent.updateMany({ where: { gymId: gymA }, data: { version: 'v2' } }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.receipt.deleteMany({ where: { gymId: gymA } }),
      ),
    ).rejects.toThrow();
  });

  it('supports multiple manual UPI submissions per obligation and rejects duplicate UTR per gym', async () => {
    const sub1 = generateUuidV7();
    const sub2 = generateUuidV7();
    const sharedUtr = 'UTR-SHARED-999';

    // Partial payment 1 + remaining payment 2 linked to same orderA
    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.manualUpiSubmission.create({
        data: {
          id: sub1,
          gymId: gymA,
          memberId: memberA,
          orderId: orderA,
          upiConfigId: upiCfgA,
          submissionCode: 'SUB-A-1',
          payableAmountPaise: 300000n,
          submittedAmountPaise: 100000n,
          utrReference: sharedUtr,
          paidAt: new Date(),
          status: 'PARTIAL_PAYMENT_REVIEW',
        },
      });
      await tx.manualUpiSubmission.create({
        data: {
          id: sub2,
          gymId: gymA,
          memberId: memberA,
          orderId: orderA,
          upiConfigId: upiCfgA,
          submissionCode: 'SUB-A-2',
          payableAmountPaise: 300000n,
          submittedAmountPaise: 200000n,
          utrReference: 'UTR-A-SECOND',
          paidAt: new Date(),
          status: 'PENDING_VERIFICATION',
        },
      });
    });

    // Duplicate UTR within same gym A must be rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.manualUpiSubmission.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            memberId: memberA,
            orderId: orderA,
            upiConfigId: upiCfgA,
            submissionCode: 'SUB-A-DUP',
            payableAmountPaise: 300000n,
            submittedAmountPaise: 300000n,
            utrReference: sharedUtr,
            paidAt: new Date(),
            status: 'PENDING_VERIFICATION',
          },
        }),
      ),
    ).rejects.toThrow();

    // Same UTR in Gym B is allowed (tenant-scoped UTR uniqueness)
    await expect(
      runWithTenantContext(appPrisma, gymB, (tx) =>
        tx.manualUpiSubmission.create({
          data: {
            id: generateUuidV7(),
            gymId: gymB,
            memberId: memberB,
            orderId: orderB,
            upiConfigId: upiCfgB,
            submissionCode: 'SUB-B-1',
            payableAmountPaise: 300000n,
            submittedAmountPaise: 300000n,
            utrReference: sharedUtr,
            paidAt: new Date(),
            status: 'PENDING_VERIFICATION',
          },
        }),
      ),
    ).resolves.toBeDefined();
  });

  it('enforces financial CHECK constraints and membership uniqueness/renewal limits', async () => {
    // Negative payable amount rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentOrder.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            memberId: memberA,
            planId: planA,
            payableAmountPaise: -100n,
            remainingDuePaise: 0n,
            idempotencyKey: 'neg-order',
          },
        }),
      ),
    ).rejects.toThrow();

    // Zero or negative refund amount rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.refundRecord.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            transactionId: txA,
            amountPaise: 0n,
            reason: 'Invalid',
            idempotencyKey: 'zero-ref',
            requestedByUserId: userA,
          },
        }),
      ),
    ).rejects.toThrow();

    // Second ACTIVE subscription for same member rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.membershipSubscription.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            memberId: memberA,
            planId: planA,
            status: 'ACTIVE',
            startsAt: startDate,
            endsAtExclusive: endDate,
            netPaidPaise: 300000n,
          },
        }),
      ),
    ).rejects.toThrow();

    // Invalid interval (endsAtExclusive <= startsAt) rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.membershipSubscription.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            memberId: memberA,
            planId: planA,
            status: 'UPCOMING',
            startsAt: endDate,
            endsAtExclusive: endDate,
            netPaidPaise: 300000n,
          },
        }),
      ),
    ).rejects.toThrow();

    // First UPCOMING renewal succeeds; second UPCOMING renewal blocked (max 1 queued)
    const nextEnd = new Date('2026-07-01T00:00:00+05:30');
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.membershipSubscription.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            memberId: memberA,
            planId: planA,
            status: 'UPCOMING',
            startsAt: endDate,
            endsAtExclusive: nextEnd,
            netPaidPaise: 300000n,
          },
        }),
      ),
    ).resolves.toBeDefined();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.membershipSubscription.create({
          data: {
            id: nextEnd.getTime() > 0 ? generateUuidV7() : generateUuidV7(),
            gymId: gymA,
            memberId: memberA,
            planId: planA,
            status: 'UPCOMING',
            startsAt: nextEnd,
            endsAtExclusive: new Date('2026-10-01T00:00:00+05:30'),
            netPaidPaise: 300000n,
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it('enforces payment_webhook_events FORCE RLS, NULL gym_id denial, trusted order mapping, and gym_app write revocation', async () => {
    const rlsInfo = await migratorPrisma.$queryRaw<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >`
      SELECT relname, relrowsecurity, relforcerowsecurity
      FROM pg_class
      WHERE relname = 'payment_webhook_events'
    `;
    expect(rlsInfo).toHaveLength(1);
    expect(rlsInfo[0]?.relrowsecurity).toBe(true);
    expect(rlsInfo[0]?.relforcerowsecurity).toBe(true);

    const unresolvedEventId = generateUuidV7();
    const gymAEventId = generateUuidV7();
    const gymBEventId = generateUuidV7();

    await migratorPrisma.paymentWebhookEvent.createMany({
      data: [
        {
          id: unresolvedEventId,
          gymId: null,
          orderId: null,
          provider: 'RAZORPAY',
          providerEventId: `evt-null-${unresolvedEventId.slice(0, 8)}`,
          eventType: 'payment.captured',
          payloadJson: { raw: 'unresolved' },
        },
        {
          id: gymAEventId,
          gymId: gymA,
          orderId: orderA,
          provider: 'RAZORPAY',
          providerEventId: `evt-a-${gymAEventId.slice(0, 8)}`,
          eventType: 'payment.captured',
          payloadJson: { raw: 'gymA' },
        },
        {
          id: gymBEventId,
          gymId: gymB,
          orderId: orderB,
          provider: 'CASHFREE',
          providerEventId: `evt-b-${gymBEventId.slice(0, 8)}`,
          eventType: 'PAYMENT_SUCCESS_WEBHOOK',
          payloadJson: { raw: 'gymB' },
        },
      ],
    });

    // Unscoped query without tenant context fails closed (returns 0 rows)
    const unscoped = await appPrisma.paymentWebhookEvent.findMany();
    expect(unscoped).toEqual([]);

    // gymA context only sees gymA's resolved event; never NULL gym_id or gymB
    const visibleInA = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.paymentWebhookEvent.findMany(),
    );
    expect(visibleInA.map((e) => e.id)).toEqual([gymAEventId]);

    // gym_app cannot INSERT, UPDATE, or DELETE payment_webhook_events
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentWebhookEvent.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            orderId: orderA,
            provider: 'RAZORPAY',
            providerEventId: `evt-forged-${generateUuidV7()}`,
            eventType: 'payment.captured',
            payloadJson: { forged: true },
          },
        }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentWebhookEvent.update({
          where: { id: gymAEventId },
          data: { processedAt: new Date() },
        }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentWebhookEvent.delete({ where: { id: gymAEventId } }),
      ),
    ).rejects.toThrow();

    // Linking orderId without gymId violates CHECK constraint
    await expect(
      migratorPrisma.paymentWebhookEvent.create({
        data: {
          id: generateUuidV7(),
          gymId: null,
          orderId: orderA,
          provider: 'RAZORPAY',
          providerEventId: `evt-bad-null-${generateUuidV7()}`,
          eventType: 'payment.captured',
          payloadJson: {},
        },
      }),
    ).rejects.toThrow();

    // Linking orderId from gymB with gymA violates composite FK (gym_id, order_id)
    await expect(
      migratorPrisma.paymentWebhookEvent.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          orderId: orderB,
          provider: 'RAZORPAY',
          providerEventId: `evt-cross-order-${generateUuidV7()}`,
          eventType: 'payment.captured',
          payloadJson: {},
        },
      }),
    ).rejects.toThrow();

    await migratorPrisma.paymentWebhookEvent.deleteMany({
      where: { id: { in: [unresolvedEventId, gymAEventId, gymBEventId] } },
    });
  });

  it('restricts gym_app on gyms to SELECT-only while preserving pre-auth tenant lookup', async () => {
    const found = await appPrisma.gym.findUnique({ where: { id: gymA } });
    expect(found?.id).toBe(gymA);

    await expect(
      appPrisma.gym.create({
        data: {
          id: generateUuidV7(),
          name: 'Unauthorized Gym',
          slug: `unauth-${generateUuidV7().slice(0, 8)}`,
        },
      }),
    ).rejects.toThrow();

    await expect(
      appPrisma.gym.update({
        where: { id: gymA },
        data: { name: 'Tampered Name' },
      }),
    ).rejects.toThrow();

    await expect(appPrisma.gym.delete({ where: { id: gymA } })).rejects.toThrow();
  });

  it('enforces composite (gym_id, id) foreign keys against cross-gym references', async () => {
    // Attempt cross-gym reference in payment_orders (gymA referencing memberB from gymB)
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentOrder.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            memberId: memberB,
            planId: planA,
            status: 'CREATED',
            payableAmountPaise: 300000n,
            remainingDuePaise: 300000n,
            idempotencyKey: `cross-member-${generateUuidV7()}`,
          },
        }),
      ),
    ).rejects.toThrow();

    // Attempt cross-gym reference in refund_records (gymA referencing txB from gymB)
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.refundRecord.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            transactionId: txB,
            amountPaise: 10000n,
            reason: 'Cross-gym attempt',
            idempotencyKey: `cross-tx-${generateUuidV7()}`,
            requestedByUserId: userA,
          },
        }),
      ),
    ).rejects.toThrow();

    // Attempt cross-gym reference even as migrator (bypassing RLS): gymA order -> planB
    await expect(
      migratorPrisma.paymentOrder.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          memberId: memberA,
          planId: planB,
          status: 'CREATED',
          payableAmountPaise: 300000n,
          remainingDuePaise: 300000n,
          idempotencyKey: `cross-plan-${generateUuidV7()}`,
        },
      }),
    ).rejects.toThrow();

    // Valid same-gym composite FK reference succeeds
    const validOrderId = generateUuidV7();
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.paymentOrder.create({
          data: {
            id: validOrderId,
            gymId: gymA,
            memberId: memberA,
            planId: planA,
            subscriptionId: subA,
            status: 'CREATED',
            payableAmountPaise: 300000n,
            remainingDuePaise: 300000n,
            idempotencyKey: `valid-same-gym-${validOrderId}`,
          },
        }),
      ),
    ).resolves.toBeDefined();
  });
});
