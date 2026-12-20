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

  it('provides localized Strength Mode and Recovery Mode descriptions in English and Telugu', () => {
    const enDict = getDictionary('en').unifiedPwa;
    const teDict = getDictionary('te').unifiedPwa;
    expect(enDict.strengthModeBody).toContain('Progressive compound lifts');
    expect(enDict.recoveryModeBody).toContain('Mobility, active recovery');
    expect(teDict.strengthModeBody).not.toBe(enDict.strengthModeBody);
    expect(teDict.recoveryModeBody).not.toBe(enDict.recoveryModeBody);
    expect(teDict.mfaEnrollTitle).not.toBe(enDict.mfaEnrollTitle);
  });
});
