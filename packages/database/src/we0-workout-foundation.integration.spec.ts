import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { generateUuidV7, runWithTenantContext } from './tenant-context.js';

const WORKOUT_TABLES = [
  'exercises',
  'exercise_media',
  'workout_plans',
  'workout_plan_days',
  'workout_plan_exercises',
  'member_workout_assignments',
  'workout_sessions',
  'workout_set_logs',
  'member_personal_records',
] as const;

describe('WE-0 Workout Foundation, RLS, Constraints & RBAC Seed (Live PostgreSQL)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const userA = generateUuidV7();
  const userB = generateUuidV7();
  const trainerUserA = generateUuidV7();
  const memberA = generateUuidV7();
  const memberB = generateUuidV7();
  const trainerA = generateUuidV7();
  const exerciseA = generateUuidV7();
  const exerciseB = generateUuidV7();
  const planA = generateUuidV7();
  const dayA = generateUuidV7();
  const assignmentA = generateUuidV7();
  const sessionA = generateUuidV7();

  beforeAll(async () => {
    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'WE0 Gym Alpha', slug: `we0-alpha-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'WE0 Gym Beta', slug: `we0-beta-${gymB.slice(0, 8)}` },
      ],
    });

    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.user.createMany({
        data: [
          { id: userA, gymId: gymA, phone: '+919100000001' },
          { id: trainerUserA, gymId: gymA, phone: '+919100000002' },
        ],
      });
      await tx.memberProfile.create({
        data: {
          id: memberA,
          gymId: gymA,
          userId: userA,
          memberCode: 'WE0-A-001',
          fullName: 'WE0 Member Alpha',
          status: 'ACTIVE',
        },
      });
      await tx.trainerProfile.create({
        data: {
          id: trainerA,
          gymId: gymA,
          userId: trainerUserA,
          fullName: 'WE0 Trainer Alpha',
          specializations: ['Strength'],
        },
      });
      await tx.exercise.create({
        data: {
          id: exerciseA,
          gymId: gymA,
          name: 'Barbell Squat',
          mode: 'STRENGTH',
          primaryMuscleGroup: 'Quads',
          difficulty: 'INTERMEDIATE',
          createdBy: trainerUserA,
        },
      });
      await tx.workoutPlan.create({
        data: {
          id: planA,
          gymId: gymA,
          name: 'Strength Foundation',
          mode: 'STRENGTH',
          difficulty: 'INTERMEDIATE',
          duration: 4,
          status: 'DRAFT',
          version: 1,
          createdBy: trainerUserA,
        },
      });
      await tx.workoutPlanDay.create({
        data: {
          id: dayA,
          gymId: gymA,
          workoutPlanId: planA,
          dayNumber: 1,
          title: 'Lower Body',
          ordering: 0,
        },
      });
      await tx.workoutPlanExercise.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          workoutPlanDayId: dayA,
          exerciseId: exerciseA,
          ordering: 0,
          sets: 4,
          targetReps: '8',
          restSeconds: 90,
        },
      });
      await tx.workoutPlan.update({
        where: { id: planA },
        data: { status: 'PUBLISHED' },
      });
      await tx.memberWorkoutAssignment.create({
        data: {
          id: assignmentA,
          gymId: gymA,
          memberId: memberA,
          trainerId: trainerA,
          workoutPlanId: planA,
          assignedPlanVersion: 1,
          planSnapshot: { name: 'Strength Foundation', version: 1 },
          startDate: new Date('2026-12-19'),
          status: 'ACTIVE',
        },
      });
      await tx.workoutSession.create({
        data: {
          id: sessionA,
          gymId: gymA,
          memberId: memberA,
          assignmentId: assignmentA,
          idempotencyKey: 'idem-key-001',
          workoutDate: new Date('2026-12-19'),
          status: 'COMPLETED',
          completedAt: new Date(),
        },
      });
      await tx.workoutSetLog.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          workoutSessionId: sessionA,
          exerciseId: exerciseA,
          setNumber: 1,
          actualReps: 8,
          actualWeight: 80,
        },
      });
      await tx.memberPersonalRecord.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          memberId: memberA,
          exerciseId: exerciseA,
          recordType: 'MAX_WEIGHT',
          value: 80,
          workoutSessionId: sessionA,
        },
      });
    });

    await runWithTenantContext(appPrisma, gymB, async (tx) => {
      await tx.user.create({
        data: { id: userB, gymId: gymB, phone: '+919100000003' },
      });
      await tx.memberProfile.create({
        data: {
          id: memberB,
          gymId: gymB,
          userId: userB,
          memberCode: 'WE0-B-001',
          fullName: 'WE0 Member Beta',
          status: 'ACTIVE',
        },
      });
      await tx.exercise.create({
        data: {
          id: exerciseB,
          gymId: gymB,
          name: 'Deadlift',
          mode: 'STRENGTH',
          primaryMuscleGroup: 'Posterior Chain',
          difficulty: 'ADVANCED',
        },
      });
    });
  });

  afterAll(async () => {
    await migratorPrisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `ALTER TABLE "public"."workout_plan_exercises" DISABLE TRIGGER "trg_workout_plan_exercises_immutable"`,
      );
      await tx.$executeRawUnsafe(
        `ALTER TABLE "public"."workout_plan_days" DISABLE TRIGGER "trg_workout_plan_days_immutable"`,
      );
      await tx.$executeRawUnsafe(
        `ALTER TABLE "public"."workout_plans" DISABLE TRIGGER "trg_workout_plans_immutable"`,
      );
      try {
        await tx.gym.deleteMany({
          where: { id: { in: [gymA, gymB] } },
        });
      } finally {
        await tx.$executeRawUnsafe(
          `ALTER TABLE "public"."workout_plans" ENABLE TRIGGER "trg_workout_plans_immutable"`,
        );
        await tx.$executeRawUnsafe(
          `ALTER TABLE "public"."workout_plan_days" ENABLE TRIGGER "trg_workout_plan_days_immutable"`,
        );
        await tx.$executeRawUnsafe(
          `ALTER TABLE "public"."workout_plan_exercises" ENABLE TRIGGER "trg_workout_plan_exercises_immutable"`,
        );
      }
    });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('enforces ENABLE and FORCE ROW LEVEL SECURITY on all 9 workout tables and NOBYPASSRLS on gym_app', async () => {
    const rlsRows = await migratorPrisma.$queryRawUnsafe<
      Array<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>
    >(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relname = ANY($1::text[])
       ORDER BY c.relname`,
      WORKOUT_TABLES as unknown as string[],
    );

    expect(rlsRows).toHaveLength(WORKOUT_TABLES.length);
    for (const row of rlsRows) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }

    const roleRows = await migratorPrisma.$queryRawUnsafe<
      Array<{ rolname: string; rolbypassrls: boolean }>
    >(`SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = 'gym_app'`);
    expect(roleRows[0]?.rolbypassrls).toBe(false);
  });

  it('isolates all workout records across tenants and fails closed without tenant context', async () => {
    const gymBExercises = await runWithTenantContext(appPrisma, gymB, (tx) =>
      tx.exercise.findMany(),
    );
    expect(gymBExercises.map((e) => e.id)).toEqual([exerciseB]);

    const gymBAssignments = await runWithTenantContext(appPrisma, gymB, (tx) =>
      tx.memberWorkoutAssignment.findMany(),
    );
    expect(gymBAssignments).toHaveLength(0);

    const gymBSessions = await runWithTenantContext(appPrisma, gymB, (tx) =>
      tx.workoutSession.findMany(),
    );
    expect(gymBSessions).toHaveLength(0);

    const noCtxExercises = await appPrisma.exercise.findMany();
    expect(noCtxExercises).toEqual([]);

    await expect(
      appPrisma.exercise.create({
        data: {
          id: generateUuidV7(),
          gymId: gymA,
          name: 'Unscoped Exercise',
          mode: 'STRENGTH',
          primaryMuscleGroup: 'Chest',
          difficulty: 'BEGINNER',
        },
      }),
    ).rejects.toThrow();
  });

  it('blocks cross-gym foreign-key references and duplicate workout session idempotency keys', async () => {
    // Attempt to link gymB exercise into gymA workout_plan_day
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutPlanExercise.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            workoutPlanDayId: dayA,
            exerciseId: exerciseB,
            ordering: 1,
            sets: 3,
            targetReps: '10',
            restSeconds: 60,
          },
        }),
      ),
    ).rejects.toThrow();

    // Duplicate (gym_id, member_id, idempotency_key) rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutSession.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            memberId: memberA,
            assignmentId: assignmentA,
            idempotencyKey: 'idem-key-001',
            workoutDate: new Date('2026-12-19'),
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it('prevents gym_app from deleting historical workout records', async () => {
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutSession.delete({ where: { id: sessionA } }),
      ),
    ).rejects.toThrow();

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.memberWorkoutAssignment.delete({ where: { id: assignmentA } }),
      ),
    ).rejects.toThrow();
  });

  it('seeds workout:write_self strictly for MEMBER and not for staff/trainer/admin/owner/super_admin', async () => {
    const rows = await migratorPrisma.$queryRawUnsafe<Array<{ code: string }>>(
      `SELECT r.code
       FROM role_permissions rp
       JOIN roles r ON r.id = rp.role_id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE p.key = 'workout:write_self'
       ORDER BY r.code`,
    );
    expect(rows.map((r) => r.code)).toEqual(['MEMBER']);
  });

  it('enforces database-level immutability on PUBLISHED workout plans/days/exercises and assignment snapshots while allowing DRAFT edits and assignment lifecycle updates', async () => {
    const draftPlanId = generateUuidV7();
    const draftDayId = generateUuidV7();
    const draftPlanExerciseId = generateUuidV7();
    const tempDayId = generateUuidV7();

    // 1. DRAFT plan and its child days/exercises remain editable
    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.workoutPlan.create({
        data: {
          id: draftPlanId,
          gymId: gymA,
          name: 'Draft Hypertrophy Block',
          version: 1,
          status: 'DRAFT',
          createdBy: trainerUserA,
        },
      });
      await tx.workoutPlan.update({
        where: { id: draftPlanId },
        data: { name: 'Draft Hypertrophy Block v1' },
      });
      await tx.workoutPlanDay.create({
        data: {
          id: draftDayId,
          gymId: gymA,
          workoutPlanId: draftPlanId,
          dayNumber: 1,
          ordering: 1,
          title: 'Upper A',
        },
      });
      await tx.workoutPlanDay.create({
        data: {
          id: tempDayId,
          gymId: gymA,
          workoutPlanId: draftPlanId,
          dayNumber: 2,
          ordering: 2,
          title: 'Temp Day',
        },
      });
      await tx.workoutPlanDay.update({
        where: { id: draftDayId },
        data: { title: 'Upper Body A' },
      });
      await tx.workoutPlanExercise.create({
        data: {
          id: draftPlanExerciseId,
          gymId: gymA,
          workoutPlanDayId: draftDayId,
          exerciseId: exerciseA,
          ordering: 1,
          sets: 3,
          targetReps: '8-12',
          restSeconds: 90,
        },
      });
      await tx.workoutPlanExercise.update({
        where: { id: draftPlanExerciseId },
        data: { sets: 4 },
      });
    });

    // Draft child deletion works via migrator (gym_app has no DELETE grant by design)
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.workoutPlanDay.delete({ where: { id: tempDayId } }),
    );

    // Transition DRAFT -> PUBLISHED
    await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.workoutPlan.update({
        where: { id: draftPlanId },
        data: { status: 'PUBLISHED' },
      }),
    );

    // 2. PUBLISHED workout_plans cannot be updated or deleted (even by table owner / migrator)
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutPlan.update({
          where: { id: draftPlanId },
          data: { name: 'Tampered Published Plan' },
        }),
      ),
    ).rejects.toThrow(/PUBLISHED workout_plan .* cannot be modified in place/);

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutPlan.update({
          where: { id: draftPlanId },
          data: { status: 'DRAFT' },
        }),
      ),
    ).rejects.toThrow(/PUBLISHED workout_plan .* cannot be modified in place/);

    await expect(
      runWithTenantContext(migratorPrisma, gymA, (tx) =>
        tx.workoutPlan.delete({ where: { id: draftPlanId } }),
      ),
    ).rejects.toThrow(/Cannot delete PUBLISHED workout_plan/);

    // 3. PUBLISHED workout_plan_days cannot be inserted, updated, or deleted
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutPlanDay.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            workoutPlanId: draftPlanId,
            dayNumber: 3,
            ordering: 3,
            title: 'Injected Day',
          },
        }),
      ),
    ).rejects.toThrow(/Cannot modify workout_plan_days for non-DRAFT workout_plan/);

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutPlanDay.update({
          where: { id: draftDayId },
          data: { title: 'Tampered Day Title' },
        }),
      ),
    ).rejects.toThrow(/Cannot modify workout_plan_days for non-DRAFT workout_plan/);

    await expect(
      runWithTenantContext(migratorPrisma, gymA, (tx) =>
        tx.workoutPlanDay.delete({ where: { id: draftDayId } }),
      ),
    ).rejects.toThrow(/Cannot modify workout_plan_days for non-DRAFT workout_plan/);

    // 4. PUBLISHED workout_plan_exercises cannot be inserted, updated, or deleted
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutPlanExercise.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            workoutPlanDayId: draftDayId,
            exerciseId: exerciseA,
            ordering: 2,
            sets: 3,
            targetReps: '10',
            restSeconds: 60,
          },
        }),
      ),
    ).rejects.toThrow(/Cannot modify workout_plan_exercises for non-DRAFT workout_plan_day/);

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.workoutPlanExercise.update({
          where: { id: draftPlanExerciseId },
          data: { sets: 10 },
        }),
      ),
    ).rejects.toThrow(/Cannot modify workout_plan_exercises for non-DRAFT workout_plan_day/);

    await expect(
      runWithTenantContext(migratorPrisma, gymA, (tx) =>
        tx.workoutPlanExercise.delete({ where: { id: draftPlanExerciseId } }),
      ),
    ).rejects.toThrow(/Cannot modify workout_plan_exercises for non-DRAFT workout_plan_day/);

    // 5. member_workout_assignments: snapshot & provenance immutable; status/end_date lifecycle allowed
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.memberWorkoutAssignment.update({
          where: { id: assignmentA },
          data: { planSnapshot: { tampered: true } },
        }),
      ),
    ).rejects.toThrow(
      /Immutable member_workout_assignment snapshot or reference fields cannot be modified/,
    );

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.memberWorkoutAssignment.update({
          where: { id: assignmentA },
          data: { assignedPlanVersion: 99 },
        }),
      ),
    ).rejects.toThrow(
      /Immutable member_workout_assignment snapshot or reference fields cannot be modified/,
    );

    const updatedAssignment = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.memberWorkoutAssignment.update({
        where: { id: assignmentA },
        data: { status: 'COMPLETED', endDate: new Date('2026-12-31') },
      }),
    );
    expect(updatedAssignment.status).toBe('COMPLETED');
  });

  it('serializes concurrent child-row INSERT/UPDATE/DELETE/reparenting against plan publication via separate connections', async () => {
    const connA = new PrismaClient({
      datasources: { db: { url: process.env['DATABASE_URL'] } },
    });
    const connB = new PrismaClient({
      datasources: { db: { url: process.env['DATABASE_URL'] } },
    });

    const createLatch = () => {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };

    const otherDraftPlanId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.workoutPlan.create({
        data: {
          id: otherDraftPlanId,
          gymId: gymA,
          name: 'Other Draft Target',
          version: 1,
          status: 'DRAFT',
          createdBy: trainerUserA,
        },
      }),
    );

    const setupDraftPlan = async () => {
      const pId = generateUuidV7();
      const dId = generateUuidV7();
      await runWithTenantContext(appPrisma, gymA, async (tx) => {
        await tx.workoutPlan.create({
          data: {
            id: pId,
            gymId: gymA,
            name: 'Concurrent Plan',
            version: 1,
            status: 'DRAFT',
            createdBy: trainerUserA,
          },
        });
        await tx.workoutPlanDay.create({
          data: {
            id: dId,
            gymId: gymA,
            workoutPlanId: pId,
            dayNumber: 1,
            ordering: 1,
            title: 'Original Day 1',
          },
        });
      });
      return { pId, dId };
    };

    try {
      // (a) Concurrent child INSERT (day) and plan publication
      {
        const { pId } = await setupDraftPlan();
        const injectedDayId = generateUuidV7();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.workoutPlan.update({
            where: { id: pId },
            data: { status: 'PUBLISHED' },
          });
          txALocked.resolve();
          await txBStarted.promise;
          await new Promise((r) => setTimeout(r, 80));
        });

        const txB = (async () => {
          await txALocked.promise;
          return runWithTenantContext(connB, gymA, async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
            await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
            txBStarted.resolve();
            await tx.workoutPlanDay.create({
              data: {
                id: injectedDayId,
                gymId: gymA,
                workoutPlanId: pId,
                dayNumber: 2,
                ordering: 2,
                title: 'Raced Day',
              },
            });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(
            /Cannot modify workout_plan_days for non-DRAFT workout_plan/,
          );
        }

        const committedDays = await runWithTenantContext(appPrisma, gymA, (tx) =>
          tx.workoutPlanDay.findMany({ where: { workoutPlanId: pId } }),
        );
        expect(committedDays).toHaveLength(1);
        expect(committedDays[0]?.id).not.toBe(injectedDayId);
      }

      // (b) Concurrent child INSERT (exercise) and plan publication
      {
        const { pId, dId } = await setupDraftPlan();
        const injectedExId = generateUuidV7();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.workoutPlan.update({
            where: { id: pId },
            data: { status: 'PUBLISHED' },
          });
          txALocked.resolve();
          await txBStarted.promise;
          await new Promise((r) => setTimeout(r, 80));
        });

        const txB = (async () => {
          await txALocked.promise;
          return runWithTenantContext(connB, gymA, async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
            await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
            txBStarted.resolve();
            await tx.workoutPlanExercise.create({
              data: {
                id: injectedExId,
                gymId: gymA,
                workoutPlanDayId: dId,
                exerciseId: exerciseA,
                ordering: 1,
                sets: 3,
                targetReps: '10',
                restSeconds: 60,
              },
            });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(
            /Cannot modify workout_plan_exercises for non-DRAFT workout_plan_day/,
          );
        }

        const committedEx = await runWithTenantContext(appPrisma, gymA, (tx) =>
          tx.workoutPlanExercise.findMany({ where: { workoutPlanDayId: dId } }),
        );
        expect(committedEx).toHaveLength(0);
      }

      // (c) Concurrent child UPDATE and plan publication
      {
        const { pId, dId } = await setupDraftPlan();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.workoutPlan.update({
            where: { id: pId },
            data: { status: 'PUBLISHED' },
          });
          txALocked.resolve();
          await txBStarted.promise;
          await new Promise((r) => setTimeout(r, 80));
        });

        const txB = (async () => {
          await txALocked.promise;
          return runWithTenantContext(connB, gymA, async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
            await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
            txBStarted.resolve();
            await tx.workoutPlanDay.update({
              where: { id: dId },
              data: { title: 'Raced Title' },
            });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(
            /Cannot modify workout_plan_days for non-DRAFT workout_plan/,
          );
        }

        const committedDay = await runWithTenantContext(appPrisma, gymA, (tx) =>
          tx.workoutPlanDay.findUnique({ where: { id: dId } }),
        );
        expect(committedDay?.title).toBe('Original Day 1');
      }

      // (d) Concurrent child DELETE and plan publication
      {
        const { pId, dId } = await setupDraftPlan();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.workoutPlan.update({
            where: { id: pId },
            data: { status: 'PUBLISHED' },
          });
          txALocked.resolve();
          await txBStarted.promise;
          await new Promise((r) => setTimeout(r, 80));
        });

        const txB = (async () => {
          await txALocked.promise;
          return runWithTenantContext(connB, gymA, async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
            await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
            txBStarted.resolve();
            await tx.workoutPlanDay.delete({ where: { id: dId } });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(
            /Cannot modify workout_plan_days for non-DRAFT workout_plan/,
          );
        }

        const committedDay = await runWithTenantContext(appPrisma, gymA, (tx) =>
          tx.workoutPlanDay.findUnique({ where: { id: dId } }),
        );
        expect(committedDay).not.toBeNull();
      }

      // (e) Concurrent child reparenting and plan publication
      {
        const { pId, dId } = await setupDraftPlan();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.workoutPlan.update({
            where: { id: pId },
            data: { status: 'PUBLISHED' },
          });
          txALocked.resolve();
          await txBStarted.promise;
          await new Promise((r) => setTimeout(r, 80));
        });

        const txB = (async () => {
          await txALocked.promise;
          return runWithTenantContext(connB, gymA, async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
            await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
            txBStarted.resolve();
            await tx.workoutPlanDay.update({
              where: { id: dId },
              data: { workoutPlanId: otherDraftPlanId },
            });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(/Cannot reparent workout_plan_day/);
        }

        const committedDay = await runWithTenantContext(appPrisma, gymA, (tx) =>
          tx.workoutPlanDay.findUnique({ where: { id: dId } }),
        );
        expect(committedDay?.workoutPlanId).toBe(pId);
      }

      // (f) Publication commits before a later child mutation
      {
        const { pId, dId } = await setupDraftPlan();
        await runWithTenantContext(connA, gymA, (tx) =>
          tx.workoutPlan.update({
            where: { id: pId },
            data: { status: 'PUBLISHED' },
          }),
        );
        await expect(
          runWithTenantContext(connB, gymA, (tx) =>
            tx.workoutPlanDay.update({
              where: { id: dId },
              data: { title: 'Post-Publish Edit' },
            }),
          ),
        ).rejects.toThrow(/Cannot modify workout_plan_days for non-DRAFT workout_plan/);
      }

      // (g) Child mutation commits before publication (FOR SHARE serializes publication until child commits)
      {
        const { pId } = await setupDraftPlan();
        const validDraftDayId = generateUuidV7();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.workoutPlanDay.create({
            data: {
              id: validDraftDayId,
              gymId: gymA,
              workoutPlanId: pId,
              dayNumber: 2,
              ordering: 2,
              title: 'Valid Pre-Publish Day',
            },
          });
          txALocked.resolve();
          await txBStarted.promise;
          await new Promise((r) => setTimeout(r, 80));
        });

        const txB = (async () => {
          await txALocked.promise;
          return runWithTenantContext(connB, gymA, async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
            await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
            txBStarted.resolve();
            await tx.workoutPlan.update({
              where: { id: pId },
              data: { status: 'PUBLISHED' },
            });
          });
        })();

        await Promise.all([txA, txB]);

        const [committedPlan, committedDays] = await runWithTenantContext(appPrisma, gymA, (tx) =>
          Promise.all([
            tx.workoutPlan.findUnique({ where: { id: pId } }),
            tx.workoutPlanDay.findMany({ where: { workoutPlanId: pId } }),
          ]),
        );
        expect(committedPlan?.status).toBe('PUBLISHED');
        expect(committedDays.map((d) => d.id)).toContain(validDraftDayId);
      }
    } finally {
      await connA.$disconnect();
      await connB.$disconnect();
    }
  });

  it('enforces plan identity (id) immutability on PUBLISHED and ARCHIVED plans while allowing valid archival and DRAFT edits', async () => {
    const planId = generateUuidV7();
    const newIdAttempt1 = generateUuidV7();
    const newIdAttempt2 = generateUuidV7();
    const newIdAttempt3 = generateUuidV7();

    await runWithTenantContext(appPrisma, gymA, async (tx) => {
      await tx.workoutPlan.create({
        data: {
          id: planId,
          gymId: gymA,
          name: 'Identity Guard Plan',
          version: 1,
          status: 'DRAFT',
          createdBy: trainerUserA,
        },
      });
      await tx.workoutPlan.update({
        where: { id: planId },
        data: { name: 'Identity Guard Plan Edited' },
      });
      await tx.workoutPlan.update({
        where: { id: planId },
        data: { status: 'PUBLISHED' },
      });
    });

    // 1. PUBLISHED plan ID update rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.$executeRawUnsafe(
          `UPDATE "public"."workout_plans" SET "id" = $1::uuid WHERE "id" = $2::uuid`,
          newIdAttempt1,
          planId,
        ),
      ),
    ).rejects.toThrow(/PUBLISHED workout_plan .* cannot be modified in place/);

    // 2. PUBLISHED -> ARCHIVED with changed ID rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.$executeRawUnsafe(
          `UPDATE "public"."workout_plans" SET "id" = $1::uuid, "status" = 'ARCHIVED' WHERE "id" = $2::uuid`,
          newIdAttempt2,
          planId,
        ),
      ),
    ).rejects.toThrow(/PUBLISHED workout_plan .* cannot be modified in place/);

    // 3. PUBLISHED -> ARCHIVED with unchanged ID succeeds
    const archived = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.workoutPlan.update({
        where: { id: planId },
        data: { status: 'ARCHIVED' },
      }),
    );
    expect(archived.id).toBe(planId);
    expect(archived.status).toBe('ARCHIVED');

    // 4. ARCHIVED plan ID update rejected
    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.$executeRawUnsafe(
          `UPDATE "public"."workout_plans" SET "id" = $1::uuid WHERE "id" = $2::uuid`,
          newIdAttempt3,
          planId,
        ),
      ),
    ).rejects.toThrow(/ARCHIVED workout_plan .* is immutable/);
  });
});
