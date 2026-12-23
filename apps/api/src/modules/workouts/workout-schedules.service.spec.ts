import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { createWorkoutScheduleSchema } from '@gym/validation';
import {
  computeCalendarDateRange,
  expandRecurrenceDates,
} from './workout-schedules.service';

const PLAN_A = '01900000-0000-7000-8000-000000000011';
const PLAN_B = '01900000-0000-7000-8000-000000000012';
const MEMBER_A = '01900000-0000-7000-8000-000000000021';

describe('WE-2 Workout Schedule Date & Recurrence Helpers', () => {
  it('computes day, Monday-Sunday week, and month boundaries', () => {
    expect(computeCalendarDateRange('day', '2026-12-23')).toEqual({
      startDate: '2026-12-23',
      endDate: '2026-12-23',
    });

    // 2026-12-23 is a Wednesday -> week is Mon 21 .. Sun 27
    expect(computeCalendarDateRange('week', '2026-12-23')).toEqual({
      startDate: '2026-12-21',
      endDate: '2026-12-27',
    });

    expect(computeCalendarDateRange('month', '2026-12-23')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });

    expect(computeCalendarDateRange('month', '2024-02-10')).toEqual({
      startDate: '2024-02-01',
      endDate: '2024-02-29',
    });
  });

  it('expands NONE, DAILY, WEEKLY and MONTHLY recurrence safely with clamping', () => {
    expect(
      expandRecurrenceDates({
        startDate: '2026-12-23',
        frequency: 'NONE',
        weekdays: [],
      }),
    ).toEqual(['2026-12-23']);

    expect(
      expandRecurrenceDates({
        startDate: '2026-12-23',
        frequency: 'DAILY',
        weekdays: [],
        count: 3,
      }),
    ).toEqual(['2026-12-23', '2026-12-24', '2026-12-25']);

    // Mon(1), Wed(3), Fri(5) starting Wed 2026-12-23
    expect(
      expandRecurrenceDates({
        startDate: '2026-12-23',
        frequency: 'WEEKLY',
        weekdays: [1, 3, 5],
        count: 4,
      }),
    ).toEqual(['2026-12-23', '2026-12-25', '2026-12-28', '2026-12-30']);

    // Jan 31 -> Feb 28 -> Mar 31 clamping
    expect(
      expandRecurrenceDates({
        startDate: '2026-01-31',
        frequency: 'MONTHLY',
        weekdays: [],
        count: 3,
      }),
    ).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('rejects recurrence endDate before startDate', () => {
    expect(() =>
      expandRecurrenceDates({
        startDate: '2026-12-25',
        frequency: 'DAILY',
        weekdays: [],
        endDate: '2026-12-20',
      }),
    ).toThrow(BadRequestException);
  });

  it('validates SINGLE vs COMBINATION schedule rules and rejects duplicate components', () => {
    const validCombo = createWorkoutScheduleSchema.safeParse({
      title: 'Chest + Triceps Combo',
      scheduleType: 'COMBINATION',
      mode: 'STRENGTH',
      scheduledDate: '2026-12-23',
      startTime: '06:00',
      durationMinutes: 75,
      components: [
        { workoutPlanId: PLAN_A, durationMinutes: 45, ordering: 1 },
        { workoutPlanId: PLAN_B, durationMinutes: 30, ordering: 2 },
      ],
      memberIds: [MEMBER_A],
    });
    expect(validCombo.success).toBe(true);

    const dupCombo = createWorkoutScheduleSchema.safeParse({
      title: 'Duplicate Combo',
      scheduleType: 'COMBINATION',
      mode: 'STRENGTH',
      scheduledDate: '2026-12-23',
      startTime: '06:00',
      durationMinutes: 60,
      components: [
        { workoutPlanId: PLAN_A, durationMinutes: 30, ordering: 1 },
        { workoutPlanId: PLAN_A, durationMinutes: 30, ordering: 2 },
      ],
      memberIds: [MEMBER_A],
    });
    expect(dupCombo.success).toBe(false);

    const singleWithTwo = createWorkoutScheduleSchema.safeParse({
      title: 'Invalid Single',
      scheduleType: 'SINGLE',
      mode: 'STRENGTH',
      scheduledDate: '2026-12-23',
      startTime: '06:00',
      durationMinutes: 60,
      components: [
        { workoutPlanId: PLAN_A, durationMinutes: 30, ordering: 1 },
        { workoutPlanId: PLAN_B, durationMinutes: 30, ordering: 2 },
      ],
      memberIds: [MEMBER_A],
    });
    expect(singleWithTwo.success).toBe(false);
  });
});
