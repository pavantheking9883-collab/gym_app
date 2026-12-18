import { describe, expect, it } from 'vitest';
import { localeSchema, paginationQuerySchema, workoutModeSchema } from './index.js';

describe('@gym/validation', () => {
  it('accepts supported locales only', () => {
    expect(localeSchema.parse('en')).toBe('en');
    expect(localeSchema.parse('te')).toBe('te');
    expect(() => localeSchema.parse('fr')).toThrow();
  });

  it('enforces two workout modes only', () => {
    expect(workoutModeSchema.parse('STRENGTH')).toBe('STRENGTH');
    expect(workoutModeSchema.parse('RECOVERY')).toBe('RECOVERY');
    expect(() => workoutModeSchema.parse('CARDIO')).toThrow();
    expect(() => workoutModeSchema.parse('HIIT')).toThrow();
  });

  it('applies pagination defaults and bounds', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(() => paginationQuerySchema.parse({ limit: 500 })).toThrow();
  });
});
