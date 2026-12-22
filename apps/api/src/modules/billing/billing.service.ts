import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  GymUpiConfigDto,
  ManualUpiSubmissionDto,
  ManualUpiSubmissionStatus,
  OrdinaryReceiptDto,
  PaymentMethodType,
  PaymentOrderDto,
  PaymentOrderStatus,
  PaymentOrderType,
  RefundRecordDto,
  RefundStatus,
  RevenueReportDto,
} from '@gym/types';
import type {
  CreateMembershipOrderInput,
  DecideRefundInput,
  RequestRefundInput,
  SubmitManualUpiInput,
  UpsertGymUpiConfigInput,
  VerifyManualUpiInput,
} from '@gym/validation';
import { generateUuidV7, Prisma, runWithTenantContext } from '@gym/database';
import { PrismaService } from '../../infra/prisma.service';
import { RbacAuthorizationService } from '../identity/rbac/rbac-authorization.service';
import { MembershipsService } from '../memberships/memberships.service';

@Injectable()
export class BillingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipsService) private readonly membershipsService: MembershipsService,
    @Inject(RbacAuthorizationService)
    private readonly rbacAuthorizationService: RbacAuthorizationService,
  ) {}

  private async allocateReceiptNumber(
    tx: Prisma.TransactionClient,
    gymId: string,
  ): Promise<string> {
    const rows = await tx.$queryRaw<Array<{ prefix: string; last_sequence: number }>>`
      INSERT INTO "gym_receipt_sequences" ("gym_id", "prefix", "last_sequence", "updated_at")
      VALUES (${gymId}::uuid, 'RCPT', 1, NOW())
      ON CONFLICT ("gym_id") DO UPDATE
      SET "last_sequence" = "gym_receipt_sequences"."last_sequence" + 1,
          "updated_at" = NOW()
      RETURNING "prefix", "last_sequence"
    `;
    const row = rows[0];
    if (!row) {
      throw new Error('Failed to allocate receipt number');
    }
    const year = new Date().getUTCFullYear();
    return `${row.prefix}-${year}-${String(row.last_sequence).padStart(5, '0')}`;
  }

  async getActiveUpiConfig(gymId: string): Promise<GymUpiConfigDto | null> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const cfg = await tx.gymUpiConfig.findFirst({
        where: { gymId, isActive: true },
        orderBy: { effectiveFrom: 'desc' },
      });
      if (!cfg) return null;
      return {
        id: cfg.id,
        gymId: cfg.gymId,
        businessDisplayName: cfg.businessDisplayName,
        upiVpa: cfg.upiVpa,
        qrMediaObjectKey: cfg.qrMediaObjectKey,
        whatsappNumber: cfg.whatsappNumber,
        isActive: cfg.isActive,
        effectiveFrom: cfg.effectiveFrom.toISOString(),
      };
    });
  }

  async upsertUpiConfig(
    gymId: string,
    actorUserId: string,
    input: UpsertGymUpiConfigInput,
  ): Promise<GymUpiConfigDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      await tx.gymUpiConfig.updateMany({
        where: { gymId, isActive: true },
        data: { isActive: false, effectiveUntil: new Date() },
      });

      const created = await tx.gymUpiConfig.create({
        data: {
          id: generateUuidV7(),
          gymId,
          businessDisplayName: input.businessDisplayName,
          upiVpa: input.upiVpa,
          qrMediaObjectKey: input.qrMediaObjectKey,
          whatsappNumber: input.whatsappNumber,
          isActive: true,
          createdByUserId: actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'GYM_UPI_CONFIG_UPDATED',
          targetType: 'GymUpiConfig',
          targetId: created.id,
          metadata: { upiVpa: created.upiVpa, businessDisplayName: created.businessDisplayName },
        },
      });

      return {
        id: created.id,
        gymId: created.gymId,
        businessDisplayName: created.businessDisplayName,
        upiVpa: created.upiVpa,
        qrMediaObjectKey: created.qrMediaObjectKey,
        whatsappNumber: created.whatsappNumber,
        isActive: created.isActive,
        effectiveFrom: created.effectiveFrom.toISOString(),
      };
    });
  }

  async createMembershipOrder(
    gymId: string,
    userId: string,
    input: CreateMembershipOrderInput,
  ): Promise<PaymentOrderDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({ where: { gymId, userId } });
      if (!member) throw new NotFoundException('Member profile not found');

      const assertOrderMatch = (existing: {
        memberId: string;
        planId: string;
        orderType: string;
      }) => {
        // Never disclose another member's order through a reused idempotency key (MAB-MED-03)
        if (existing.memberId !== member.id) {
          throw new ConflictException('Idempotency key is already in use');
        }
        if (existing.planId !== input.planId || existing.orderType !== input.orderType) {
          throw new ConflictException(
            'Idempotency key was already used with different order parameters',
          );
        }
      };

      const existing = await tx.paymentOrder.findFirst({
        where: { gymId, idempotencyKey: input.idempotencyKey },
        include: { plan: { select: { nameEn: true } } },
      });
      if (existing) {
        assertOrderMatch(existing);
        return this.toOrderDto(existing);
      }

      const plan = await tx.membershipPlan.findFirst({
        where: { id: input.planId, gymId, isActive: true, deletedAt: null },
      });
      if (!plan) throw new NotFoundException('Active membership plan not found');

      // Server-authoritative payable amount (GST unregistered: zero tax added)
      const payableAmountPaise = plan.promoPricePaise ?? plan.pricePaise;

      try {
        const created = await tx.paymentOrder.create({
          data: {
            id: generateUuidV7(),
            gymId,
            memberId: member.id,
            planId: plan.id,
            orderType: input.orderType,
            status: 'CREATED',
            payableAmountPaise,
            verifiedAmountPaise: 0n,
            remainingDuePaise: payableAmountPaise,
            idempotencyKey: input.idempotencyKey,
          },
          include: { plan: { select: { nameEn: true } } },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId: userId,
            action: 'PAYMENT_ORDER_CREATED',
            targetType: 'PaymentOrder',
            targetId: created.id,
            metadata: {
              planId: plan.id,
              orderType: input.orderType,
              payableAmountPaise: Number(payableAmountPaise),
            },
          },
        });

        return this.toOrderDto(created);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const raced = await tx.paymentOrder.findFirst({
            where: { gymId, idempotencyKey: input.idempotencyKey },
            include: { plan: { select: { nameEn: true } } },
          });
          if (raced) {
            assertOrderMatch(raced);
            return this.toOrderDto(raced);
          }
          throw new ConflictException('Duplicate payment order conflict');
        }
        throw error;
      }
    });
  }

  private toOrderDto(row: {
    id: string;
    gymId: string;
    memberId: string;
    planId: string;
    subscriptionId: string | null;
    orderType: string;
    status: string;
    payableAmountPaise: bigint;
    verifiedAmountPaise: bigint;
    remainingDuePaise: bigint;
    excessAmountPaise: bigint;
    refundedAmountPaise: bigint;
    createdAt: Date;
    updatedAt: Date;
    plan: { nameEn: string };
    member?: { memberCode: string; fullName: string };
  }): PaymentOrderDto {
    return {
      id: row.id,
      gymId: row.gymId,
      memberId: row.memberId,
      ...(row.member ? { memberCode: row.member.memberCode, memberName: row.member.fullName } : {}),
      planId: row.planId,
      planNameEn: row.plan.nameEn,
      subscriptionId: row.subscriptionId,
      orderType: row.orderType as PaymentOrderType,
      status: row.status as PaymentOrderStatus,
      payableAmountPaise: Number(row.payableAmountPaise),
      verifiedAmountPaise: Number(row.verifiedAmountPaise),
      remainingDuePaise: Number(row.remainingDuePaise),
      excessAmountPaise: Number(row.excessAmountPaise),
      refundedAmountPaise: Number(row.refundedAmountPaise),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toSubmissionDto(row: {
    id: string;
    gymId: string;
    memberId: string;
    orderId: string;
    submissionCode: string;
    payableAmountPaise: bigint;
    submittedAmountPaise: bigint;
    verifiedAmountPaise: bigint;
    utrReference: string;
    paidAt: Date;
    screenshotObjectKey: string | null;
    status: string;
    resolutionType: string | null;
    rejectionReason: string | null;
    reviewedAt: Date | null;
    createdAt: Date;
    member?: { memberCode: string; fullName: string };
  }): ManualUpiSubmissionDto {
    return {
      id: row.id,
      gymId: row.gymId,
      memberId: row.memberId,
      ...(row.member ? { memberCode: row.member.memberCode, memberName: row.member.fullName } : {}),
      orderId: row.orderId,
      submissionCode: row.submissionCode,
      payableAmountPaise: Number(row.payableAmountPaise),
      submittedAmountPaise: Number(row.submittedAmountPaise),
      verifiedAmountPaise: Number(row.verifiedAmountPaise),
      utrReference: row.utrReference,
      paidAt: row.paidAt.toISOString(),
      screenshotObjectKey: row.screenshotObjectKey,
      status: row.status as ManualUpiSubmissionStatus,
      resolutionType: row.resolutionType,
      rejectionReason: row.rejectionReason,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async submitManualUpi(
    gymId: string,
    userId: string,
    input: SubmitManualUpiInput,
  ): Promise<ManualUpiSubmissionDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({ where: { gymId, userId } });
      if (!member) throw new NotFoundException('Member profile not found');

      const order = await tx.paymentOrder.findFirst({
        where: { id: input.orderId, gymId, memberId: member.id },
      });
      if (!order) throw new NotFoundException('Payment order not found');
      if (order.status === 'PAID' || order.status === 'CANCELLED') {
        throw new ConflictException(`Order is already ${order.status}`);
      }

      const upiConfig = await tx.gymUpiConfig.findFirst({
        where: { gymId, isActive: true },
        orderBy: { effectiveFrom: 'desc' },
      });
      if (!upiConfig) {
        throw new BadRequestException('Gym UPI payment configuration is not yet available');
      }

      const duplicateUtr = await tx.manualUpiSubmission.findFirst({
        where: {
          gymId,
          utrReference: { equals: input.utrReference.trim(), mode: 'insensitive' },
          status: { notIn: ['REJECTED', 'CANCELLED', 'EXPIRED'] },
        },
      });
      if (duplicateUtr) {
        throw new ConflictException('This UTR reference has already been submitted');
      }

      const id = generateUuidV7();
      const submissionCode = `UPI-${Date.now().toString(36).toUpperCase()}-${id.slice(-4).toUpperCase()}`;

      // NEVER auto-activate membership on client submission; always enters PENDING_VERIFICATION.
      let submission;
      try {
        submission = await tx.manualUpiSubmission.create({
          data: {
            id,
            gymId,
            memberId: member.id,
            orderId: order.id,
            upiConfigId: upiConfig.id,
            submissionCode,
            payableAmountPaise: order.remainingDuePaise,
            submittedAmountPaise: BigInt(input.submittedAmountPaise),
            utrReference: input.utrReference.trim().toUpperCase(),
            paidAt: new Date(input.paidAt),
            screenshotObjectKey: input.screenshotObjectKey ?? null,
            status: 'PENDING_VERIFICATION',
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('This UTR reference has already been submitted');
        }
        throw error;
      }

      await tx.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'PENDING' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'MANUAL_UPI_SUBMITTED',
          targetType: 'ManualUpiSubmission',
          targetId: submission.id,
          metadata: {
            orderId: order.id,
            utrReference: submission.utrReference,
            submittedAmountPaise: Number(submission.submittedAmountPaise),
          },
        },
      });

      return this.toSubmissionDto(submission);
    });
  }

  async verifyManualUpi(
    gymId: string,
    actorUserId: string,
    submissionId: string,
    input: VerifyManualUpiInput,
  ): Promise<{
    submission: ManualUpiSubmissionDto;
    receipt: OrdinaryReceiptDto | null;
    activatedSubscriptionId: string | null;
  }> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      // Lock submission first, then parent payment order in consistent order to prevent deadlocks (MAB-HIGH-02)
      const lockedSubs = await tx.$queryRaw<
        Array<{ id: string; order_id: string; status: string }>
      >`
        SELECT "id", "order_id", "status"
        FROM "manual_upi_submissions"
        WHERE "id" = ${submissionId}::uuid AND "gym_id" = ${gymId}::uuid
        FOR UPDATE
      `;
      const lockedSub = lockedSubs[0];
      if (!lockedSub) throw new NotFoundException('Manual UPI submission not found');

      const submission = await tx.manualUpiSubmission.findFirst({
        where: { id: submissionId, gymId },
        include: { member: { select: { memberCode: true, fullName: true } } },
      });
      if (!submission) throw new NotFoundException('Manual UPI submission not found');

      if (
        submission.status === 'APPROVED' ||
        submission.status === 'REJECTED' ||
        submission.status === 'CANCELLED' ||
        submission.status === 'PARTIAL_PAYMENT_REVIEW' ||
        submission.status === 'EXCESS_PAYMENT_REVIEW'
      ) {
        throw new ConflictException(`Submission is already finalized (${submission.status})`);
      }

      const now = new Date();
      if (input.decision === 'REJECT' || input.decision === 'NEEDS_INFORMATION') {
        if (!input.reason || input.reason.trim().length < 3) {
          throw new BadRequestException('A reason is required when rejecting or requesting info');
        }
        const nextStatus = input.decision === 'REJECT' ? 'REJECTED' : 'NEEDS_INFORMATION';
        const updated = await tx.manualUpiSubmission.update({
          where: { id: submissionId },
          data: {
            status: nextStatus,
            rejectionReason: input.reason.trim(),
            reviewedByUserId: actorUserId,
            reviewedAt: now,
          },
          include: { member: { select: { memberCode: true, fullName: true } } },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId,
            action: `MANUAL_UPI_${nextStatus}`,
            targetType: 'ManualUpiSubmission',
            targetId: submissionId,
            metadata: { reason: input.reason.trim() },
          },
        });

        return {
          submission: this.toSubmissionDto(updated),
          receipt: null,
          activatedSubscriptionId: null,
        };
      }

      const verifiedPaise = BigInt(
        input.verifiedAmountPaise ?? Number(submission.submittedAmountPaise),
      );
      if (verifiedPaise <= 0n) {
        throw new BadRequestException('Verified amount must be greater than zero');
      }

      const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "payment_orders"
        WHERE "id" = ${submission.orderId}::uuid AND "gym_id" = ${gymId}::uuid
        FOR UPDATE
      `;
      if (!lockedOrders[0]) throw new NotFoundException('Payment order not found');

      const order = await tx.paymentOrder.findFirst({
        where: { id: submission.orderId, gymId },
        include: { plan: { select: { id: true, durationType: true, durationValue: true } } },
      });
      if (!order) throw new NotFoundException('Payment order not found');
      if (order.status === 'PAID') {
        throw new ConflictException('Payment order is already fully paid');
      }

      const totalVerified = order.verifiedAmountPaise + verifiedPaise;
      const bankRef = (input.bankReference ?? submission.utrReference).trim().toUpperCase();

      // Record bank-verified payment transaction
      await tx.paymentTransaction.create({
        data: {
          id: generateUuidV7(),
          gymId,
          orderId: order.id,
          provider: 'MANUAL_UPI',
          externalReference: bankRef,
          amountPaise: verifiedPaise,
          status: 'CAPTURED',
          verifiedByUserId: actorUserId,
          verifiedAt: now,
        },
      });

      // Partial payment: NEVER activate membership
      if (totalVerified < order.payableAmountPaise) {
        const remaining = order.payableAmountPaise - totalVerified;
        await tx.paymentOrder.update({
          where: { id: order.id },
          data: {
            verifiedAmountPaise: totalVerified,
            remainingDuePaise: remaining,
            status: 'PENDING',
          },
        });

        const updatedSub = await tx.manualUpiSubmission.update({
          where: { id: submissionId },
          data: {
            status: 'PARTIAL_PAYMENT_REVIEW',
            verifiedAmountPaise: verifiedPaise,
            resolutionType: 'PARTIAL_RECORDED_NO_ACTIVATION',
            reviewedByUserId: actorUserId,
            reviewedAt: now,
          },
          include: { member: { select: { memberCode: true, fullName: true } } },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId,
            action: 'MANUAL_UPI_PARTIAL_REVIEW',
            targetType: 'ManualUpiSubmission',
            targetId: submissionId,
            metadata: {
              verifiedPaise: Number(verifiedPaise),
              remainingDuePaise: Number(remaining),
            },
          },
        });

        return {
          submission: this.toSubmissionDto(updatedSub),
          receipt: null,
          activatedSubscriptionId: null,
        };
      }

      // Excess payment: NEVER create wallet balance and NEVER auto-activate membership; require manual review
      if (totalVerified > order.payableAmountPaise) {
        const excessPaise = totalVerified - order.payableAmountPaise;
        await tx.paymentOrder.update({
          where: { id: order.id },
          data: {
            verifiedAmountPaise: totalVerified,
            remainingDuePaise: 0n,
            excessAmountPaise: excessPaise,
            status: 'PENDING',
          },
        });

        const excessSubmission = await tx.manualUpiSubmission.update({
          where: { id: submissionId },
          data: {
            status: 'EXCESS_PAYMENT_REVIEW',
            verifiedAmountPaise: verifiedPaise,
            resolutionType: 'EXCESS_MANUAL_REVIEW_NO_WALLET_NO_ACTIVATION',
            reviewedByUserId: actorUserId,
            reviewedAt: now,
          },
          include: { member: { select: { memberCode: true, fullName: true } } },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId,
            actorUserId,
            action: 'MANUAL_UPI_EXCESS_REVIEW',
            targetType: 'ManualUpiSubmission',
            targetId: submissionId,
            metadata: {
              verifiedPaise: Number(verifiedPaise),
              excessAmountPaise: Number(excessPaise),
            },
          },
        });

        return {
          submission: this.toSubmissionDto(excessSubmission),
          receipt: null,
          activatedSubscriptionId: null,
        };
      }

      const receiptNumber = await this.allocateReceiptNumber(tx, gymId);
      const receiptRow = await tx.receipt.create({
        data: {
          id: generateUuidV7(),
          gymId,
          memberId: order.memberId,
          orderId: order.id,
          receiptNumber,
          amountReceivedPaise: verifiedPaise,
          paymentMethod: 'MANUAL_UPI',
          paymentReference: bankRef,
          gstRegistrationStatus: 'UNREGISTERED',
          gstin: null,
          taxPaise: 0n,
          issuedAt: now,
        },
      });

      const activated = await this.membershipsService.activateOrQueueSubscriptionInTx(tx, {
        gymId,
        memberId: order.memberId,
        plan: order.plan,
        orderType: order.orderType as 'NEW_PURCHASE' | 'RENEWAL' | 'UPGRADE',
        netPaidPaise: order.payableAmountPaise,
        actorUserId,
        reason: `Verified manual UPI ${bankRef} (Receipt ${receiptNumber})`,
      });

      await tx.paymentOrder.update({
        where: { id: order.id },
        data: {
          status: 'PAID',
          verifiedAmountPaise: totalVerified,
          remainingDuePaise: 0n,
          excessAmountPaise: 0n,
          subscriptionId: activated.id,
        },
      });

      const updatedSubmission = await tx.manualUpiSubmission.update({
        where: { id: submissionId },
        data: {
          status: 'APPROVED',
          verifiedAmountPaise: verifiedPaise,
          resolutionType: 'EXACT_MATCH_ACTIVATED',
          reviewedByUserId: actorUserId,
          reviewedAt: now,
        },
        include: { member: { select: { memberCode: true, fullName: true } } },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'MANUAL_UPI_VERIFIED_AND_ACTIVATED',
          targetType: 'ManualUpiSubmission',
          targetId: submissionId,
          metadata: {
            receiptNumber,
            subscriptionId: activated.id,
            subscriptionStatus: activated.status,
            excessAmountPaise: 0,
          },
        },
      });

      return {
        submission: this.toSubmissionDto(updatedSubmission),
        receipt: {
          id: receiptRow.id,
          receiptNumber: receiptRow.receiptNumber,
          orderId: receiptRow.orderId,
          memberId: receiptRow.memberId,
          memberCode: submission.member.memberCode,
          memberName: submission.member.fullName,
          amountReceivedPaise: Number(receiptRow.amountReceivedPaise),
          paymentMethod: receiptRow.paymentMethod as PaymentMethodType,
          paymentReference: receiptRow.paymentReference,
          gstRegistrationStatus: 'UNREGISTERED',
          taxPaise: 0,
          receiptType: 'ORDINARY_RECEIPT',
          issuedAt: receiptRow.issuedAt.toISOString(),
        },
        activatedSubscriptionId: activated.id,
      };
    });
  }

  async getMyPayments(
    gymId: string,
    userId: string,
  ): Promise<{
    orders: PaymentOrderDto[];
    submissions: ManualUpiSubmissionDto[];
    receipts: OrdinaryReceiptDto[];
    upiConfig: GymUpiConfigDto | null;
  }> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({ where: { gymId, userId } });
      if (!member) throw new NotFoundException('Member profile not found');

      const [orders, submissions, receipts, cfg] = await Promise.all([
        tx.paymentOrder.findMany({
          where: { gymId, memberId: member.id },
          include: { plan: { select: { nameEn: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.manualUpiSubmission.findMany({
          where: { gymId, memberId: member.id },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.receipt.findMany({
          where: { gymId, memberId: member.id },
          orderBy: { issuedAt: 'desc' },
          take: 50,
        }),
        tx.gymUpiConfig.findFirst({
          where: { gymId, isActive: true },
          orderBy: { effectiveFrom: 'desc' },
        }),
      ]);

      return {
        orders: orders.map((o) => this.toOrderDto(o)),
        submissions: submissions.map((s) => this.toSubmissionDto(s)),
        receipts: receipts.map((r) => ({
          id: r.id,
          receiptNumber: r.receiptNumber,
          orderId: r.orderId,
          memberId: r.memberId,
          memberCode: member.memberCode,
          memberName: member.fullName,
          amountReceivedPaise: Number(r.amountReceivedPaise),
          paymentMethod: r.paymentMethod as PaymentMethodType,
          paymentReference: r.paymentReference,
          gstRegistrationStatus: r.gstRegistrationStatus as 'UNREGISTERED' | 'REGISTERED',
          taxPaise: Number(r.taxPaise),
          receiptType: 'ORDINARY_RECEIPT',
          issuedAt: r.issuedAt.toISOString(),
        })),
        upiConfig: cfg
          ? {
              id: cfg.id,
              gymId: cfg.gymId,
              businessDisplayName: cfg.businessDisplayName,
              upiVpa: cfg.upiVpa,
              qrMediaObjectKey: cfg.qrMediaObjectKey,
              whatsappNumber: cfg.whatsappNumber,
              isActive: cfg.isActive,
              effectiveFrom: cfg.effectiveFrom.toISOString(),
            }
          : null,
      };
    });
  }

  async listSubmissions(
    gymId: string,
    status?: ManualUpiSubmissionStatus,
  ): Promise<ManualUpiSubmissionDto[]> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const rows = await tx.manualUpiSubmission.findMany({
        where: { gymId, ...(status ? { status } : {}) },
        include: { member: { select: { memberCode: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return rows.map((r) => this.toSubmissionDto(r));
    });
  }

  private static readonly ACTIVE_REFUND_STATUSES: RefundStatus[] = [
    'REQUESTED',
    'UNDER_REVIEW',
    'APPROVED',
    'INITIATED',
    'PROCESSING',
    'REFUNDED',
    'PARTIALLY_REFUNDED',
  ];

  async requestRefund(
    gymId: string,
    actorUserId: string,
    input: RequestRefundInput,
  ): Promise<RefundRecordDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({ where: { gymId, userId: actorUserId } });
      if (!member) {
        throw new NotFoundException('Captured payment transaction not found');
      }

      const existing = await tx.refundRecord.findFirst({
        where: { gymId, idempotencyKey: input.idempotencyKey, requestedByUserId: actorUserId },
      });
      if (existing) {
        return this.toRefundDto(existing);
      }

      // Lock payment transaction row to serialize concurrent refund requests (MAB-HIGH-01)
      const lockedTxns = await tx.$queryRaw<
        Array<{ id: string; order_id: string; amount_paise: bigint; status: string }>
      >`
        SELECT "id", "order_id", "amount_paise", "status"
        FROM "payment_transactions"
        WHERE "id" = ${input.transactionId}::uuid AND "gym_id" = ${gymId}::uuid
        FOR UPDATE
      `;
      const txn = lockedTxns[0];
      if (!txn || txn.status !== 'CAPTURED') {
        throw new NotFoundException('Captured payment transaction not found');
      }

      // Strict ownership check: reject cross-member/cross-tenant references without leaking details
      const order = await tx.paymentOrder.findFirst({
        where: { id: txn.order_id, gymId, memberId: member.id },
      });
      if (!order) {
        throw new NotFoundException('Captured payment transaction not found');
      }

      const committed = await tx.refundRecord.aggregate({
        where: {
          gymId,
          transactionId: txn.id,
          status: { in: BillingService.ACTIVE_REFUND_STATUSES },
        },
        _sum: { amountPaise: true },
      });
      const alreadyCommitted = committed._sum.amountPaise ?? 0n;
      const requestedPaise = BigInt(input.amountPaise);
      if (alreadyCommitted + requestedPaise > txn.amount_paise) {
        throw new BadRequestException(
          'Cumulative refund requests exceed the verified payment amount',
        );
      }

      const created = await tx.refundRecord.create({
        data: {
          id: generateUuidV7(),
          gymId,
          transactionId: txn.id,
          amountPaise: requestedPaise,
          status: 'REQUESTED',
          reason: input.reason,
          idempotencyKey: input.idempotencyKey,
          requestedByUserId: actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'REFUND_REQUESTED',
          targetType: 'RefundRecord',
          targetId: created.id,
          metadata: { transactionId: txn.id, amountPaise: input.amountPaise },
        },
      });

      return this.toRefundDto(created);
    });
  }

  /**
   * Server-authoritative DEC-M2-05 refund exception classifier.
   * Never trusts client-supplied `isException`. Fails closed on missing/inconsistent evidence.
   */
  private async classifyRefundInTx(
    tx: Prisma.TransactionClient,
    gymId: string,
    orderId: string,
    now: Date,
  ): Promise<{ requiresExceptionApproval: boolean; classification: string }> {
    const order = await tx.paymentOrder.findFirst({
      where: { id: orderId, gymId },
      select: { id: true, subscriptionId: true, status: true },
    });
    if (!order) {
      return {
        requiresExceptionApproval: true,
        classification: 'MISSING_ORDER_EVIDENCE_FAIL_CLOSED',
      };
    }

    // Duplicate or unactivated payment: 100% standard refund eligible
    if (!order.subscriptionId) {
      return {
        requiresExceptionApproval: false,
        classification: 'UNACTIVATED_OR_DUPLICATE_PAYMENT',
      };
    }

    const subscription = await tx.membershipSubscription.findFirst({
      where: { id: order.subscriptionId, gymId },
      select: { id: true, startsAt: true, status: true },
    });
    if (!subscription) {
      return {
        requiresExceptionApproval: true,
        classification: 'MISSING_SUBSCRIPTION_EVIDENCE_FAIL_CLOSED',
      };
    }

    // 100% refund before membership start
    if (now.getTime() < subscription.startsAt.getTime()) {
      return {
        requiresExceptionApproval: false,
        classification: 'BEFORE_MEMBERSHIP_START',
      };
    }

    // 100% refund within 48 hours after start only when zero check-ins occurred
    const checkInCount = await tx.attendanceRecord.count({
      where: {
        gymId,
        subscriptionId: subscription.id,
        status: { not: 'VOIDED_BY_CORRECTION' },
      },
    });
    const graceWindowMs = 48 * 60 * 60 * 1000;
    const elapsedMs = now.getTime() - subscription.startsAt.getTime();
    if (elapsedMs <= graceWindowMs && checkInCount === 0) {
      return {
        requiresExceptionApproval: false,
        classification: 'WITHIN_48H_ZERO_CHECKINS',
      };
    }

    return {
      requiresExceptionApproval: true,
      classification:
        checkInCount > 0 ? 'CHECKINS_RECORDED_EXCEPTION' : 'POST_GRACE_PERIOD_EXCEPTION',
    };
  }

  async decideRefund(
    gymId: string,
    actorUserId: string,
    refundId: string,
    input: DecideRefundInput,
  ): Promise<RefundRecordDto> {
    const normalizedUtr = input.payoutUtr?.trim().toUpperCase();
    if (input.decision === 'REFUNDED' && (!normalizedUtr || normalizedUtr.length < 6)) {
      throw new BadRequestException('A valid payoutUtr is required before settling a refund');
    }

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      // Lock refund row first, then payment transaction row in consistent order (MAB-HIGH-03)
      const lockedRefunds = await tx.$queryRaw<
        Array<{
          id: string;
          transaction_id: string;
          status: string;
          amount_paise: bigint;
          payout_utr: string | null;
        }>
      >`
        SELECT "id", "transaction_id", "status", "amount_paise", "payout_utr"
        FROM "refund_records"
        WHERE "id" = ${refundId}::uuid AND "gym_id" = ${gymId}::uuid
        FOR UPDATE
      `;
      const lockedRefund = lockedRefunds[0];
      if (!lockedRefund) throw new NotFoundException('Refund record not found');

      // Idempotent retry handling on already-settled refund with matching payoutUtr
      if (lockedRefund.status === 'REFUNDED') {
        if (input.decision === 'REFUNDED' && lockedRefund.payout_utr === normalizedUtr) {
          const existing = await tx.refundRecord.findFirstOrThrow({
            where: { id: refundId, gymId },
          });
          return this.toRefundDto(existing);
        }
        throw new ConflictException('Refund is already settled (REFUNDED)');
      }

      if (lockedRefund.status === 'REJECTED' || lockedRefund.status === 'CANCELLED') {
        throw new ConflictException(`Refund is already finalized (${lockedRefund.status})`);
      }

      const lockedTxns = await tx.$queryRaw<
        Array<{ id: string; order_id: string; amount_paise: bigint; status: string }>
      >`
        SELECT "id", "order_id", "amount_paise", "status"
        FROM "payment_transactions"
        WHERE "id" = ${lockedRefund.transaction_id}::uuid AND "gym_id" = ${gymId}::uuid
        FOR UPDATE
      `;
      const txn = lockedTxns[0];
      if (!txn) throw new NotFoundException('Payment transaction not found');

      const now = new Date();
      const { requiresExceptionApproval, classification } = await this.classifyRefundInTx(
        tx,
        gymId,
        txn.order_id,
        now,
      );

      if (input.decision === 'APPROVED' || input.decision === 'REFUNDED') {
        if (requiresExceptionApproval) {
          const rbac = await this.rbacAuthorizationService.getUserAuthoritativeRbac(
            gymId,
            actorUserId,
          );
          if (!rbac.permissions.has('refund:approve_exception')) {
            await this.rbacAuthorizationService.recordAuthorizationFailure({
              gymId,
              actorUserId,
              action: 'RBAC_PERMISSION_DENIED',
              targetType: 'RefundRecord',
              targetId: refundId,
              metadata: {
                requiredPermission: 'refund:approve_exception',
                classification,
              },
            });
            throw new ForbiddenException(
              'Exception refund approval requires refund:approve_exception permission',
            );
          }
        }

        const committedOther = await tx.refundRecord.aggregate({
          where: {
            gymId,
            transactionId: txn.id,
            id: { not: refundId },
            status: { in: BillingService.ACTIVE_REFUND_STATUSES },
          },
          _sum: { amountPaise: true },
        });
        const otherTotal = committedOther._sum.amountPaise ?? 0n;
        if (otherTotal + lockedRefund.amount_paise > txn.amount_paise) {
          throw new BadRequestException(
            'Approving this refund would exceed the verified payment amount',
          );
        }
      }

      const updated = await tx.refundRecord.update({
        where: { id: refundId },
        data: {
          status: input.decision,
          approvedByUserId: actorUserId,
          approvedAt: input.decision === 'APPROVED' || input.decision === 'REFUNDED' ? now : null,
          settledAt: input.decision === 'REFUNDED' ? now : null,
          ...(normalizedUtr ? { payoutUtr: normalizedUtr } : {}),
        },
      });

      if (input.decision === 'REFUNDED') {
        await tx.paymentOrder.update({
          where: { id: txn.order_id },
          data: { refundedAmountPaise: { increment: lockedRefund.amount_paise } },
        });
      }

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: `REFUND_${input.decision}`,
          targetType: 'RefundRecord',
          targetId: refundId,
          metadata: {
            amountPaise: Number(lockedRefund.amount_paise),
            payoutUtr: normalizedUtr ?? null,
            requiresExceptionApproval,
            classification,
          },
        },
      });

      return this.toRefundDto(updated);
    });
  }

  private toRefundDto(r: {
    id: string;
    gymId: string;
    transactionId: string;
    amountPaise: bigint;
    status: string;
    reason: string;
    payoutUtr: string | null;
    requestedByUserId: string;
    approvedAt: Date | null;
    settledAt: Date | null;
    createdAt: Date;
  }): RefundRecordDto {
    return {
      id: r.id,
      gymId: r.gymId,
      transactionId: r.transactionId,
      amountPaise: Number(r.amountPaise),
      status: r.status as RefundStatus,
      reason: r.reason,
      payoutUtr: r.payoutUtr,
      requestedByUserId: r.requestedByUserId,
      approvedAt: r.approvedAt ? r.approvedAt.toISOString() : null,
      settledAt: r.settledAt ? r.settledAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  }

  async getRevenueReport(gymId: string, from?: string, to?: string): Promise<RevenueReportDto> {
    const now = new Date();
    const defaultFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const fromDate =
      from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? new Date(`${from}T00:00:00.000Z`) : defaultFrom;
    const toDate = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? new Date(`${to}T23:59:59.999Z`) : now;

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const orders = await tx.paymentOrder.findMany({
        where: { gymId, createdAt: { gte: fromDate, lte: toDate } },
        include: { plan: { select: { nameEn: true } } },
      });

      let totalVerified = 0n;
      let totalRefunded = 0n;
      let totalDue = 0n;
      const planMap = new Map<
        string,
        { planNameEn: string; orderCount: number; verified: bigint }
      >();

      for (const o of orders) {
        totalVerified += o.verifiedAmountPaise;
        totalRefunded += o.refundedAmountPaise;
        totalDue += o.remainingDuePaise;

        const existing = planMap.get(o.planId) ?? {
          planNameEn: o.plan.nameEn,
          orderCount: 0,
          verified: 0n,
        };
        existing.orderCount += 1;
        existing.verified += o.verifiedAmountPaise;
        planMap.set(o.planId, existing);
      }

      return {
        from: fromDate.toISOString().slice(0, 10),
        to: toDate.toISOString().slice(0, 10),
        totalVerifiedPaise: Number(totalVerified),
        totalRefundedPaise: Number(totalRefunded),
        netRevenuePaise: Number(totalVerified - totalRefunded),
        totalOutstandingDuePaise: Number(totalDue),
        byPlan: Array.from(planMap.entries()).map(([planId, data]) => ({
          planId,
          planNameEn: data.planNameEn,
          orderCount: data.orderCount,
          verifiedPaise: Number(data.verified),
        })),
      };
    });
  }
}
