import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  calculateAgeYearsInKolkata,
  memberOnboardingSchema,
  memberSelfProfileUpdateSchema,
} from '@gym/validation';
import { MemberCodeAllocationService, formatMemberCode } from './member-code-allocation.service';
import { MembersService } from './members.service';

describe('M2-C1 MembersService, MemberCodeAllocationService & Validation', () => {
  it('validates adult DOB and exact 18th birthday in Asia/Kolkata', () => {
    const alloc = new MemberCodeAllocationService({} as never);
    const svc = new MembersService({} as never, alloc);
    const refNow = new Date('2026-12-18T04:30:00.000Z');
    expect(calculateAgeYearsInKolkata('2008-12-18', refNow)).toBe(18);
    expect(calculateAgeYearsInKolkata('2008-12-19', refNow)).toBe(17);

    const exactDob = svc.assertAdultDobKolkata('2008-12-18', refNow);
    expect(exactDob.toISOString().slice(0, 10)).toBe('2008-12-18');

    expect(() => svc.assertAdultDobKolkata('2008-12-19', refNow)).toThrow(BadRequestException);
    expect(() => svc.assertAdultDobKolkata('2015-05-01', refNow)).toThrow(BadRequestException);
    expect(() => svc.assertAdultDobKolkata('2000-02-30', refNow)).toThrow(BadRequestException);
  });

  it('rejects missing DOB, invalid DOB, and protected fields in strict schemas', () => {
    expect(memberOnboardingSchema.safeParse({ fullName: 'Arjun Reddy' }).success).toBe(false);
    expect(
      memberOnboardingSchema.safeParse({ fullName: 'Arjun Reddy', dob: 'not-a-date' }).success,
    ).toBe(false);
    expect(
      memberOnboardingSchema.safeParse({
        fullName: 'Arjun Reddy',
        dob: '1998-06-15',
        status: 'ACTIVE',
      }).success,
    ).toBe(false);
    expect(
      memberOnboardingSchema.safeParse({
        fullName: 'Arjun Reddy',
        dob: '1998-06-15',
        memberCode: 'ABC-000001',
      }).success,
    ).toBe(false);
    expect(
      memberSelfProfileUpdateSchema.safeParse({
        userId: '01900000-0000-7000-8000-000000000099',
      }).success,
    ).toBe(false);
    expect(memberSelfProfileUpdateSchema.safeParse({}).success).toBe(false);
    expect(
      memberSelfProfileUpdateSchema.safeParse({ fullName: 'Arjun Kumar', heightCm: 176.5 }).success,
    ).toBe(true);
  });

  it('formats member codes, fails closed when sequence is unconfigured, and prevents duplicate onboarding from allocating a code', async () => {
    expect(formatMemberCode('ABC', 1)).toBe('ABC-000001');
    expect(formatMemberCode('XYZ', 42)).toBe('XYZ-000042');

    const alloc = new MemberCodeAllocationService({} as never);
    await expect(
      alloc.allocateNextMemberCode(
        { $queryRaw: vi.fn().mockResolvedValue([]) } as never,
        '01900000-0000-7000-8000-000000000001',
      ),
    ).rejects.toThrow(ServiceUnavailableException);

    const allocateSpy = vi.spyOn(alloc, 'allocateNextMemberCode');
    const fakePrismaDuplicate = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: vi.fn(),
          memberProfile: {
            findUnique: vi.fn().mockResolvedValue({ id: 'prof-1', deletedAt: null }),
          },
        }),
      ),
    };
    const svcDup = new MembersService(fakePrismaDuplicate as never, alloc);
    await expect(
      svcDup.onboardMember(
        '01900000-0000-7000-8000-000000000001',
        '01900000-0000-7000-8000-000000000002',
        { fullName: 'Arjun Reddy', dob: '1998-06-15' },
      ),
    ).rejects.toThrow(ConflictException);
    expect(allocateSpy).not.toHaveBeenCalled();
  });
});
