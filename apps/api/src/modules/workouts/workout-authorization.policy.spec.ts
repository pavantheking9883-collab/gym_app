import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  type WorkoutTenantTx,
  WorkoutAuthorizationPolicy,
} from './workout-authorization.policy';

const GYM_A = '01900000-0000-7000-8000-000000000001';
const USER_ID = '01900000-0000-7000-8000-000000000101';
const TRAINER_A = '01900000-0000-7000-8000-000000000201';
const TRAINER_B = '01900000-0000-7000-8000-000000000202';
const MEMBER_A = '01900000-0000-7000-8000-000000000301';
const MEMBER_B = '01900000-0000-7000-8000-000000000302';
const SCHED_1 = '01900000-0000-7000-8000-000000000401';

function makeMockTx(overrides: {
  trainerProfile?: { id: string } | null;
  memberProfile?: { id: string } | null;
  validMembers?: Array<{ id: string }>;
  assignedMembers?: Array<{ memberId: string }>;
} = {}): WorkoutTenantTx {
  return {
    trainerProfile: {
      findFirst: vi.fn().mockResolvedValue(
        overrides.trainerProfile === undefined ? { id: TRAINER_A } : overrides.trainerProfile,
      ),
    },
    memberProfile: {
      findFirst: vi.fn().mockResolvedValue(
        overrides.memberProfile === undefined ? { id: MEMBER_A } : overrides.memberProfile,
      ),
      findMany: vi.fn().mockResolvedValue(overrides.validMembers ?? [{ id: MEMBER_A }]),
    },
    trainerAssignment: {
      findMany: vi.fn().mockResolvedValue(overrides.assignedMembers ?? [{ memberId: MEMBER_A }]),
    },
  } as unknown as WorkoutTenantTx;
}

describe('WorkoutAuthorizationPolicy — WE-2 Root-Cause Security Regression Suite', () => {
  const policy = new WorkoutAuthorizationPolicy();

  // ---- WE2-HIGH-03: Plan Visibility ----
  it('forces PUBLISHED-only plan visibility for MEMBER and blocks DRAFT/ARCHIVED queries', async () => {
    const scope = await policy.resolveActorScope(makeMockTx(), {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['MEMBER'],
    });
    expect(policy.planVisibilityWhere(scope)).toEqual({ gymId: GYM_A, status: 'PUBLISHED' });
    expect(policy.planVisibilityWhere(scope, 'PUBLISHED')).toEqual({
      gymId: GYM_A,
      status: 'PUBLISHED',
    });
    expect(policy.planVisibilityWhere(scope, 'DRAFT')).toBeNull();
    expect(policy.planVisibilityWhere(scope, 'ARCHIVED')).toBeNull();
  });

  it('allows GYM_OWNER, GYM_ADMIN, and active TRAINER full plan visibility within their gym', async () => {
    for (const role of ['GYM_OWNER', 'GYM_ADMIN', 'TRAINER'] as const) {
      const scope = await policy.resolveActorScope(makeMockTx(), {
        gymId: GYM_A,
        userId: USER_ID,
        roles: [role],
      });
      expect(policy.planVisibilityWhere(scope, 'DRAFT')).toEqual({
        gymId: GYM_A,
        status: 'DRAFT',
      });
    }
  });

  it('fails closed on plan and schedule reads for SUPER_ADMIN, STAFF, and deactivated profiles', async () => {
    for (const role of ['SUPER_ADMIN', 'STAFF'] as const) {
      const scope = await policy.resolveActorScope(makeMockTx(), {
        gymId: GYM_A,
        userId: USER_ID,
        roles: [role],
      });
      expect(policy.planVisibilityWhere(scope)).toBeNull();
      expect(policy.scheduleReadWhere(scope, { scheduleId: SCHED_1 })).toBeNull();
    }

    const deactivatedTrainer = await policy.resolveActorScope(
      makeMockTx({ trainerProfile: null }),
      { gymId: GYM_A, userId: USER_ID, roles: ['TRAINER'] },
    );
    expect(policy.planVisibilityWhere(deactivatedTrainer)).toBeNull();
    expect(policy.scheduleReadWhere(deactivatedTrainer, { scheduleId: SCHED_1 })).toBeNull();
  });

  // ---- WE2-HIGH-02: Schedule Read / IDOR Protection ----
  it('scopes schedule reads strictly by actor ownership', async () => {
    const memberScope = await policy.resolveActorScope(makeMockTx(), {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['MEMBER'],
    });
    expect(policy.scheduleReadWhere(memberScope, { scheduleId: SCHED_1 })).toEqual({
      gymId: GYM_A,
      id: SCHED_1,
      members: { some: { memberId: MEMBER_A } },
    });
    expect(policy.scheduleReadWhere(memberScope, { requestedMemberId: MEMBER_B })).toBeNull();

    const trainerScope = await policy.resolveActorScope(makeMockTx(), {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['TRAINER'],
    });
    expect(policy.scheduleReadWhere(trainerScope, { scheduleId: SCHED_1 })).toEqual({
      gymId: GYM_A,
      id: SCHED_1,
      trainerId: TRAINER_A,
    });
    expect(policy.scheduleReadWhere(trainerScope, { requestedTrainerId: TRAINER_B })).toBeNull();
  });

  // ---- WE2-HIGH-01: Member Assignment & Trainer Reassignment Authorization ----
  it('rejects unassigned, revoked, or mixed-validity memberIds for TRAINER', async () => {
    const tx = makeMockTx({
      validMembers: [{ id: MEMBER_A }, { id: MEMBER_B }],
      assignedMembers: [{ memberId: MEMBER_A }], // MEMBER_B is NOT assigned!
    });
    const scope = await policy.resolveActorScope(tx, {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['TRAINER'],
    });

    await expect(
      policy.assertMembersAuthorized(tx, scope, TRAINER_A, [MEMBER_A, MEMBER_B]),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects soft-deleted, suspended, or cross-gym memberIds even for GYM_ADMIN/GYM_OWNER', async () => {
    const tx = makeMockTx({
      validMembers: [{ id: MEMBER_A }], // MEMBER_B missing/deleted/cross-gym
    });
    const scope = await policy.resolveActorScope(tx, {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['GYM_OWNER'],
    });

    await expect(
      policy.assertMembersAuthorized(tx, scope, TRAINER_A, [MEMBER_A, MEMBER_B]),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks trainer reassignment to another trainer and rejects inactive admin trainerId', async () => {
    const trainerScope = await policy.resolveActorScope(makeMockTx(), {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['TRAINER'],
    });
    await expect(
      policy.assertTrainerAuthorized(makeMockTx(), trainerScope, TRAINER_B),
    ).rejects.toThrow(ForbiddenException);

    const adminScope = await policy.resolveActorScope(
      makeMockTx({ trainerProfile: null }),
      { gymId: GYM_A, userId: USER_ID, roles: ['GYM_ADMIN'] },
    );
    await expect(
      policy.assertTrainerAuthorized(makeMockTx({ trainerProfile: null }), adminScope, TRAINER_B),
    ).rejects.toThrow(NotFoundException);
  });

  it('restricts schedule mutation to owning trainer or gym admin/owner', async () => {
    const trainerScope = await policy.resolveActorScope(makeMockTx(), {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['TRAINER'],
    });
    expect(() => policy.assertCanMutateSchedule(trainerScope, TRAINER_A)).not.toThrow();
    expect(() => policy.assertCanMutateSchedule(trainerScope, TRAINER_B)).toThrow(
      ForbiddenException,
    );

    const memberScope = await policy.resolveActorScope(makeMockTx(), {
      gymId: GYM_A,
      userId: USER_ID,
      roles: ['MEMBER'],
    });
    expect(() => policy.assertCanMutateSchedule(memberScope, TRAINER_A)).toThrow(
      ForbiddenException,
    );
  });
});
