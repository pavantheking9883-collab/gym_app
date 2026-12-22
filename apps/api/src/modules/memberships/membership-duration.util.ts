import type { PlanDurationType } from '@gym/types';

/**
 * Adds a duration to a starting instant using gym-authoritative UTC/IST rules.
 * - FIXED_DAYS: adds exact `durationValue * 24h`.
 * - CALENDAR_MONTHS: adds calendar months in Asia/Kolkata (UTC+05:30) and clamps
 *   day-of-month to the target month's last day (e.g., Jan 31 + 1 month -> Feb 28/29).
 */
export function calculateEndsAtExclusive(
  startsAt: Date,
  durationType: PlanDurationType,
  durationValue: number,
): Date {
  if (durationValue <= 0 || !Number.isInteger(durationValue)) {
    throw new Error('durationValue must be a positive integer');
  }

  if (durationType === 'FIXED_DAYS') {
    return new Date(startsAt.getTime() + durationValue * 24 * 60 * 60 * 1000);
  }

  // Shift to Asia/Kolkata (+05:30) for deterministic calendar-month math
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const ist = new Date(startsAt.getTime() + istOffsetMs);

  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth();
  const day = ist.getUTCDate();
  const hours = ist.getUTCHours();
  const minutes = ist.getUTCMinutes();
  const seconds = ist.getUTCSeconds();
  const ms = ist.getUTCMilliseconds();

  const targetMonthIndex = month + durationValue;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  const targetIstMs = Date.UTC(targetYear, normalizedMonth, clampedDay, hours, minutes, seconds, ms);
  return new Date(targetIstMs - istOffsetMs);
}

/**
 * Computes the Asia/Kolkata YYYY-MM-DD date string for a given instant.
 */
export function toKolkataDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Parses a YYYY-MM-DD string into a UTC midnight Date object suitable for PostgreSQL DATE columns.
 */
export function toDateOnlyUtc(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

/**
 * Counts inclusive days between two YYYY-MM-DD strings.
 */
export function inclusiveDaysBetween(startDateStr: string, endDateStr: string): number {
  const start = toDateOnlyUtc(startDateStr).getTime();
  const end = toDateOnlyUtc(endDateStr).getTime();
  return Math.floor((end - start) / (24 * 60 * 60 * 1000)) + 1;
}
