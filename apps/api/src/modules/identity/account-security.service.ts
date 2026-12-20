import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import type { RoleCode } from '@gym/types';
import { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';

const TOKEN_EPOCH_TTL_SECONDS = 900;
const SESSION_REVOKED_TTL_SECONDS = 960;

export interface AccountStatusActionParams {
  gymId: string;
  actorUserId: string;
  targetUserId: string;
  reason: string;
}

export type TenantTx = Parameters<Parameters<typeof runWithTenantContext>[2]>[0];

@Injectable()
export class AccountSecurityService {
  private readonly logger = new Logger(AccountSecurityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async suspendAccount(params: AccountStatusActionParams): Promise<{
    userId: string;
    tokenEpoch: number;
    suspendedAt: string;
  }> {
    const result = await runWithTenantContext(this.prisma, params.gymId, (tx) =>
      this.suspendAccountInTx(tx, params),
    );

    await this.syncRevokedTokenEpoch(
      params.gymId,
      result.userId,
      result.tokenEpoch,
      result.familyIds,
    );

    return {
      userId: result.userId,
      tokenEpoch: result.tokenEpoch,
      suspendedAt: result.suspendedAt,
    };
  }

  async suspendAccountInTx(
    tx: TenantTx,
    params: AccountStatusActionParams,
  ): Promise<{
    userId: string;
    tokenEpoch: number;
    suspendedAt: string;
    familyIds: string[];
  }> {
    if (params.actorUserId === params.targetUserId) {
      throw new ForbiddenException({
        errorCode: 'SELF_ACTION_FORBIDDEN',
        message: 'Cannot suspend your own account',
      });
    }

    await this.assertActorAuthorized(tx, params.gymId, params.actorUserId, params.targetUserId);
    const now = new Date();

    const updated = await tx.user.update({
      where: { gymId_id: { gymId: params.gymId, id: params.targetUserId } },
      data: {
        suspendedAt: now,
        suspensionReason: params.reason,
        tokenEpoch: { increment: 1 },
      },
      select: { id: true, tokenEpoch: true },
    });

    const activeFamilies = await tx.refreshToken.findMany({
      where: { gymId: params.gymId, userId: params.targetUserId, revokedAt: null },
      select: { familyId: true },
      distinct: ['familyId'],
    });

    await tx.refreshToken.updateMany({
      where: { gymId: params.gymId, userId: params.targetUserId, revokedAt: null },
      data: { revokedAt: now, revocationReason: 'ACCOUNT_SUSPENDED' },
    });

    await tx.auditLog.create({
      data: {
        id: generateUuidV7(),
        gymId: params.gymId,
        actorUserId: params.actorUserId,
        action: 'AUTH_ACCOUNT_SUSPENDED',
        targetType: 'user',
        targetId: params.targetUserId,
        metadata: {
          reason: params.reason,
          newTokenEpoch: updated.tokenEpoch,
          revokedFamilies: activeFamilies.length,
        },
      },
    });

    return {
      userId: updated.id,
      tokenEpoch: updated.tokenEpoch,
      suspendedAt: now.toISOString(),
      familyIds: activeFamilies.map((f) => f.familyId),
    };
  }

  async deactivateAccount(params: AccountStatusActionParams): Promise<{
    userId: string;
    tokenEpoch: number;
    isActive: boolean;
  }> {
    const result = await runWithTenantContext(this.prisma, params.gymId, (tx) =>
      this.deactivateAccountInTx(tx, params),
    );

    await this.syncRevokedTokenEpoch(
      params.gymId,
      result.userId,
      result.tokenEpoch,
      result.familyIds,
    );

    return {
      userId: result.userId,
      tokenEpoch: result.tokenEpoch,
      isActive: false,
    };
  }

  async deactivateAccountInTx(
    tx: TenantTx,
    params: AccountStatusActionParams,
  ): Promise<{
    userId: string;
    tokenEpoch: number;
    familyIds: string[];
  }> {
    if (params.actorUserId === params.targetUserId) {
      throw new ForbiddenException({
        errorCode: 'SELF_ACTION_FORBIDDEN',
        message: 'Cannot deactivate your own account',
      });
    }

    await this.assertActorAuthorized(tx, params.gymId, params.actorUserId, params.targetUserId);
    const now = new Date();

    const updated = await tx.user.update({
      where: { gymId_id: { gymId: params.gymId, id: params.targetUserId } },
      data: {
        isActive: false,
        suspensionReason: params.reason,
        tokenEpoch: { increment: 1 },
      },
      select: { id: true, tokenEpoch: true },
    });

    const activeFamilies = await tx.refreshToken.findMany({
      where: { gymId: params.gymId, userId: params.targetUserId, revokedAt: null },
      select: { familyId: true },
      distinct: ['familyId'],
    });

    await tx.refreshToken.updateMany({
      where: { gymId: params.gymId, userId: params.targetUserId, revokedAt: null },
      data: { revokedAt: now, revocationReason: 'ACCOUNT_DEACTIVATED' },
    });

    await tx.auditLog.create({
      data: {
        id: generateUuidV7(),
        gymId: params.gymId,
        actorUserId: params.actorUserId,
        action: 'AUTH_ACCOUNT_DEACTIVATED',
        targetType: 'user',
        targetId: params.targetUserId,
        metadata: {
          reason: params.reason,
          newTokenEpoch: updated.tokenEpoch,
          revokedFamilies: activeFamilies.length,
        },
      },
    });

    return {
      userId: updated.id,
      tokenEpoch: updated.tokenEpoch,
      familyIds: activeFamilies.map((f) => f.familyId),
    };
  }

  async reactivateAccount(params: AccountStatusActionParams): Promise<{
    userId: string;
    isActive: boolean;
  }> {
    return runWithTenantContext(this.prisma, params.gymId, (tx) =>
      this.reactivateAccountInTx(tx, params),
    );
  }

  async reactivateAccountInTx(
    tx: TenantTx,
    params: AccountStatusActionParams,
  ): Promise<{
    userId: string;
    isActive: boolean;
  }> {
    await this.assertActorAuthorized(tx, params.gymId, params.actorUserId, params.targetUserId);

    const updated = await tx.user.update({
      where: { gymId_id: { gymId: params.gymId, id: params.targetUserId } },
      data: {
        isActive: true,
        suspendedAt: null,
        suspensionReason: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      select: { id: true, isActive: true },
    });

    await tx.auditLog.create({
      data: {
        id: generateUuidV7(),
        gymId: params.gymId,
        actorUserId: params.actorUserId,
        action: 'AUTH_ACCOUNT_REACTIVATED',
        targetType: 'user',
        targetId: params.targetUserId,
        metadata: { reason: params.reason },
      },
    });

    return { userId: updated.id, isActive: updated.isActive };
  }

  async syncRevokedTokenEpoch(
    gymId: string,
    userId: string,
    newTokenEpoch: number,
    familyIds: string[],
  ): Promise<void> {
    const client = this.redis.getClient();
    const epochKey = `user:token_epoch:${gymId}:${userId}`;

    try {
      const pipeline = client.pipeline();
      pipeline.set(epochKey, String(newTokenEpoch), 'EX', TOKEN_EPOCH_TTL_SECONDS);
      for (const familyId of familyIds) {
        pipeline.set(
          `session:revoked:${gymId}:${familyId}`,
          '1',
          'EX',
          SESSION_REVOKED_TTL_SECONDS,
        );
      }
      const results = await pipeline.exec();
      if (!results || results.some(([err]) => err !== null)) {
        throw new Error('Redis pipeline partial failure');
      }
      return;
    } catch (setErr) {
      // Record durable PostgreSQL outbox entry for eventual-consistency reconciliation
      // even when Redis/BullMQ are unavailable.
      await this.recordRedisSyncOutbox(
        gymId,
        userId,
        newTokenEpoch,
        familyIds,
        setErr instanceof Error ? setErr.message : 'redis_set_failed',
      );

      try {
        await client.del(epochKey);
      } catch {
        this.logger.error({
          event: 'AUTH_REDIS_EPOCH_SYNC_FAILED',
          gymId,
          userId,
          newTokenEpoch,
        });
        throw new ServiceUnavailableException({
          errorCode: 'AUTH_REDIS_EPOCH_SYNC_FAILED',
          message: 'Session revocation cache synchronization failed',
        });
      }
    }
  }

  async reconcilePendingOutbox(gymId: string, outboxId: string): Promise<boolean> {
    const row = await runWithTenantContext(this.prisma, gymId, (tx) =>
      tx.redisSyncOutbox.findUnique({ where: { id: outboxId } }),
    );
    if (!row || row.status === 'RECONCILED') {
      return true;
    }

    const client = this.redis.getClient();
    const epochKey = `user:token_epoch:${gymId}:${row.userId}`;
    const existingRaw = await client.get(epochKey);
    const existingEpoch = existingRaw ? Number.parseInt(existingRaw, 10) : 0;
    const effectiveEpoch = Number.isNaN(existingEpoch)
      ? row.targetEpoch
      : Math.max(existingEpoch, row.targetEpoch);

    const pipeline = client.pipeline();
    pipeline.set(epochKey, String(effectiveEpoch), 'EX', TOKEN_EPOCH_TTL_SECONDS);
    for (const familyId of row.familyIds) {
      pipeline.set(`session:revoked:${gymId}:${familyId}`, '1', 'EX', SESSION_REVOKED_TTL_SECONDS);
    }
    const results = await pipeline.exec();
    if (!results || results.some(([err]) => err !== null)) {
      await runWithTenantContext(this.prisma, gymId, (tx) =>
        tx.redisSyncOutbox.update({
          where: { id: outboxId },
          data: { attempts: { increment: 1 }, lastError: 'redis_reconcile_failed' },
        }),
      );
      return false;
    }

    await runWithTenantContext(this.prisma, gymId, (tx) =>
      tx.redisSyncOutbox.update({
        where: { id: outboxId },
        data: {
          status: 'RECONCILED',
          attempts: { increment: 1 },
          reconciledAt: new Date(),
          lastError: null,
        },
      }),
    );
    return true;
  }

  private async recordRedisSyncOutbox(
    gymId: string,
    userId: string,
    targetEpoch: number,
    familyIds: string[],
    errorReason: string,
  ): Promise<void> {
    const idempotencyKey = `epoch:${gymId}:${userId}:${targetEpoch}`;
    await runWithTenantContext(this.prisma, gymId, async (tx) => {
      await tx.redisSyncOutbox.upsert({
        where: { gymId_idempotencyKey: { gymId, idempotencyKey } },
        create: {
          id: generateUuidV7(),
          gymId,
          userId,
          targetEpoch,
          familyIds,
          idempotencyKey,
          status: 'PENDING',
          attempts: 0,
          lastError: errorReason,
        },
        update: {
          familyIds,
          lastError: errorReason,
        },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId: userId,
          action: 'AUTH_REDIS_RECONCILIATION_QUEUED',
          targetType: 'user',
          targetId: userId,
          metadata: { targetEpoch, familyCount: familyIds.length },
        },
      });
    });
  }

  private async assertActorAuthorized(
    tx: Parameters<Parameters<typeof runWithTenantContext>[2]>[0],
    gymId: string,
    actorUserId: string,
    targetUserId: string,
  ): Promise<void> {
    const [actor, target] = await Promise.all([
      tx.user.findUnique({
        where: { gymId_id: { gymId, id: actorUserId } },
        select: {
          id: true,
          isActive: true,
          suspendedAt: true,
          deletedAt: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      }),
      tx.user.findUnique({
        where: { gymId_id: { gymId, id: targetUserId } },
        select: {
          id: true,
          deletedAt: true,
          userRoles: {
            where: { revokedAt: null },
            select: { role: { select: { code: true } } },
          },
        },
      }),
    ]);

    if (!actor || actor.deletedAt !== null || !actor.isActive || actor.suspendedAt !== null) {
      throw new ForbiddenException({
        errorCode: 'ACTOR_INACTIVE',
        message: 'Actor account is not active',
      });
    }

    if (!target || target.deletedAt !== null) {
      throw new NotFoundException({
        errorCode: 'USER_NOT_FOUND',
        message: 'Target user not found',
      });
    }

    const actorRoles = actor.userRoles.map((r) => r.role.code as RoleCode);
    const targetRoles = target.userRoles.map((r) => r.role.code as RoleCode);

    const isSuperAdmin = actorRoles.includes('SUPER_ADMIN');
    const isGymOwner = actorRoles.includes('GYM_OWNER');

    if (!isSuperAdmin && !isGymOwner) {
      throw new ForbiddenException({
        errorCode: 'INSUFFICIENT_ROLE',
        message: 'Only GYM_OWNER or SUPER_ADMIN may manage account security status',
      });
    }

    if (targetRoles.includes('SUPER_ADMIN') && !isSuperAdmin) {
      throw new ForbiddenException({
        errorCode: 'INSUFFICIENT_ROLE',
        message: 'Cannot modify a SUPER_ADMIN account',
      });
    }
  }
}
