import 'reflect-metadata';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { EmailProvider } from '../../../infra/email.provider';
import type { PrismaService } from '../../../infra/prisma.service';
import type { PasswordHashService } from '../crypto/password-hash.service';
import { PERMISSIONS_KEY } from '../rbac/rbac.decorators';
import { RegistrationAdminController } from './registration-approval.controller';
import { RegistrationApprovalService } from './registration-approval.service';

const GYM_A = '01950000-0000-7000-8000-000000000010';
const REQ_A = '01950000-0000-7000-8000-000000000020';
const ADMIN_A = '01950000-0000-7000-8000-000000000030';

describe('RegistrationApprovalService & Controller Security', () => {
  it('enforces @RequirePermissions metadata on RegistrationAdminController', () => {
    const getPerms = (method: keyof RegistrationAdminController) =>
      Reflect.getMetadata(PERMISSIONS_KEY, RegistrationAdminController.prototype[method]);

    expect(getPerms('listRegistrations')).toEqual(['member:read']);
    expect(getPerms('getRegistration')).toEqual(['member:read']);
    expect(getPerms('approveRegistration')).toEqual(['member:write']);
    expect(getPerms('rejectRegistration')).toEqual(['member:write']);
    expect(getPerms('suspendRegistration')).toEqual(['member:suspend']);
    expect(getPerms('resendActivation')).toEqual(['member:write']);
  });

  it('blocks approving privileged SUPER_ADMIN or GYM_OWNER roles', async () => {
    const service = new RegistrationApprovalService(
      {} as PrismaService,
      {} as PasswordHashService,
      { send: vi.fn() } as EmailProvider,
      { get: vi.fn() } as unknown as ConfigService,
    );

    await expect(
      service.approveRegistration(GYM_A, REQ_A, ADMIN_A, { assignRole: 'SUPER_ADMIN' as never }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.approveRegistration(GYM_A, REQ_A, ADMIN_A, { assignRole: 'GYM_OWNER' as never }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('returns generic RECEIVED response on duplicate public registration (anti-enumeration)', async () => {
    const mockPrisma = {
      gym: { findUnique: vi.fn(async () => ({ id: GYM_A, name: 'TFC I' })) },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn(async () => 1),
          user: { findFirst: vi.fn(async () => ({ id: 'existing-user' })) },
          registrationRequest: { create: vi.fn() },
        }),
      ),
    } as unknown as PrismaService;

    const service = new RegistrationApprovalService(
      mockPrisma,
      {} as PasswordHashService,
      { send: vi.fn() } as EmailProvider,
      { get: vi.fn() } as unknown as ConfigService,
    );

    const res = await service.submitPublicRegistration({
      gymSlug: 'tfc-i',
      fullName: 'Existing User',
      email: 'existing@example.com',
      phone: '+919999999999',
    });
    expect(res.status).toBe('RECEIVED');
  });

  it('prevents duplicate approval when request is not PENDING_APPROVAL', async () => {
    const mockPrisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn(async () => 1),
          $queryRaw: vi.fn(async () => [{ id: REQ_A, status: 'ACTIVATION_PENDING' }]),
        }),
      ),
    } as unknown as PrismaService;

    const service = new RegistrationApprovalService(
      mockPrisma,
      {} as PasswordHashService,
      { send: vi.fn() } as EmailProvider,
      { get: vi.fn() } as unknown as ConfigService,
    );

    await expect(
      service.approveRegistration(GYM_A, REQ_A, ADMIN_A, { assignRole: 'MEMBER' }),
    ).rejects.toThrow(ConflictException);
  });

  it('activates MEMBER immediately with hashed initial password and stores hashed token only', async () => {
    const createInvitation = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      ...data,
      usedAt: null,
      revokedAt: null,
      lastDeliveryError: null,
      sentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    const updateInvitation = vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'inv-1',
      loginId: 'GYM-TEST1234',
      email: 'new@example.com',
      expiresAt: new Date(Date.now() + 86400_000),
      usedAt: null,
      revokedAt: null,
      deliveryStatus: data.deliveryStatus,
      deliveryAttempts: 1,
      lastDeliveryError: data.lastDeliveryError ?? null,
      sentAt: null,
      createdAt: new Date(),
    }));
    const createUser = vi.fn(async () => ({}));

    const mockPrisma = {
      $transaction: vi
        .fn()
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            $queryRaw: vi.fn(async () => [{ id: REQ_A, status: 'PENDING_APPROVAL' }]),
            registrationRequest: {
              findUniqueOrThrow: vi.fn(async () => ({
                id: REQ_A,
                gymId: GYM_A,
                fullName: 'Applicant',
                email: 'new@example.com',
                phone: '+919888888888',
              })),
              update: vi.fn(async () => ({
                id: REQ_A,
                gymId: GYM_A,
                fullName: 'Applicant',
                email: 'new@example.com',
                phone: '+919888888888',
                requestedRole: 'MEMBER',
                status: 'ACTIVE',
                assignedLoginId: 'GYM-TEST1234',
                userId: 'u-1',
                reviewedByUserId: ADMIN_A,
                reviewedAt: new Date(),
                rejectionReason: null,
                suspensionReason: null,
                notes: null,
                createdAt: new Date(),
                updatedAt: new Date(),
                invitations: [],
              })),
            },
            gym: { findUniqueOrThrow: vi.fn(async () => ({ name: 'TFC I', slug: 'tfc-i' })) },
            role: { findUnique: vi.fn(async () => ({ id: 'role-member' })) },
            user: { create: createUser },
            userRole: { create: vi.fn(async () => ({})) },
            accountActivationInvitation: { create: createInvitation },
            auditLog: { createMany: vi.fn(async () => ({})) },
          }),
        )
        .mockImplementationOnce(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            $executeRaw: vi.fn(async () => 1),
            accountActivationInvitation: { update: updateInvitation },
          }),
        ),
    } as unknown as PrismaService;

    const emailProvider: EmailProvider = {
      send: vi.fn(async () => ({ status: 'FAILED' as const, error: 'EMAIL_HTTP_503' })),
    };

    const service = new RegistrationApprovalService(
      mockPrisma,
      { hashSecret: vi.fn(async () => 'argon2-initial-hash') } as unknown as PasswordHashService,
      emailProvider,
      { get: vi.fn(() => 'https://app.example.com') } as unknown as ConfigService,
    );

    const res = await service.approveRegistration(GYM_A, REQ_A, ADMIN_A, { assignRole: 'MEMBER' });

    expect(res.registration.status).toBe('ACTIVE');
    expect(res.invitation.deliveryStatus).toBe('FAILED');
    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          isActive: true,
          passwordHash: 'argon2-initial-hash',
          mfaRequired: false,
        }),
      }),
    );
    const savedHash = String(createInvitation.mock.calls[0]?.[0].data.tokenHash);
    expect(savedHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects expired activation token and marks request EXPIRED_INVITATION', async () => {
    const updateReq = vi.fn(async () => ({}));
    const mockPrisma = {
      gym: { findUnique: vi.fn(async () => ({ id: GYM_A })) },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn(async () => 1),
          $queryRaw: vi.fn(async () => [
            {
              id: 'inv-exp',
              registration_request_id: REQ_A,
              user_id: 'u-1',
              login_id: 'GYM-EXP1',
              expires_at: new Date(Date.now() - 60_000),
              used_at: null,
              revoked_at: null,
            },
          ]),
          accountActivationInvitation: { update: vi.fn(async () => ({})) },
          registrationRequest: { update: updateReq },
        }),
      ),
    } as unknown as PrismaService;

    const service = new RegistrationApprovalService(
      mockPrisma,
      { hashSecret: vi.fn(async () => 'argon2-hash') } as unknown as PasswordHashService,
      { send: vi.fn() } as EmailProvider,
      { get: vi.fn() } as unknown as ConfigService,
    );

    await expect(
      service.activateAccount('tfc-i', {
        token: 'a'.repeat(40),
        password: 'StrongPassword123!',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(updateReq).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'EXPIRED_INVITATION' } }),
    );
  });
});
