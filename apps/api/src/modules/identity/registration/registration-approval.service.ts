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
  OrdinaryReceiptDto,
  PaginatedRegistrationsResponseDto,
  PaymentMethodType,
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

  private buildCredentialsEmail(params: {
    gymName: string;
    fullName: string;
    phone: string;
    email: string;
    loginId: string;
    initialPassword: string;
    loginUrl: string;
    supportEmail: string;
    receipt?: {
      receiptNumber: string;
      planName: string;
      amountRupees: string;
      paymentMethodLabel: string;
      paymentReference: string;
      issuedAtIst: string;
      validUntilIst: string;
    } | null;
  }): { subject: string; text: string; html: string } {
    const subject = params.receipt
      ? `Hello Hero! ${params.gymName} — Login Credentials & Payment Receipt (${params.receipt.receiptNumber})`
      : `Hello Hero! Your ${params.gymName} Login Credentials`;
    const receiptText = params.receipt
      ? [
          '',
          '--- VIRTUAL MEMBERSHIP PAYMENT RECEIPT ---',
          `Receipt No: ${params.receipt.receiptNumber}`,
          `Plan: ${params.receipt.planName}`,
          `Amount Paid: Rs. ${params.receipt.amountRupees}`,
          `Method: ${params.receipt.paymentMethodLabel}`,
          `Reference: ${params.receipt.paymentReference}`,
          `Issued: ${params.receipt.issuedAtIst} IST`,
          `Valid Until: ${params.receipt.validUntilIst} IST`,
          'Tax: Rs. 0 (GST Unregistered — Ordinary Commercial Receipt)',
          '------------------------------------------',
        ]
      : [];
    const text = [
      'Hello Hero,',
      '',
      `Welcome to ${params.gymName}, ${params.fullName}! Your registration has been approved and your account is now ACTIVE.`,
      '',
      `For login, use any one of the following:`,
      `- Email: ${params.email}`,
      `- Mobile Number: ${params.phone}`,
      `- Member ID: ${params.loginId}`,
      '',
      `Password: ${params.initialPassword}`,
      ...receiptText,
      '',
      `Login now: ${params.loginUrl}`,
      '',
      'Please change your password from Profile after your first login.',
      '',
      `Need help? Contact us at ${params.supportEmail}`,
      'Train strong,',
      `${params.gymName} Team`,
    ].join('\n');

    const receiptHtml = params.receipt
      ? `
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px 16px;margin:0 0 20px;">
        <p style="margin:0 0 8px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.9px;color:#0f172a;border-bottom:1px solid #e2e8f0;padding-bottom:6px;">
          Membership Payment Receipt · ${escapeHtml(params.receipt.receiptNumber)}
        </p>
        <table role="presentation" style="width:100%;border-collapse:collapse;font-size:12px;color:#334155;">
          <tr><td style="padding:3px 0;color:#64748b;">Plan</td><td style="padding:3px 0;text-align:right;font-weight:700;color:#0f172a;">${escapeHtml(params.receipt.planName)}</td></tr>
          <tr><td style="padding:3px 0;color:#64748b;">Amount Paid</td><td style="padding:3px 0;text-align:right;font-weight:800;color:#15803d;font-size:14px;">₹${escapeHtml(params.receipt.amountRupees)}</td></tr>
          <tr><td style="padding:3px 0;color:#64748b;">Payment Method</td><td style="padding:3px 0;text-align:right;font-weight:600;color:#1e293b;">${escapeHtml(params.receipt.paymentMethodLabel)}</td></tr>
          <tr><td style="padding:3px 0;color:#64748b;">Reference</td><td style="padding:3px 0;text-align:right;font-weight:600;color:#1e293b;">${escapeHtml(params.receipt.paymentReference)}</td></tr>
          <tr><td style="padding:3px 0;color:#64748b;">Issued On</td><td style="padding:3px 0;text-align:right;color:#1e293b;">${escapeHtml(params.receipt.issuedAtIst)} IST</td></tr>
          <tr><td style="padding:3px 0;color:#64748b;">Valid Until</td><td style="padding:3px 0;text-align:right;font-weight:700;color:#b45309;">${escapeHtml(params.receipt.validUntilIst)} IST</td></tr>
        </table>
        <p style="margin:8px 0 0;font-size:10px;color:#64748b;border-top:1px dashed #cbd5e1;padding-top:6px;">
          Ordinary commercial receipt · GST unregistered (Tax: ₹0). Always available inside App → Payments → Payment Receipts.
        </p>
      </div>`
      : '';

    const html = `
<div style="margin:0;padding:24px;background:#eef2f6;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;box-shadow:0 6px 20px rgba(15,23,42,0.07);">
    <div style="background:#09090b;padding:24px;border-bottom:3px solid #eab308;text-align:center;">
      <img src="https://tfci-gym-pwa.vercel.app/images/app-logo.png" alt="${escapeHtml(params.gymName)}" width="68" height="68" style="display:block;margin:0 auto 10px;border-radius:14px;border:1px solid #facc1560;" />
      <p style="margin:0;font-size:21px;font-weight:800;letter-spacing:0.6px;color:#ffffff;">${escapeHtml(params.gymName)}</p>
      <p style="margin:4px 0 0;font-size:11px;font-weight:600;color:#facc15;text-transform:uppercase;letter-spacing:1.4px;">Twenty First Century Indian Gym</p>
    </div>

    <div style="padding:26px 24px 22px;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-size:18px;font-weight:800;color:#0f172a;">Hello Hero,</p>
      <p style="margin:0 0 18px;color:#334155;">
        Welcome to <strong>${escapeHtml(params.gymName)}</strong>, ${escapeHtml(params.fullName)}!
        Your registration has been approved and your account is now
        <span style="display:inline-block;background:#dcfce7;color:#15803d;font-weight:700;font-size:11px;padding:3px 9px;border-radius:999px;letter-spacing:0.3px;">ACTIVE</span>
      </p>

      <p style="margin:0 0 10px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#64748b;">
        For Login, Use Any One Of These:
      </p>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #d97706;border-radius:10px;padding:12px 15px;margin:0 0 9px;">
        <p style="margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#64748b;">Email</p>
        <p style="margin:3px 0 0;font-size:15px;font-weight:700;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#1e293b;word-break:break-all;">${escapeHtml(params.email)}</p>
      </div>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #d97706;border-radius:10px;padding:12px 15px;margin:0 0 9px;">
        <p style="margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#64748b;">Mobile Number</p>
        <p style="margin:3px 0 0;font-size:15px;font-weight:700;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#1e293b;letter-spacing:0.3px;">${escapeHtml(params.phone)}</p>
      </div>

      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #d97706;border-radius:10px;padding:12px 15px;margin:0 0 16px;">
        <p style="margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#64748b;">Member ID</p>
        <p style="margin:3px 0 0;font-size:15px;font-weight:700;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#1e293b;letter-spacing:0.5px;">${escapeHtml(params.loginId)}</p>
      </div>

      <div style="background:#fffbeb;border:2px solid #d97706;border-radius:12px;padding:14px 16px;margin:0 0 20px;text-align:center;">
        <p style="margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#92400e;">Password</p>
        <p style="margin:4px 0 0;font-size:21px;font-weight:800;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;letter-spacing:1.2px;color:#0f172a;">${escapeHtml(params.initialPassword)}</p>
      </div>
      ${receiptHtml}

      <p style="margin:0 0 18px;text-align:center;">
        <a href="${escapeHtml(params.loginUrl)}" style="display:inline-block;background:#0f172a;color:#facc15;text-decoration:none;font-weight:700;font-size:14px;padding:13px 32px;border-radius:10px;letter-spacing:0.3px;">
          Login to ${escapeHtml(params.gymName)}
        </a>
      </p>

      <p style="margin:0;font-size:12px;color:#64748b;text-align:center;">
        For security, please change your password inside <strong>Profile</strong> after your first login.
      </p>
    </div>

    <div style="background:#0f172a;padding:16px 24px;text-align:center;font-size:12px;line-height:1.6;color:#cbd5e1;">
      Need help? Contact us at
      <a href="mailto:${escapeHtml(params.supportEmail)}" style="color:#facc15;font-weight:600;text-decoration:none;">${escapeHtml(params.supportEmail)}</a><br />
      <span style="color:#94a3b8;">Train strong,</span> <strong style="color:#ffffff;">${escapeHtml(params.gymName)} Team</strong>
    </div>
  </div>
</div>`.trim();

    return { subject, text, html };
  }

  private buildActivationEmail(params: {
    gymName: string;
    fullName: string;
    loginId: string;
    activationUrl: string;
    expiresAt: Date;
    supportEmail: string;
  }): { subject: string; text: string; html: string } {
    const expiryIst = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(params.expiresAt);
    const subject = `Hello Hero! Welcome to ${params.gymName} — Activate Your Account`;
    const text = [
      'Hello Hero,',
      '',
      `Welcome to ${params.gymName}, ${params.fullName}! Your registration has been approved.`,
      '',
      `Assigned Login ID: ${params.loginId}`,
      `Set your password & activate your account (single-use secure link):`,
      params.activationUrl,
      '',
      `This link expires on: ${expiryIst} IST`,
      '',
      `Need help? Reply or contact us at ${params.supportEmail}`,
      'Train strong,',
      `${params.gymName} Team`,
    ].join('\n');

    const html = `
<div style="margin:0;padding:24px;background:#eef2f6;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;box-shadow:0 6px 20px rgba(15,23,42,0.07);">
    <div style="background:#09090b;padding:24px;border-bottom:3px solid #eab308;text-align:center;">
      <img src="https://tfci-gym-pwa.vercel.app/images/app-logo.png" alt="${escapeHtml(params.gymName)}" width="68" height="68" style="display:block;margin:0 auto 10px;border-radius:14px;border:1px solid #facc1560;" />
      <p style="margin:0;font-size:21px;font-weight:800;letter-spacing:0.6px;color:#ffffff;">${escapeHtml(params.gymName)}</p>
      <p style="margin:4px 0 0;font-size:11px;font-weight:600;color:#facc15;text-transform:uppercase;letter-spacing:1.4px;">Twenty First Century Indian Gym</p>
    </div>
    <div style="padding:26px 24px 22px;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-size:18px;font-weight:800;color:#0f172a;">Hello Hero,</p>
      <p style="margin:0 0 18px;color:#334155;">
        Welcome to <strong>${escapeHtml(params.gymName)}</strong>, ${escapeHtml(params.fullName)}!
        Your registration has been approved and your account is ready to activate.
      </p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #d97706;border-radius:10px;padding:12px 15px;margin:0 0 20px;">
        <p style="margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#64748b;">Assigned Login ID</p>
        <p style="margin:3px 0 0;font-size:17px;font-weight:800;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#1e293b;letter-spacing:0.5px;">${escapeHtml(params.loginId)}</p>
      </div>
      <p style="margin:0 0 18px;text-align:center;">
        <a href="${escapeHtml(params.activationUrl)}" style="display:inline-block;background:#0f172a;color:#facc15;text-decoration:none;font-weight:700;font-size:14px;padding:13px 28px;border-radius:10px;">
          Activate My Account &amp; Set Password
        </a>
      </p>
      <p style="margin:0;font-size:12px;color:#64748b;text-align:center;">
        This secure single-use link expires on <strong style="color:#0f172a;">${escapeHtml(expiryIst)} IST</strong>.
      </p>
    </div>
    <div style="background:#0f172a;padding:16px 24px;text-align:center;font-size:12px;line-height:1.6;color:#cbd5e1;">
      Need help? Contact us at
      <a href="mailto:${escapeHtml(params.supportEmail)}" style="color:#facc15;font-weight:600;text-decoration:none;">${escapeHtml(params.supportEmail)}</a><br />
      <span style="color:#94a3b8;">Train strong,</span> <strong style="color:#ffffff;">${escapeHtml(params.gymName)} Team</strong>
    </div>
  </div>
</div>`.trim();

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

        // Fire-and-forget registration-received confirmation email (never blocks or leaks duplicates)
        const supportEmail =
          this.configService.get<string>('SUPPORT_EMAIL') ?? 'twentyfirstcenturyindiangym@gmail.com';
        void this.emailProvider
          .send({
            to: normalizedEmail,
            subject: `Hello Hero! Registration Received — ${gym.name}`,
            text: [
              'Hello Hero,',
              '',
              `Thank you for registering at ${gym.name}, ${input.fullName}!`,
              'Your registration request has been received successfully and is pending admin approval.',
              'Once your payment is approved, you will receive your Login ID and a secure link to set your password.',
              '',
              `Questions? Contact us at ${supportEmail}`,
              'Train strong,',
              `${gym.name} Team`,
            ].join('\n'),
            html: `<div style="margin:0;padding:24px;background:#eef2f6;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#0f172a;"><div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;box-shadow:0 6px 20px rgba(15,23,42,0.07);"><div style="background:#09090b;padding:24px;border-bottom:3px solid #eab308;text-align:center;"><img src="https://tfci-gym-pwa.vercel.app/images/app-logo.png" alt="${escapeHtml(gym.name)}" width="68" height="68" style="display:block;margin:0 auto 10px;border-radius:14px;border:1px solid #facc1560;" /><p style="margin:0;font-size:21px;font-weight:800;letter-spacing:0.6px;color:#ffffff;">${escapeHtml(gym.name)}</p><p style="margin:4px 0 0;font-size:11px;font-weight:600;color:#facc15;text-transform:uppercase;letter-spacing:1.4px;">Twenty First Century Indian Gym</p></div><div style="padding:26px 24px 22px;font-size:14px;line-height:1.6;"><p style="margin:0 0 10px;font-size:18px;font-weight:800;color:#0f172a;">Hello Hero,</p><p style="margin:0 0 16px;color:#334155;">Thank you for registering at <strong>${escapeHtml(gym.name)}</strong>, ${escapeHtml(input.fullName)}! Your registration request has been received and is <span style="display:inline-block;background:#fef3c7;color:#92400e;font-weight:700;font-size:11px;padding:3px 9px;border-radius:999px;letter-spacing:0.3px;">PENDING APPROVAL</span></p><div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #d97706;border-radius:10px;padding:12px 15px;color:#334155;font-size:13px;">Our coach/admin will verify your details &amp; payment shortly. Once approved, you will receive your <strong>Login ID &amp; Password</strong> by email immediately.</div></div><div style="background:#0f172a;padding:16px 24px;text-align:center;font-size:12px;line-height:1.6;color:#cbd5e1;">Questions? Contact <a href="mailto:${escapeHtml(supportEmail)}" style="color:#facc15;font-weight:600;text-decoration:none;">${escapeHtml(supportEmail)}</a><br/><span style="color:#94a3b8;">Train strong,</span> <strong style="color:#ffffff;">${escapeHtml(gym.name)} Team</strong></div></div></div>`,
            idempotencyKey: `registration-received:${requestId}`,
          })
          .catch(() => {});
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
    const isDirectMemberActivation = targetRole === 'MEMBER';
    const initialMemberPassword =
      this.configService.get<string>('INITIAL_MEMBER_PASSWORD') ?? '123456789@';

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

      const initialPasswordHash = isDirectMemberActivation
        ? await this.passwordHash.hashSecret(initialMemberPassword)
        : null;

      const userId = generateUuidV7();
      await tx.user.create({
        data: {
          id: userId,
          gymId,
          loginId,
          phone: reqRow.phone,
          email: reqRow.email,
          ...(isDirectMemberActivation && initialPasswordHash
            ? {
                passwordHash: initialPasswordHash,
                isActive: true,
                emailVerifiedAt: new Date(),
                mfaRequired: false,
              }
            : {
                isActive: false,
                mfaRequired: STAFF_ROLES_REQUIRING_MFA.has(targetRole),
              }),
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

      let issuedReceipt: OrdinaryReceiptDto | null = null;
      let receiptEmailMeta: {
        receiptNumber: string;
        planName: string;
        amountRupees: string;
        paymentMethodLabel: string;
        paymentReference: string;
        issuedAtIst: string;
        validUntilIst: string;
      } | null = null;

      if (isDirectMemberActivation && tx.memberProfile) {
        const memberId = generateUuidV7();
        await tx.memberProfile.create({
          data: {
            id: memberId,
            gymId,
            userId,
            memberCode: loginId,
            fullName: reqRow.fullName,
            status: 'ACTIVE',
          },
        });

        const selectedPlan = tx.membershipPlan
          ? await tx.membershipPlan.findFirst({
              where: {
                gymId,
                isActive: true,
                deletedAt: null,
                ...(input.planId ? { id: input.planId } : {}),
              },
              orderBy: { pricePaise: 'asc' },
            })
          : null;

        if (selectedPlan && tx.membershipSubscription && tx.paymentOrder && tx.receipt) {
          const amountPaiseBigInt =
            input.amountRupees !== undefined
              ? BigInt(Math.round(input.amountRupees * 100))
              : (selectedPlan.promoPricePaise ?? selectedPlan.pricePaise);
          const paymentMethod: PaymentMethodType = input.paymentMethod ?? 'MANUAL_UPI';
          const paymentReference =
            input.paymentReference?.trim() || `REG-${loginId}`;
          const startsAt = new Date();
          const endsAtExclusive = new Date(startsAt.getTime());
          if (selectedPlan.durationType === 'CALENDAR_MONTHS') {
            endsAtExclusive.setUTCMonth(endsAtExclusive.getUTCMonth() + selectedPlan.durationValue);
          } else {
            endsAtExclusive.setUTCDate(endsAtExclusive.getUTCDate() + selectedPlan.durationValue);
          }

          const subscriptionId = generateUuidV7();
          await tx.membershipSubscription.create({
            data: {
              id: subscriptionId,
              gymId,
              memberId,
              planId: selectedPlan.id,
              status: 'ACTIVE',
              startsAt,
              endsAtExclusive,
              netPaidPaise: amountPaiseBigInt,
            },
          });

          const orderId = generateUuidV7();
          await tx.paymentOrder.create({
            data: {
              id: orderId,
              gymId,
              memberId,
              planId: selectedPlan.id,
              subscriptionId,
              orderType: 'NEW_PURCHASE',
              status: 'PAID',
              payableAmountPaise: amountPaiseBigInt,
              verifiedAmountPaise: amountPaiseBigInt,
              remainingDuePaise: 0n,
              idempotencyKey: `reg-approve:${requestId}`,
            },
          });

          await tx.paymentTransaction.create({
            data: {
              id: generateUuidV7(),
              gymId,
              orderId,
              provider: paymentMethod,
              externalReference: paymentReference,
              amountPaise: amountPaiseBigInt,
              status: 'CAPTURED',
              verifiedByUserId: actorUserId,
              verifiedAt: startsAt,
            },
          });

          const seqRows = await tx.$queryRaw<Array<{ prefix: string; last_sequence: number }>>`
            INSERT INTO "gym_receipt_sequences" ("gym_id", "prefix", "last_sequence", "updated_at")
            VALUES (${gymId}::uuid, 'RCPT', 1, NOW())
            ON CONFLICT ("gym_id") DO UPDATE
            SET "last_sequence" = "gym_receipt_sequences"."last_sequence" + 1,
                "updated_at" = NOW()
            RETURNING "prefix", "last_sequence"
          `;
          const seq = seqRows[0];
          const receiptNumber = seq
            ? `${seq.prefix}-${startsAt.getUTCFullYear()}-${String(seq.last_sequence).padStart(5, '0')}`
            : `RCPT-${startsAt.getUTCFullYear()}-${loginId}`;

          const receiptRow = await tx.receipt.create({
            data: {
              id: generateUuidV7(),
              gymId,
              memberId,
              orderId,
              receiptNumber,
              amountReceivedPaise: amountPaiseBigInt,
              paymentMethod,
              paymentReference,
              gstRegistrationStatus: 'UNREGISTERED',
              taxPaise: 0n,
              issuedAt: startsAt,
            },
          });

          issuedReceipt = {
            id: receiptRow.id,
            receiptNumber: receiptRow.receiptNumber,
            orderId: receiptRow.orderId,
            memberId: receiptRow.memberId,
            memberCode: loginId,
            memberName: reqRow.fullName,
            amountReceivedPaise: Number(receiptRow.amountReceivedPaise),
            paymentMethod: receiptRow.paymentMethod as PaymentMethodType,
            paymentReference: receiptRow.paymentReference,
            gstRegistrationStatus: receiptRow.gstRegistrationStatus as 'UNREGISTERED' | 'REGISTERED',
            taxPaise: Number(receiptRow.taxPaise),
            receiptType: 'ORDINARY_RECEIPT',
            issuedAt: receiptRow.issuedAt.toISOString(),
          };

          const istFmt = new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            dateStyle: 'medium',
          });
          const methodLabel =
            paymentMethod === 'MANUAL_UPI'
              ? 'UPI Payment'
              : paymentMethod === 'CASH'
                ? 'Cash'
                : 'Offline Payment';
          receiptEmailMeta = {
            receiptNumber,
            planName: selectedPlan.nameEn,
            amountRupees: (Number(amountPaiseBigInt) / 100).toLocaleString('en-IN', {
              minimumFractionDigits: 0,
              maximumFractionDigits: 2,
            }),
            paymentMethodLabel: methodLabel,
            paymentReference,
            issuedAtIst: istFmt.format(startsAt),
            validUntilIst: istFmt.format(endsAtExclusive),
          };
        }
      }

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
          status: isDirectMemberActivation ? 'ACTIVE' : 'ACTIVATION_PENDING',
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

      return {
        updatedReq,
        invitation,
        gymName: gym.name,
        gymSlug: gym.slug,
        issuedReceipt,
        receiptEmailMeta,
      };
    });

    const delivery = isDirectMemberActivation
      ? await this.deliverCredentialsEmail({
          gymId,
          invitationId: result.invitation.id,
          gymName: result.gymName,
          fullName: result.updatedReq.fullName,
          phone: result.updatedReq.phone,
          email: result.invitation.email,
          loginId,
          initialPassword: initialMemberPassword,
          attemptNumber: 1,
          receipt: result.receiptEmailMeta,
        })
      : await this.deliverInvitationEmail({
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
      receipt: result.issuedReceipt,
    };
  }

  private async deliverCredentialsEmail(params: {
    gymId: string;
    invitationId: string;
    gymName: string;
    fullName: string;
    phone: string;
    email: string;
    loginId: string;
    initialPassword: string;
    attemptNumber: number;
    receipt?: {
      receiptNumber: string;
      planName: string;
      amountRupees: string;
      paymentMethodLabel: string;
      paymentReference: string;
      issuedAtIst: string;
      validUntilIst: string;
    } | null;
  }) {
    const supportEmail =
      this.configService.get<string>('SUPPORT_EMAIL') ??
      this.configService.get<string>('SUPPORT_CONTACT_EMAIL') ??
      'twentyfirstcenturyindiangym@gmail.com';
    const configuredBase = this.configService.get<string>('PUBLIC_APP_BASE_URL');
    const loginUrl =
      configuredBase && configuredBase.startsWith('https://')
        ? `${configuredBase.replace(/\/+$/, '')}/login`
        : 'https://tfci-gym-pwa.vercel.app/login';
    const message = this.buildCredentialsEmail({
      gymName: params.gymName,
      fullName: params.fullName,
      phone: params.phone,
      email: params.email,
      loginId: params.loginId,
      initialPassword: params.initialPassword,
      loginUrl,
      supportEmail,
      receipt: params.receipt ?? null,
    });

    const sendResult = await this.emailProvider.send({
      to: params.email,
      ...message,
      idempotencyKey: `credentials:${params.invitationId}:attempt:${params.attemptNumber}`,
    });

    return runWithTenantContext(this.prisma, params.gymId, async (tx) =>
      tx.accountActivationInvitation.update({
        where: { gymId_id: { gymId: params.gymId, id: params.invitationId } },
        data: {
          deliveryStatus: sendResult.status,
          deliveryAttempts: { increment: 1 },
          lastAttemptAt: new Date(),
          lastDeliveryError: sendResult.error ?? null,
          ...(sendResult.status === 'SENT' ? { sentAt: new Date(), usedAt: new Date() } : {}),
        },
      }),
    );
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
      this.configService.get<string>('SUPPORT_EMAIL') ??
      this.configService.get<string>('SUPPORT_CONTACT_EMAIL') ??
      'twentyfirstcenturyindiangym@gmail.com';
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

      const sentCount = await tx.accountActivationInvitation.count({
        where: { gymId, registrationRequestId: requestId, deliveryStatus: 'SENT' },
      });
      if (sentCount >= MAX_DELIVERY_ATTEMPTS) {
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
