import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { generateUuidV7, runWithTenantContext } from './tenant-context.js';

describe('WE-1 Exercise Library, Triggers & Multi-Connection Concurrency (Live PostgreSQL)', () => {
  const appPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DATABASE_URL'] } },
  });
  const migratorPrisma = new PrismaClient({
    datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
  });

  const gymA = generateUuidV7();
  const gymB = generateUuidV7();
  const userA = generateUuidV7();

  beforeAll(async () => {
    await migratorPrisma.gym.createMany({
      data: [
        { id: gymA, name: 'WE1 Gym Alpha', slug: `we1-alpha-${gymA.slice(0, 8)}` },
        { id: gymB, name: 'WE1 Gym Beta', slug: `we1-beta-${gymB.slice(0, 8)}` },
      ],
    });
    await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.user.create({
        data: { id: userA, gymId: gymA, phone: '+919200000001' },
      }),
    );
  });

  afterAll(async () => {
    await migratorPrisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `ALTER TABLE "public"."exercise_media" DISABLE TRIGGER "trg_exercise_media_immutable"`,
      );
      await tx.$executeRawUnsafe(
        `ALTER TABLE "public"."exercises" DISABLE TRIGGER "trg_exercises_immutable"`,
      );
      try {
        await tx.gym.deleteMany({ where: { id: { in: [gymA, gymB] } } });
      } finally {
        await tx.$executeRawUnsafe(
          `ALTER TABLE "public"."exercises" ENABLE TRIGGER "trg_exercises_immutable"`,
        );
        await tx.$executeRawUnsafe(
          `ALTER TABLE "public"."exercise_media" ENABLE TRIGGER "trg_exercise_media_immutable"`,
        );
      }
    });
    await appPrisma.$disconnect();
    await migratorPrisma.$disconnect();
  });

  it('defaults new exercises to DRAFT, enforces PUBLISHED/ARCHIVED immutability, and blocks non-DRAFT exercise_media mutations', async () => {
    const exId = generateUuidV7();
    const mediaId = generateUuidV7();
    const tempMediaId = generateUuidV7();

    // 1. Default status is DRAFT and DRAFT + media are editable
    const created = await runWithTenantContext(appPrisma, gymA, async (tx) => {
      const ex = await tx.exercise.create({
        data: {
          id: exId,
          gymId: gymA,
          name: 'Barbell Squat',
          mode: 'STRENGTH',
          primaryMuscleGroup: 'Quads',
          difficulty: 'INTERMEDIATE',
          instructions: ['Brace core', 'Descend to parallel'],
          createdBy: userA,
        },
      });
      expect(ex.status).toBe('DRAFT');

      await tx.exercise.update({
        where: { id: exId },
        data: { name: 'Back Squat' },
      });

      await tx.exerciseMedia.createMany({
        data: [
          {
            id: mediaId,
            gymId: gymA,
            exerciseId: exId,
            storageKey: `quarantine/${gymA}/exercises/${exId}/${mediaId}.mp4`,
            mediaType: 'VIDEO_9_16',
            mimeType: 'video/mp4',
            fileSize: BigInt(1024),
            status: 'QUARANTINED',
          },
          {
            id: tempMediaId,
            gymId: gymA,
            exerciseId: exId,
            storageKey: `quarantine/${gymA}/exercises/${exId}/${tempMediaId}.mp4`,
            mediaType: 'VIDEO_9_16',
            mimeType: 'video/mp4',
            fileSize: BigInt(1024),
            status: 'QUARANTINED',
          },
        ],
      });
      return ex;
    });
    expect(created.id).toBe(exId);

    // Draft media delete works via migrator
    await runWithTenantContext(migratorPrisma, gymA, (tx) =>
      tx.exerciseMedia.delete({ where: { id: tempMediaId } }),
    );

    // 2. Publish exercise -> PUBLISHED exercise and its media are immutable
    await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.exercise.update({
        where: { id: exId },
        data: { status: 'PUBLISHED' },
      }),
    );

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.exercise.update({ where: { id: exId }, data: { name: 'Tampered Squat' } }),
      ),
    ).rejects.toThrow(/PUBLISHED exercise .* cannot be modified in place/);

    await expect(
      runWithTenantContext(migratorPrisma, gymA, (tx) =>
        tx.exercise.delete({ where: { id: exId } }),
      ),
    ).rejects.toThrow(/Cannot delete PUBLISHED exercise/);

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.exerciseMedia.create({
          data: {
            id: generateUuidV7(),
            gymId: gymA,
            exerciseId: exId,
            storageKey: `quarantine/${gymA}/exercises/${exId}/extra.mp4`,
            mediaType: 'VIDEO_9_16',
            mimeType: 'video/mp4',
            fileSize: BigInt(1024),
            status: 'QUARANTINED',
          },
        }),
      ),
    ).rejects.toThrow(/Cannot modify exercise_media for non-DRAFT exercise/);

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.exerciseMedia.update({ where: { id: mediaId }, data: { status: 'READY' } }),
      ),
    ).rejects.toThrow(/Cannot modify exercise_media for non-DRAFT exercise/);

    // 3. PUBLISHED -> ARCHIVED with unchanged metadata succeeds; ARCHIVED is immutable
    const archived = await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.exercise.update({ where: { id: exId }, data: { status: 'ARCHIVED' } }),
    );
    expect(archived.status).toBe('ARCHIVED');

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.exercise.update({ where: { id: exId }, data: { name: 'Tampered Archived' } }),
      ),
    ).rejects.toThrow(/ARCHIVED exercise .* is immutable/);

    await expect(
      runWithTenantContext(appPrisma, gymA, (tx) =>
        tx.exerciseMedia.update({ where: { id: mediaId }, data: { status: 'ARCHIVED' } }),
      ),
    ).rejects.toThrow(/Cannot modify exercise_media for non-DRAFT exercise/);
  });

  it('serializes concurrent exercise_media INSERT/UPDATE/DELETE/reparenting against exercise publication via separate connections', async () => {
    const connA = new PrismaClient({ datasources: { db: { url: process.env['DATABASE_URL'] } } });
    const connB = new PrismaClient({ datasources: { db: { url: process.env['DATABASE_URL'] } } });
    const migratorConnB = new PrismaClient({
      datasources: { db: { url: process.env['DIRECT_MIGRATION_URL'] } },
    });

    const createLatch = () => {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };

    const otherDraftExId = generateUuidV7();
    await runWithTenantContext(appPrisma, gymA, (tx) =>
      tx.exercise.create({
        data: {
          id: otherDraftExId,
          gymId: gymA,
          name: 'Other Draft Target',
          mode: 'STRENGTH',
          primaryMuscleGroup: 'Back',
          difficulty: 'BEGINNER',
          instructions: ['Pull'],
          status: 'DRAFT',
        },
      }),
    );

    const setupDraftExercise = async () => {
      const eId = generateUuidV7();
      const mId = generateUuidV7();
      await runWithTenantContext(appPrisma, gymA, async (tx) => {
        await tx.exercise.create({
          data: {
            id: eId,
            gymId: gymA,
            name: 'Concurrent Exercise',
            mode: 'STRENGTH',
            primaryMuscleGroup: 'Chest',
            difficulty: 'BEGINNER',
            instructions: ['Press'],
            status: 'DRAFT',
          },
        });
        await tx.exerciseMedia.create({
          data: {
            id: mId,
            gymId: gymA,
            exerciseId: eId,
            storageKey: `quarantine/${gymA}/exercises/${eId}/${mId}.mp4`,
            mediaType: 'VIDEO_9_16',
            mimeType: 'video/mp4',
            fileSize: BigInt(2048),
            status: 'QUARANTINED',
          },
        });
      });
      return { eId, mId };
    };

    try {
      // (a) Media INSERT vs publication
      {
        const { eId } = await setupDraftExercise();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.exercise.update({ where: { id: eId }, data: { status: 'PUBLISHED' } });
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
            const rId = generateUuidV7();
            await tx.exerciseMedia.create({
              data: {
                id: rId,
                gymId: gymA,
                exerciseId: eId,
                storageKey: `quarantine/${gymA}/exercises/${eId}/${rId}.mp4`,
                mediaType: 'VIDEO_9_16',
                mimeType: 'video/mp4',
                fileSize: BigInt(1024),
                status: 'QUARANTINED',
              },
            });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(
            /Cannot modify exercise_media for non-DRAFT exercise/,
          );
        }
      }

      // (b) Media UPDATE vs publication
      {
        const { eId, mId } = await setupDraftExercise();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.exercise.update({ where: { id: eId }, data: { status: 'PUBLISHED' } });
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
            await tx.exerciseMedia.update({ where: { id: mId }, data: { status: 'READY' } });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(
            /Cannot modify exercise_media for non-DRAFT exercise/,
          );
        }
      }

      // (c) Media DELETE vs publication
      {
        const { eId, mId } = await setupDraftExercise();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.exercise.update({ where: { id: eId }, data: { status: 'PUBLISHED' } });
          txALocked.resolve();
          await txBStarted.promise;
          await new Promise((r) => setTimeout(r, 80));
        });

        const txB = (async () => {
          await txALocked.promise;
          return runWithTenantContext(migratorConnB, gymA, async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
            await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
            txBStarted.resolve();
            await tx.exerciseMedia.delete({ where: { id: mId } });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(
            /Cannot modify exercise_media for non-DRAFT exercise/,
          );
        }
      }

      // (d) Media reparenting vs publication
      {
        const { eId, mId } = await setupDraftExercise();
        const txALocked = createLatch();
        const txBStarted = createLatch();

        const txA = runWithTenantContext(connA, gymA, async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '4000ms'`);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '5000ms'`);
          await tx.exercise.update({ where: { id: eId }, data: { status: 'PUBLISHED' } });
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
            await tx.exerciseMedia.update({
              where: { id: mId },
              data: { exerciseId: otherDraftExId },
            });
          });
        })();

        const [resA, resB] = await Promise.allSettled([txA, txB]);
        expect(resA.status).toBe('fulfilled');
        expect(resB.status).toBe('rejected');
        if (resB.status === 'rejected') {
          expect(String(resB.reason)).toMatch(/Cannot reparent exercise_media/);
        }
      }

      // (e) Cross-tenant media isolation
      const crossRead = await runWithTenantContext(appPrisma, gymB, (tx) =>
        tx.exerciseMedia.findMany(),
      );
      expect(crossRead).toHaveLength(0);
    } finally {
      await connA.$disconnect();
      await connB.$disconnect();
      await migratorConnB.$disconnect();
    }
  });
});
