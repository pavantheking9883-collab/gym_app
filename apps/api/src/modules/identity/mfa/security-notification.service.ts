import { Injectable, Logger } from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import { PrismaService } from '../../../infra/prisma.service';

export type SecurityRecoveryEventType =
  | 'OWNER_RECOVERY_INITIATED'
  | 'OWNER_RECOVERY_APPROVED'
  | 'OWNER_RECOVERY_COMPLETED'
  | 'OWNER_RECOVERY_CANCELLED';

type TenantTx = Parameters<Parameters<typeof runWithTenantContext>[2]>[0];

@Injectable()
export class SecurityNotificationService {
  private readonly logger = new Logger(SecurityNotificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records durable, idempotent security notifications inside the caller's
   * tenant-scoped Prisma transaction (`tx`) so recovery state transitions and
   * outbox rows commit or roll back atomically.
   *
   * - SMS alerts are queued ONLY when `phone` is present AND `phoneVerifiedAt !== null`.
   * - Never accepts user-controlled destinations and never includes plaintext
   *   approval tokens, passwords, TOTP secrets, or recovery codes in payloads.
   * - Because DEC-M2-08 (SMS/DLT vendor) is PENDING and no email provider is
   *   configured, entries are recorded as `UNAVAILABLE` rather than falsely
   *   claiming delivery.
   */
  async recordOwnerRecoveryAlertsInTx(
    tx: TenantTx,
    params: {
      gymId: string;
      ownerUserId: string;
      requestId: string;
      eventType: SecurityRecoveryEventType;
      metadata?: Record<string, unknown>;
    },
  ): Promise<Array<{ channel: 'SMS' | 'EMAIL'; status: 'UNAVAILABLE' | 'PENDING' }>> {
    const owner = await tx.user.findUnique({
      where: { gymId_id: { gymId: params.gymId, id: params.ownerUserId } },
      select: { phone: true, phoneVerifiedAt: true, email: true, emailVerifiedAt: true },
    });

    if (!owner) {
      return [];
    }

    const targets: Array<{ channel: 'SMS' | 'EMAIL'; destination: string; reason: string }> = [];
    if (owner.phone && owner.phoneVerifiedAt !== null) {
      targets.push({
        channel: 'SMS',
        destination: owner.phone,
        reason: 'DEC_M2_08_PENDING_SMS_PROVIDER',
      });
    }
    if (owner.email && owner.email.trim().length > 0 && owner.emailVerifiedAt !== null) {
      targets.push({
        channel: 'EMAIL',
        destination: owner.email.trim(),
        reason: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      });
    }

    const results: Array<{ channel: 'SMS' | 'EMAIL'; status: 'UNAVAILABLE' | 'PENDING' }> = [];

    for (const target of targets) {
      const idempotencyKey = `${params.eventType}:${params.requestId}:${target.channel}`;
      await tx.securityNotificationOutbox.upsert({
        where: { gymId_idempotencyKey: { gymId: params.gymId, idempotencyKey } },
        create: {
          id: generateUuidV7(),
          gymId: params.gymId,
          userId: params.ownerUserId,
          eventType: params.eventType,
          channel: target.channel,
          destination: target.destination,
          idempotencyKey,
          payload: {
            requestId: params.requestId,
            eventType: params.eventType,
            ...(params.metadata ?? {}),
          },
          status: 'UNAVAILABLE',
          attempts: 0,
          lastError: target.reason,
        },
        update: {},
      });
      results.push({ channel: target.channel, status: 'UNAVAILABLE' });
    }

    await tx.auditLog.create({
      data: {
        id: generateUuidV7(),
        gymId: params.gymId,
        actorUserId: params.ownerUserId,
        action: 'AUTH_OWNER_MFA_RECOVERY_NOTIFICATION_RECORDED',
        targetType: 'owner_mfa_recovery_request',
        targetId: params.requestId,
        metadata: {
          eventType: params.eventType,
          channels: results,
          unverifiedPhoneSkipped: Boolean(owner.phone && owner.phoneVerifiedAt === null),
          unverifiedEmailSkipped: Boolean(
            owner.email && owner.email.trim().length > 0 && owner.emailVerifiedAt === null,
          ),
        },
      },
    });

    this.logger.warn({
      event: 'OWNER_RECOVERY_NOTIFICATION_UNAVAILABLE',
      gymId: params.gymId,
      requestId: params.requestId,
      eventType: params.eventType,
    });

    return results;
  }

  async recordOwnerRecoveryAlerts(params: {
    gymId: string;
    ownerUserId: string;
    requestId: string;
    eventType: SecurityRecoveryEventType;
    metadata?: Record<string, unknown>;
  }): Promise<Array<{ channel: 'SMS' | 'EMAIL'; status: 'UNAVAILABLE' | 'PENDING' }>> {
    return runWithTenantContext(this.prisma, params.gymId, (tx) =>
      this.recordOwnerRecoveryAlertsInTx(tx, params),
    );
  }
}
