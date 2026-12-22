import { describe, expect, it } from 'vitest';
import {
  calculateEndsAtExclusive,
  inclusiveDaysBetween,
  toKolkataDateString,
} from './membership-duration.util';

describe('membership-duration.util', () => {
  it('adds fixed days accurately', () => {
    const start = new Date('2026-01-10T06:00:00.000Z');
    const end = calculateEndsAtExclusive(start, 'FIXED_DAYS', 30);
    expect(end.getTime() - start.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('clamps calendar month end-of-month dates safely in non-leap year', () => {
    // 2026-01-31 12:00 IST = 2026-01-31 06:30 UTC
    const start = new Date('2026-01-31T06:30:00.000Z');
    const end = calculateEndsAtExclusive(start, 'CALENDAR_MONTHS', 1);
    expect(toKolkataDateString(end)).toBe('2026-02-28');
  });

  it('clamps calendar month end-of-month dates safely in leap year', () => {
    const start = new Date('2028-01-31T06:30:00.000Z');
    const end = calculateEndsAtExclusive(start, 'CALENDAR_MONTHS', 1);
    expect(toKolkataDateString(end)).toBe('2028-02-29');
  });

  it('rejects non-positive duration values', () => {
    const start = new Date('2026-01-01T00:00:00.000Z');
    expect(() => calculateEndsAtExclusive(start, 'FIXED_DAYS', 0)).toThrow();
    expect(() => calculateEndsAtExclusive(start, 'CALENDAR_MONTHS', -2)).toThrow();
  });

  it('counts inclusive freeze days accurately', () => {
    expect(inclusiveDaysBetween('2026-05-01', '2026-05-01')).toBe(1);
    expect(inclusiveDaysBetween('2026-05-01', '2026-05-10')).toBe(10);
  });
});
