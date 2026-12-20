import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AccountActivationResponseDto,
  ActivationInvitationSummaryDto,
  PaginatedRegistrationsResponseDto,
  RegistrationApproveResponseDto,
  RegistrationRequestDto,
  RegistrationSubmitResponseDto,
  RoleCode,
} from '@gym/types';
import type {
  ActivateAccountInput,
  ApproveRegistrationInput,
  ListRegistrationRequestsQuery,
  RejectRegistrationInput,
  SubmitPublicRegistrationInput,
  SuspendRegistrationInput,
} from '@gym/validation';
import { generateUuidV7, type Prisma, runWithTenantContext } from '@gym/database';
import { EMAIL_PROVIDER_TOKEN, type EmailProvider } from '../../../infra/email.provider';
import { PrismaService } from '../../../infra/prisma.service';
import { PasswordHashService } from '../crypto/password-hash.service';

const INVITATION_TTL_HOURS = 24;
const MAX_DELIVERY_ATTEMPTS = 5;
const STAFF_ROLES_REQUIRING_MFA: ReadonlySet<RoleCode> = new Set([
  'TRAINER',
  'STAFF',
  'GYM_ADMIN',
  'GYM_OWNER',
]);

function hashActivationToken(plaintextToken: string): string {
  return createHash('sha256').update(plaintextToken, 'utf8').digest('hex');
}

function generateLoginId(): string {
  // Human-readable unique per-gym login ID (e.g. GYM-A1B2C3D4)
  return `GYM-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function generateSecureActivationToken(): string {
  return randomBytes(32).toString('base64url');
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

@Injectable()
export class RegistrationApprovalService {
  private readonly logger = new Logger(RegistrationApprovalService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PasswordHashService) private readonly passwordHash: PasswordHashService,
    @Inject(EMAIL_PROVIDER_TOKEN) private readonly emailProvider: EmailProvider,
    @Inject(ConfigService) private readonly configService: ConfigService,
  ) {}

  private toInvitationDto(inv: {
    id: string;
    loginId: string;
    email: string;
    expiresAt: Date;
    usedAt: Date | null;
    revokedAt: Date | null;
    deliveryStatus: string;
    deliveryAttempts: number;
    lastDeliveryError: string | null;
    sentAt: Date | null;
    createdAt: Date;
  }): ActivationInvitationSummaryDto {
    return {
      id: inv.id,
      loginId: inv.loginId,
      email: inv.email,
      expiresAt: inv.expiresAt.toISOString(),
      usedAt: inv.usedAt ? inv.usedAt.toISOString() : null,
      revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
      deliveryStatus: inv.deliveryStatus as ActivationInvitationSummaryDto['deliveryStatus'],
      deliveryAttempts: inv.deliveryAttempts,
      lastDeliveryError: inv.lastDeliveryError,
      sentAt: inv.sentAt ? inv.sentAt.toISOString() : null,
      createdAt: inv.createdAt.toISOString(),
    };
  }

  private toRequestDto(row: {
    id: string;
    gymId: string;
    fullName: string;
    email: string;
    phone: string;
    requestedRole: string;
    status: string;
    assignedLoginId: string | null;
    userId: string | null;
    reviewedByUserId: string | null;
    reviewedAt: Date | null;
    rejectionReason: string | null;
    suspensionReason: string | null;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
    invitations: Array<{
      id: string;
      loginId: string;
      email: string;
      expiresAt: Date;
      usedAt: Date | null;
      revokedAt: Date | null;
      deliveryStatus: string;
      deliveryAttempts: number;
      lastDeliveryError: string | null;
      sentAt: Date | null;
      createdAt: Date;
    }>;
  }): RegistrationRequestDto {
    const latest = row.invitations[0] ? this.toInvitationDto(row.invitations[0]) : null;
    return {
      id: row.id,
      gymId: row.gymId,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone,
      requestedRole: row.requestedRole as RoleCode,
      status: row.status as RegistrationRequestDto['status'],
      assignedLoginId: row.assignedLoginId,
      userId: row.userId,
      reviewedByUserId: row.reviewedByUserId,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      rejectionReason: row.rejectionReason,
      suspensionReason: row.suspensionReason,
      notes: row.notes,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      latestInvitation: latest,
    };
  }

  private buildActivationEmail(params: {
    gymName: string;
    fullName: string;
    loginId: string;
    activationUrl: string;
    expiresAt: Date;
    supportEmail: string;
  }): { subject: string; text: string; html: string } {
    const expiryIso = params.expiresAt.toISOString();
    const subject = `Welcome to ${params.gymName} — Activate Your Account`;
    const text = [
      `Hello ${params.fullName},`,
      '',
      `Welcome to ${params.gymName}! Your registration has been approved.`,
      `Assigned Login ID: ${params.loginId}`,
      `Activate your account and set your password (HTTPS, single-use): ${params.activationUrl}`,
      `This activation link expires at: ${expiryIso}`,
      '',
      `Need help? Contact support at ${params.supportEmail}`,
    ].join('\n');

    const html = `<p>Hello ${escapeHtml(params.fullName)},</p>
<p>Welcome to <strong>${escapeHtml(params.gymName)}</strong>! Your registration has been approved.</p>
<p><strong>Assigned Login ID:</strong> ${escapeHtml(params.loginId)}</p>
<p><a href="${escapeHtml(params.activationUrl)}">Activate your account and set your password</a> (single-use link).</p>
<p>This activation link expires at <strong>${escapeHtml(expiryIso)}</strong>.</p>
<p>Need help? Contact support at ${escapeHtml(params.supportEmail)}.</p>`;

    return { subject, text, html };
  }

  private buildActivationUrl(plaintextToken: string, gymSlug: string): string {
    const configuredBase = this.configService.get<string>('PUBLIC_APP_BASE_URL');
    const base =
      configuredBase && configuredBase.startsWith('https://')
        ? configuredBase.replace(/\/+$/, '')
        : 'https://app.invalid';
    return `${base}/activate?token=${encodeURIComponent(plaintextToken)}&gym=${encodeURIComponent(gymSlug)}`;
  }

  /**
   * Public registration intake.
   * Always returns a generic `RECEIVED` response to prevent email/phone enumeration.
   * Public callers can never select privileged roles or grant themselves active access.
   */
  async submitPublicRegistration(
    input: SubmitPublicRegistrationInput,
  ): Promise<RegistrationSubmitResponseDto> {
    const genericResponse: RegistrationSubmitResponseDto = {
      status: 'RECEIVED',
      message:
        'If your details are eligible, your registration request has been submitted for admin approval.',
    };

    const gym = await this.prisma.gym.findUnique({
      where: { slug: input.gymSlug.toLowerCase() },
      select: { id: true, name: true },
    });
    if (!gym) {
      return genericResponse;
    }

    const normalizedEmail = input.email.trim().toLowerCase();

    try {
      await runWithTenantContext(this.prisma, gym.id, async (tx) => {
        const existingUser = await tx.user.findFirst({
          where: {
            gymId: gym.id,
            OR: [{ phone: input.phone }, { email: normalizedEmail }],
          },
          select: { id: true },
        });
        if (existingUser) {
          return;
        }

        const existingReq = await tx.registrationRequest.findFirst({
          where: {
            gymId: gym.id,
            status: {
              in: ['REGISTERED', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVATION_PENDING', 'ACTIVE'],
            },
            OR: [{ email: normalizedEmail }, { phone: input.phone }],
          },
          select: { id: true },
        });
        if (existingReq) {
          return;
        }

        const requestId = generateUuidV7();
        await tx.registrationRequest.create({
          data: {
            id: requestId,
            gymId: gym.id,
            fullName: input.fullName,
            email: normalizedEmail,
            phone: input.phone,
            requestedRole: 'MEMBER',
            status: 'PENDING_APPROVAL',
            notes: input.notes ?? null,
          },
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            gymId: gym.id,
            action: 'REGISTRATION_SUBMITTED',
            targetType: 'REGISTRATION_REQUEST',
            targetId: requestId,
            metadata: { requestedRole: 'MEMBER', status: 'PENDING_APPROVAL' },
          },
        });
      });
    } catch {
      // Suppress unique-constraint conflicts to preserve anti-enumeration
    }

    return genericResponse;
  }

  async listRegistrations(
    gymId: string,
    query: ListRegistrationRequestsQuery,
  ): Promise<PaginatedRegistrationsResponseDto> {
    const where: Prisma.RegistrationRequestWhereInput = {
      gymId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search } },
              { assignedLoginId: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.pageSize;
    const [rows, total] = await runWithTenantContext(this.prisma, gymId, (tx) =>
      Promise.all([
        tx.registrationRequest.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take: query.pageSize,
          include: {
            invitations: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        }),
        tx.registrationRequest.count({ where }),
      ]),
    );

    return {
      items: rows.map((row) => this.toRequestDto(row)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getRegistration(gymId: string, requestId: string): Promise<RegistrationRequestDto> {
    const row = await runWithTenantContext(this.prisma, gymId, (tx) =>
      tx.registrationRequest.findUnique({
        where: { gymId_id: { gymId, id: requestId } },
        include: {
          invitations: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
    );

    if (!row) {
      throw new NotFoundException('Registration request not found in tenant');
    }

    return this.toRequestDto(row);
  }

  async approveRegistration(
    gymId: string,
    requestId: string,
    actorUserId: string,
    input: ApproveRegistrationInput,
  ): Promise<RegistrationApproveResponseDto> {
    const requestedRoleValue: string = input.assignRole ?? 'MEMBER';
    if (requestedRoleValue === 'SUPER_ADMIN' || requestedRoleValue === 'GYM_OWNER') {
      throw new ForbiddenException('Cannot assign privileged owner or platform roles via approval');
    }
    const targetRole = requestedRoleValue as RoleCode;

    const plaintextToken = generateSecureActivationToken();
    const tokenHash = hashActivationToken(plaintextToken);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
    const loginId = generateLoginId();

    const result = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT "id", "status"::text AS status
        FROM "public"."registration_requests"
        WHERE "gym_id" = ${gymId}::uuid AND "id" = ${requestId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Registration request not found in tenant');
      }
      if (locked[0]?.status !== 'PENDING_APPROVAL' && locked[0]?.status !== 'REGISTERED') {
        throw new ConflictException(
          `Registration request in status ${locked[0]?.status} cannot be approved`,
        );
      }

      const reqRow = await tx.registrationRequest.findUniqueOrThrow({
        where: { gymId_id: { gymId, id: requestId } },
      });

      const gym = await tx.gym.findUniqueOrThrow({
        where: { id: gymId },
        select: { name: true, slug: true },
      });

      const roleRecord = await tx.role.findUnique({
        where: { code: targetRole },
        select: { id: true },
      });
      if (!roleRecord) {
        throw new BadRequestException(`Role ${targetRole} is not configured`);
      }

      const userId = generateUuidV7();
      await tx.user.create({
        data: {
          id: userId,
          gymId,
          loginId,
          phone: reqRow.phone,
          email: reqRow.email,
          isActive: false,
          mfaRequired: STAFF_ROLES_REQUIRING_MFA.has(targetRole),
          mfaEnabled: false,
        },
      });

      await tx.userRole.create({
        data: {
          id: generateUuidV7(),
          gymId,
          userId,
          roleId: roleRecord.id,
          assignedByUserId: actorUserId,
        },
      });

      const invitationId = generateUuidV7();
      const invitation = await tx.accountActivationInvitation.create({
        data: {
          id: invitationId,
          gymId,
          registrationRequestId: requestId,
          userId,
          email: reqRow.email,
          loginId,
          tokenHash,
          expiresAt,
          deliveryStatus: 'PENDING',
          deliveryAttempts: 0,
        },
      });

      const updatedReq = await tx.registrationRequest.update({
        where: { gymId_id: { gymId, id: requestId } },
        data: {
          status: 'ACTIVATION_PENDING',
          requestedRole: targetRole,
          assignedLoginId: loginId,
          userId,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
        },
        include: {
          invitations: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });

      await tx.auditLog.createMany({
        data: [
          {
            id: generateUuidV7(),
            gymId,
            actorUserId,
            action: 'REGISTRATION_APPROVED',
            targetType: 'REGISTRATION_REQUEST',
            targetId: requestId,
            metadata: { assignedRole: targetRole, loginId, userId },
          },
          {
            id: generateUuidV7(),
            gymId,
            actorUserId,
            action: 'ACTIVATION_INVITATION_CREATED',
            targetType: 'ACCOUNT_ACTIVATION_INVITATION',
            targetId: invitationId,
            metadata: { registrationRequestId: requestId, expiresAt: expiresAt.toISOString() },
          },
        ],
      });

      return { updatedReq, invitation, gymName: gym.name, gymSlug: gym.slug };
    });

    const delivery = await this.deliverInvitationEmail({
      gymId,
      gymSlug: result.gymSlug,
      invitationId: result.invitation.id,
      gymName: result.gymName,
      fullName: result.updatedReq.fullName,
      email: result.invitation.email,
      loginId,
      plaintextToken,
      expiresAt,
      attemptNumber: 1,
    });

    return {
      registration: this.toRequestDto({
        ...result.updatedReq,
        invitations: [delivery],
      }),
      invitation: this.toInvitationDto(delivery),
    };
  }

  private async deliverInvitationEmail(params: {
    gymId: string;
    gymSlug: string;
    invitationId: string;
    gymName: string;
    fullName: string;
    email: string;
    loginId: string;
    plaintextToken: string;
    expiresAt: Date;
    attemptNumber: number;
  }) {
    const supportEmail =
      this.configService.get<string>('SUPPORT_CONTACT_EMAIL') ?? 'support@gym.invalid';
    const activationUrl = this.buildActivationUrl(params.plaintextToken, params.gymSlug);
    const message = this.buildActivationEmail({
      gymName: params.gymName,
      fullName: params.fullName,
      loginId: params.loginId,
      activationUrl,
      expiresAt: params.expiresAt,
      supportEmail,
    });

    const sendResult = await this.emailProvider.send({
      to: params.email,
      ...message,
      idempotencyKey: `activation:${params.invitationId}:attempt:${params.attemptNumber}`,
    });

    return runWithTenantContext(this.prisma, params.gymId, async (tx) =>
      tx.accountActivationInvitation.update({
        where: { gymId_id: { gymId: params.gymId, id: params.invitationId } },
        data: {
          deliveryStatus: sendResult.status,
          deliveryAttempts: { increment: 1 },
          lastAttemptAt: new Date(),
          lastDeliveryError: sendResult.error ?? null,
          ...(sendResult.status === 'SENT' ? { sentAt: new Date() } : {}),
        },
      }),
    );
  }

  async rejectRegistration(
    gymId: string,
    requestId: string,
    actorUserId: string,
    input: RejectRegistrationInput,
  ): Promise<RegistrationRequestDto> {
    const updated = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT "status"::text AS status
        FROM "public"."registration_requests"
        WHERE "gym_id" = ${gymId}::uuid AND "id" = ${requestId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Registration request not found in tenant');
      }
      if (locked[0]?.status !== 'PENDING_APPROVAL' && locked[0]?.status !== 'REGISTERED') {
        throw new ConflictException(
          `Registration request in status ${locked[0]?.status} cannot be rejected`,
        );
      }

      const row = await tx.registrationRequest.update({
        where: { gymId_id: { gymId, id: requestId } },
        data: {
          status: 'REJECTED',
          rejectionReason: input.reason,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
        },
        include: { invitations: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'REGISTRATION_REJECTED',
          targetType: 'REGISTRATION_REQUEST',
          targetId: requestId,
          metadata: { reason: input.reason },
        },
      });

      return row;
    });

    return this.toRequestDto(updated);
  }

  async suspendRegistration(
    gymId: string,
    requestId: string,
    actorUserId: string,
    input: SuspendRegistrationInput,
  ): Promise<RegistrationRequestDto> {
    const updated = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: string; user_id: string | null }>>`
        SELECT "status"::text AS status, "user_id"
        FROM "public"."registration_requests"
        WHERE "gym_id" = ${gymId}::uuid AND "id" = ${requestId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Registration request not found in tenant');
      }

      const now = new Date();
      await tx.accountActivationInvitation.updateMany({
        where: {
          gymId,
          registrationRequestId: requestId,
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      if (locked[0]?.user_id) {
        await tx.user.update({
          where: { gymId_id: { gymId, id: locked[0].user_id } },
          data: {
            isActive: false,
            suspendedAt: now,
            suspensionReason: input.reason,
            tokenEpoch: { increment: 1 },
          },
        });
      }

      const row = await tx.registrationRequest.update({
        where: { gymId_id: { gymId, id: requestId } },
        data: { status: 'SUSPENDED', suspensionReason: input.reason },
        include: { invitations: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'REGISTRATION_SUSPENDED',
          targetType: 'REGISTRATION_REQUEST',
          targetId: requestId,
          metadata: { reason: input.reason },
        },
      });

      return row;
    });

    return this.toRequestDto(updated);
  }

  async resendActivationEmail(
    gymId: string,
    requestId: string,
    actorUserId: string,
  ): Promise<RegistrationApproveResponseDto> {
    const plaintextToken = generateSecureActivationToken();
    const tokenHash = hashActivationToken(plaintextToken);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

    const prepared = await runWithTenantContext(this.prisma, gymId, async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: string; user_id: string | null }>>`
        SELECT "status"::text AS status, "user_id"
        FROM "public"."registration_requests"
        WHERE "gym_id" = ${gymId}::uuid AND "id" = ${requestId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Registration request not found in tenant');
      }
      const status = locked[0]?.status;
      if (status !== 'ACTIVATION_PENDING' && status !== 'EXPIRED_INVITATION') {
        throw new ConflictException(`Cannot resend activation in status ${status}`);
      }
      if (!locked[0]?.user_id) {
        throw new ConflictException('Registration does not have an assigned account');
      }

      const totalCount = await tx.accountActivationInvitation.count({
        where: { gymId, registrationRequestId: requestId },
      });
      if (totalCount >= MAX_DELIVERY_ATTEMPTS) {
        throw new ConflictException('Maximum activation invitation resend limit reached');
      }

      const reqRow = await tx.registrationRequest.findUniqueOrThrow({
        where: { gymId_id: { gymId, id: requestId } },
      });
      if (!reqRow.assignedLoginId) {
        throw new ConflictException('Registration does not have an assigned login ID');
      }

      const gym = await tx.gym.findUniqueOrThrow({
        where: { id: gymId },
        select: { name: true, slug: true },
      });

      // Revoke any existing active invitation so partial unique index guarantees at most one active
      await tx.accountActivationInvitation.updateMany({
        where: {
          gymId,
          registrationRequestId: requestId,
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      const invitationId = generateUuidV7();
      const invitation = await tx.accountActivationInvitation.create({
        data: {
          id: invitationId,
          gymId,
          registrationRequestId: requestId,
          userId: locked[0].user_id,
          email: reqRow.email,
          loginId: reqRow.assignedLoginId,
          tokenHash,
          expiresAt,
          deliveryStatus: 'PENDING',
          deliveryAttempts: 0,
        },
      });

      const updatedReq = await tx.registrationRequest.update({
        where: { gymId_id: { gymId, id: requestId } },
        data: { status: 'ACTIVATION_PENDING' },
        include: { invitations: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId,
          actorUserId,
          action: 'ACTIVATION_INVITATION_RESENT',
          targetType: 'ACCOUNT_ACTIVATION_INVITATION',
          targetId: invitationId,
          metadata: { registrationRequestId: requestId, expiresAt: expiresAt.toISOString() },
        },
      });

      return { updatedReq, invitation, gymName: gym.name, gymSlug: gym.slug };
    });

    const delivery = await this.deliverInvitationEmail({
      gymId,
      gymSlug: prepared.gymSlug,
      invitationId: prepared.invitation.id,
      gymName: prepared.gymName,
      fullName: prepared.updatedReq.fullName,
      email: prepared.invitation.email,
      loginId: prepared.invitation.loginId,
      plaintextToken,
      expiresAt,
      attemptNumber: 1,
    });

    return {
      registration: this.toRequestDto({ ...prepared.updatedReq, invitations: [delivery] }),
      invitation: this.toInvitationDto(delivery),
    };
  }

  /**
   * Single-use account activation via cryptographically secure token.
   * Never logs plaintext tokens or passwords.
   */
  async activateAccount(
    gymSlug: string,
    input: ActivateAccountInput,
  ): Promise<AccountActivationResponseDto> {
    const gym = await this.prisma.gym.findUnique({
      where: { slug: gymSlug.toLowerCase() },
      select: { id: true },
    });
    if (!gym) {
      throw new BadRequestException('Invalid or expired activation token');
    }

    const tokenHash = hashActivationToken(input.token);
    const passwordHashValue = await this.passwordHash.hashSecret(input.password);

    return runWithTenantContext(this.prisma, gym.id, async (tx) => {
      const invRows = await tx.$queryRaw<
        Array<{
          id: string;
          registration_request_id: string;
          user_id: string;
          login_id: string;
          expires_at: Date;
          used_at: Date | null;
          revoked_at: Date | null;
        }>
      >`
        SELECT "id", "registration_request_id", "user_id", "login_id", "expires_at", "used_at", "revoked_at"
        FROM "public"."account_activation_invitations"
        WHERE "gym_id" = ${gym.id}::uuid AND "token_hash" = ${tokenHash}
        FOR UPDATE
      `;

      const inv = invRows[0];
      if (!inv || inv.used_at !== null || inv.revoked_at !== null) {
        throw new BadRequestException('Invalid or expired activation token');
      }

      const now = new Date();
      if (inv.expires_at.getTime() <= now.getTime()) {
        await tx.accountActivationInvitation.update({
          where: { gymId_id: { gymId: gym.id, id: inv.id } },
          data: { revokedAt: now },
        });
        await tx.registrationRequest.update({
          where: { gymId_id: { gymId: gym.id, id: inv.registration_request_id } },
          data: { status: 'EXPIRED_INVITATION' },
        });
        throw new BadRequestException('Invalid or expired activation token');
      }

      const reqRow = await tx.registrationRequest.findUniqueOrThrow({
        where: { gymId_id: { gymId: gym.id, id: inv.registration_request_id } },
        select: { status: true, requestedRole: true },
      });
      if (reqRow.status !== 'ACTIVATION_PENDING') {
        throw new BadRequestException('Registration is not eligible for activation');
      }

      await tx.accountActivationInvitation.update({
        where: { gymId_id: { gymId: gym.id, id: inv.id } },
        data: { usedAt: now },
      });

      const updatedUser = await tx.user.update({
        where: { gymId_id: { gymId: gym.id, id: inv.user_id } },
        data: {
          passwordHash: passwordHashValue,
          isActive: true,
          emailVerifiedAt: now,
        },
        select: { mfaRequired: true },
      });

      await tx.registrationRequest.update({
        where: { gymId_id: { gymId: gym.id, id: inv.registration_request_id } },
        data: { status: 'ACTIVE' },
      });

      await tx.auditLog.create({
        data: {
          id: generateUuidV7(),
          gymId: gym.id,
          actorUserId: inv.user_id,
          action: 'ACCOUNT_ACTIVATED',
          targetType: 'REGISTRATION_REQUEST',
          targetId: inv.registration_request_id,
          metadata: { loginId: inv.login_id },
        },
      });

      this.logger.log(`Account activated successfully for gym=${gym.id}`);

      return {
        status: 'ACTIVE',
        loginId: inv.login_id,
        requiresMfaEnrollment: updatedUser.mfaRequired,
        message: 'Your account has been activated. You may now sign in.',
      };
    });
  }
}
