import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AttendanceCheckInMethod,
  AttendanceQrTokenDto,
  AttendanceRecordDto,
  AttendanceRecordStatus,
  AttendanceScanResultDto,
  AttendanceSummaryDto,
} from '@gym/types';
import type {
  AttendanceCorrectionInput,
  AttendanceScanInput,
  AttendanceStaffAssistInput,
} from '@gym/validation';
import { generateUuidV7, Prisma, runWithTenantContext } from '@gym/database';
import { PrismaService } from '../../infra/prisma.service';
import { toDateOnlyUtc, toKolkataDateString } from '../memberships/membership-duration.util';
import { hashQrNonce, issueAttendanceQrToken, verifyAttendanceQrToken } from './attendance-qr.util';

@Injectable()
export class AttendanceService implements OnModuleInit {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly configService: ConfigService,
  ) {}

  onModuleInit(): void {
    // Fail fast at startup if production QR HMAC secret is missing or too weak
    this.getQrSecret();
  }

  private getQrSecret(): string {
    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const dedicated = this.configService.get<string>('ATTENDANCE_QR_SECRET')?.trim();

    if (nodeEnv === 'production') {
      if (!dedicated || dedicated.length < 32 || dedicated.includes('dev-only')) {
        throw new Error(
          'ATTENDANCE_QR_SECRET must be configured with at least 32 characters in production',
        );
      }
      return dedicated;
    }

    if (dedicated && dedicated.length >= 16) {
      return dedicated;
    }
    const jwtSecret = this.configService.get<string>('JWT_ACCESS_SECRET')?.trim();
    if (jwtSecret && jwtSecret.length >= 16) {
      return `attendance-qr:${jwtSecret}`;
    }
    return 'dev-only-attendance-qr-secret-change-in-prod';
  }

  private toDto(row: {
    id: string;
    gymId: string;
    memberId: string;
    subscriptionId: string | null;
    attendanceDate: Date;
    status: string;
    method: string;
    checkedInAt: Date;
    checkedOutAt: Date | null;
    correctedFromId: string | null;
    correctionReason: string | null;
    notes: string | null;
    member?: { memberCode: string; fullName: string };
  }): AttendanceRecordDto {
    return {
      id: row.id,
      gymId: row.gymId,
      memberId: row.memberId,
      ...(row.member ? { memberCode: row.member.memberCode, memberName: row.member.fullName } : {}),
      subscriptionId: row.subscriptionId,
      attendanceDate: row.attendanceDate.toISOString().slice(0, 10),
      status: row.status as AttendanceRecordStatus,
      method: row.method as AttendanceCheckInMethod,
      checkedInAt: row.checkedInAt.toISOString(),
      checkedOutAt: row.checkedOutAt ? row.checkedOutAt.toISOString() : null,
      correctedFromId: row.correctedFromId,
      correctionReason: row.correctionReason,
      notes: row.notes,
    };
  }

  async issueMemberQrToken(gymId: string, userId: string): Promise<AttendanceQrTokenDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({ where: { gymId, userId } });
      if (!member) throw new NotFoundException('Member profile not found');
      if (member.status === 'SUSPENDED' || member.status === 'INACTIVE') {
        throw new ForbiddenException(`Cannot issue QR code while account is ${member.status}`);
      }

      const issued = issueAttendanceQrToken(
        {
          gymId,
          memberId: member.id,
          memberCode: member.memberCode,
        },
        this.getQrSecret(),
      );

      return {
        token: issued.token,
        memberCode: member.memberCode,
        expiresAt: issued.expiresAt,
        ttlSeconds: issued.ttlSeconds,
      };
    });
  }

  private async performCheckInOrOut(
    tx: Prisma.TransactionClient,
    params: {
      gymId: string;
      memberId: string;
      actorUserId: string;
      method: AttendanceCheckInMethod;
      mode: 'CHECK_IN' | 'CHECK_OUT' | 'AUTO';
      notes?: string;
    },
  ): Promise<AttendanceScanResultDto> {
    const member = await tx.memberProfile.findFirst({
      where: { id: params.memberId, gymId: params.gymId },
    });
    if (!member) throw new NotFoundException('Member not found');
    if (member.status !== 'ACTIVE') {
      throw new ForbiddenException(`Attendance rejected: member account is ${member.status}`);
    }

    const now = new Date();
    const todayStr = toKolkataDateString(now);
    const todayDate = toDateOnlyUtc(todayStr);

    const activeSub = await tx.membershipSubscription.findFirst({
      where: {
        gymId: params.gymId,
        memberId: member.id,
        status: { in: ['ACTIVE', 'EXPIRING'] },
        startsAt: { lte: now },
        endsAtExclusive: { gt: now },
      },
      orderBy: { endsAtExclusive: 'desc' },
    });

    if (!activeSub) {
      throw new ForbiddenException('Attendance rejected: no active valid membership');
    }

    const openRecord = await tx.attendanceRecord.findFirst({
      where: {
        gymId: params.gymId,
        memberId: member.id,
        attendanceDate: todayDate,
        status: 'CHECKED_IN',
      },
    });

    const effectiveMode =
      params.mode === 'AUTO' ? (openRecord ? 'CHECK_OUT' : 'CHECK_IN') : params.mode;

    if (effectiveMode === 'CHECK_OUT') {
      if (!openRecord) {
        throw new ConflictException('No active check-in found for today to check out');
      }
      const updated = await tx.attendanceRecord.update({
        where: { id: openRecord.id },
        data: {
          status: 'CHECKED_OUT',
          checkedOutAt: now,
          ...(params.notes ? { notes: params.notes } : {}),
        },
        include: { member: { select: { memberCode: true, fullName: true } } },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.actorUserId,
          action: 'ATTENDANCE_CHECKED_OUT',
          targetType: 'AttendanceRecord',
          targetId: updated.id,
          metadata: { memberId: member.id, method: params.method },
        },
      });

      return {
        action: 'CHECKED_OUT',
        record: this.toDto(updated),
        memberName: member.fullName,
        memberCode: member.memberCode,
        membershipValidUntil: activeSub.endsAtExclusive.toISOString(),
      };
    }

    if (openRecord) {
      throw new ConflictException('Member is already checked in today');
    }

    try {
      const created = await tx.attendanceRecord.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          memberId: member.id,
          subscriptionId: activeSub.id,
          attendanceDate: todayDate,
          status: 'CHECKED_IN',
          method: params.method,
          checkedInAt: now,
          recordedByUserId: params.actorUserId,
          notes: params.notes ?? null,
        },
        include: { member: { select: { memberCode: true, fullName: true } } },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: params.gymId,
          actorUserId: params.actorUserId,
          action: 'ATTENDANCE_CHECKED_IN',
          targetType: 'AttendanceRecord',
          targetId: created.id,
          metadata: { memberId: member.id, subscriptionId: activeSub.id, method: params.method },
        },
      });

      return {
        action: 'CHECKED_IN',
        record: this.toDto(created),
        memberName: member.fullName,
        memberCode: member.memberCode,
        membershipValidUntil: activeSub.endsAtExclusive.toISOString(),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Duplicate check-in prevented');
      }
      throw error;
    }
  }

  async scanQr(
    gymId: string,
    actorUserId: string,
    input: AttendanceScanInput,
  ): Promise<AttendanceScanResultDto> {
    const verification = verifyAttendanceQrToken(input.qrToken, this.getQrSecret());
    if (!verification.ok) {
      throw new BadRequestException(`QR token rejected: ${verification.reason}`);
    }

    const { payload } = verification;
    if (payload.gid !== gymId) {
      throw new ForbiddenException('QR token does not belong to this gym');
    }

    const nonceHash = hashQrNonce(payload.n);

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      try {
        await tx.attendanceQrNonce.create({
          data: {
            id: generateUuidV7(),
            gymId,
            memberId: payload.mid,
            nonceHash,
            expiresAt: new Date(payload.exp * 1000),
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('QR token replay detected: token has already been used');
        }
        throw error;
      }

      return this.performCheckInOrOut(tx, {
        gymId,
        memberId: payload.mid,
        actorUserId,
        method: 'QR_SCAN',
        mode: input.mode,
      });
    });
  }

  async staffAssistCheckIn(
    gymId: string,
    actorUserId: string,
    input: AttendanceStaffAssistInput,
  ): Promise<AttendanceScanResultDto> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({
        where: { gymId, memberCode: { equals: input.memberCode.trim(), mode: 'insensitive' } },
      });
      if (!member) throw new NotFoundException('Member not found for the given member code');

      return this.performCheckInOrOut(tx, {
        gymId,
        memberId: member.id,
        actorUserId,
        method: 'STAFF_ASSIST',
        mode: input.mode,
        ...(input.notes ? { notes: input.notes } : {}),
      });
    });
  }

  async correctAttendance(
    gymId: string,
    actorUserId: string,
    input: AttendanceCorrectionInput,
  ): Promise<AttendanceRecordDto> {
    const newIn = new Date(input.checkedInAt);
    const newOut = input.checkedOutAt ? new Date(input.checkedOutAt) : null;
    if (newOut && newOut.getTime() < newIn.getTime()) {
      throw new BadRequestException('Check-out time cannot be earlier than check-in time');
    }

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const original = await tx.attendanceRecord.findFirst({
        where: { id: input.recordId, gymId },
      });
      if (!original) throw new NotFoundException('Attendance record not found');
      if (original.status === 'VOIDED_BY_CORRECTION') {
        throw new ConflictException('Cannot correct a record that is already voided');
      }

      await tx.attendanceRecord.update({
        where: { id: original.id },
        data: { status: 'VOIDED_BY_CORRECTION' },
      });

      const corrected = await tx.attendanceRecord.create({
        data: {
          id: generateUuidV7(),
          gymId,
          memberId: original.memberId,
          subscriptionId: original.subscriptionId,
          attendanceDate: toDateOnlyUtc(toKolkataDateString(newIn)),
          status: newOut ? 'CHECKED_OUT' : 'CHECKED_IN',
          method: 'MANUAL_CORRECTION',
          checkedInAt: newIn,
          checkedOutAt: newOut,
          recordedByUserId: actorUserId,
          correctedFromId: original.id,
          correctionReason: input.reason,
        },
        include: { member: { select: { memberCode: true, fullName: true } } },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'ATTENDANCE_CORRECTED',
          targetType: 'AttendanceRecord',
          targetId: corrected.id,
          metadata: {
            originalRecordId: original.id,
            reason: input.reason,
          },
        },
      });

      return this.toDto(corrected);
    });
  }

  async getMyAttendance(
    gymId: string,
    userId: string,
    month?: string,
  ): Promise<{ records: AttendanceRecordDto[]; summary: AttendanceSummaryDto }> {
    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const member = await tx.memberProfile.findFirst({ where: { gymId, userId } });
      if (!member) throw new NotFoundException('Member profile not found');

      const effectiveMonth =
        month && /^\d{4}-\d{2}$/.test(month) ? month : toKolkataDateString().slice(0, 7);
      const [yearStr, monthStr] = effectiveMonth.split('-');
      const start = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 1));
      const end = new Date(Date.UTC(Number(yearStr), Number(monthStr), 1));

      const rows = await tx.attendanceRecord.findMany({
        where: {
          gymId,
          memberId: member.id,
          status: { not: 'VOIDED_BY_CORRECTION' },
          attendanceDate: { gte: start, lt: end },
        },
        orderBy: { checkedInAt: 'desc' },
      });

      return {
        records: rows.map((r) => this.toDto(r)),
        summary: {
          month: effectiveMonth,
          totalVisits: rows.length,
          activeCheckIns: rows.filter((r) => r.status === 'CHECKED_IN').length,
          lastCheckInAt: rows[0] ? rows[0].checkedInAt.toISOString() : null,
        },
      };
    });
  }

  async listAttendanceReport(
    gymId: string,
    query: { from?: string; to?: string; search?: string },
  ): Promise<{
    records: AttendanceRecordDto[];
    totalVisits: number;
    currentlyCheckedIn: number;
  }> {
    const todayStr = toKolkataDateString();
    const fromDate = toDateOnlyUtc(
      query.from && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : todayStr,
    );
    const toDate = toDateOnlyUtc(
      query.to && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : todayStr,
    );

    return runWithTenantContext(this.prisma, gymId, async (tx) => {
      const where: Prisma.AttendanceRecordWhereInput = {
        gymId,
        attendanceDate: { gte: fromDate, lte: toDate },
        status: { not: 'VOIDED_BY_CORRECTION' },
      };
      if (query.search) {
        const term = query.search.trim();
        where.member = {
          OR: [
            { fullName: { contains: term, mode: 'insensitive' } },
            { memberCode: { contains: term, mode: 'insensitive' } },
          ],
        };
      }

      const rows = await tx.attendanceRecord.findMany({
        where,
        include: { member: { select: { memberCode: true, fullName: true } } },
        orderBy: { checkedInAt: 'desc' },
        take: 250,
      });

      return {
        records: rows.map((r) => this.toDto(r)),
        totalVisits: rows.length,
        currentlyCheckedIn: rows.filter((r) => r.status === 'CHECKED_IN').length,
      };
    });
  }
}
