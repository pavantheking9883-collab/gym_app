import { describe, expect, it } from 'vitest';
import { en, formatInr, getDictionary, te } from './index.js';

describe('@gym/localization', () => {
  it('has matching keys in English and Telugu dictionaries', () => {
    expect(Object.keys(te)).toEqual(Object.keys(en));
    for (const section of Object.keys(en) as Array<keyof typeof en>) {
      expect(Object.keys(te[section])).toEqual(Object.keys(en[section]));
    }
  });

  it('returns requested dictionary and formats INR', () => {
    expect(getDictionary('te').memberNav.home).toBe('హోమ్');
    expect(formatInr(150000, 'en')).toContain('1,500');
  });
});
