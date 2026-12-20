import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { generateUuidV7, runWithTenantContext } from '@gym/database';
import { PrismaService } from '../../infra/prisma.service';

export type TenantTx = Parameters<Parameters<typeof runWithTenantContext>[2]>[0];

const PREFIX_PATTERN = /^[A-Z0-9]{2,16}$/;

export function formatMemberCode(prefix: string, sequence: number): string {
  return `${prefix}-${String(sequence).padStart(6, '0')}`;
}

@Injectable()
export class MemberCodeAllocationService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Atomically increments the per-gym monotonic sequence counter inside the caller's
   * `runWithTenantContext()` transaction using PostgreSQL row-level locking (`UPDATE ... RETURNING`).
   * Never reuses issued numbers, never resets on prefix change, and never hardcodes a global prefix.
   */
  async allocateNextMemberCode(
    tx: TenantTx,
    gymId: string,
  ): Promise<{ memberCode: string; prefix: string; sequence: number }> {
    const rows = await tx.$queryRaw<Array<{ prefix: string; last_sequence: number }>>`
      UPDATE "gym_member_code_sequences"
      SET "last_sequence" = "last_sequence" + 1,
          "updated_at" = CURRENT_TIMESTAMP
      WHERE "gym_id" = ${gymId}::uuid
      RETURNING "prefix", "last_sequence"
    `;

    const updated = rows[0];
    if (!updated) {
      throw new ServiceUnavailableException({
        errorCode: 'MEMBER_CODE_NOT_CONFIGURED',
        message: 'Gym member-code prefix and sequence are not configured',
      });
    }

    return {
      memberCode: formatMemberCode(updated.prefix, updated.last_sequence),
      prefix: updated.prefix,
      sequence: updated.last_sequence,
    };
  }

  /**
   * Updates only the prospective prefix for a gym without resetting `last_sequence`
   * and without modifying any existing `member_profiles.member_code` (DEC-M2-C-03).
   */
  async updatePrefix(params: {
    gymId: string;
    actorUserId: string;
    newPrefix: string;
    reason: string;
  }): Promise<{ gymId: string; previousPrefix: string; newPrefix: string; lastSequence: number }> {
    const normalized = params.newPrefix.trim().toUpperCase();
    if (!PREFIX_PATTERN.test(normalized)) {
      throw new BadRequestException({
        errorCode: 'INVALID_MEMBER_CODE_PREFIX',
        message: 'Member-code prefix must be 2-16 uppercase alphanumeric characters',
      });
    }

    return runWithTenantContext(this.prisma, params.gymId, async (tx) => {
      const existingRows = await tx.$queryRaw<Array<{ prefix: string; last_sequence: number }>>`
        SELECT "prefix", "last_sequence"
        FROM "gym_member_code_sequences"
        WHERE "gym_id" = ${params.gymId}::uuid
        FOR UPDATE
      `;
      const existing = existingRows[0];
      if (!existing) {
        throw new ServiceUnavailableException({
          errorCode: 'MEMBER_CODE_NOT_CONFIGURED',
          message: 'Gym member-code prefix and sequence are not configured',
        });
      }

      await tx.$executeRaw`
        UPDATE "gym_member_code_sequences"
        SET "prefix" = ${normalized},
            "updated_at" = CURRENT_TIMESTAMP
        WHERE "gym_id" = ${params.gymId}::uuid
      `;

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.actorUserId,
          action: 'MEMBER_CODE_PREFIX_UPDATED',
          targetType: 'gym_member_code_sequence',
          targetId: params.gymId,
          metadata: {
            previousPrefix: existing.prefix,
            newPrefix: normalized,
            preservedSequence: existing.last_sequence,
            reason: params.reason,
          },
        },
      });

      return {
        gymId: params.gymId,
        previousPrefix: existing.prefix,
        newPrefix: normalized,
        lastSequence: existing.last_sequence,
      };
    });
  }
}
