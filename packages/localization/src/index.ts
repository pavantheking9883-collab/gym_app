import type { Locale } from '@gym/types';
import { en, type Dictionary } from './en.js';
import { te } from './te.js';

export { en, te };
export type { Dictionary };

const dictionaries: Record<Locale, Dictionary> = { en, te };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale] ?? en;
}

export function formatInr(amountPaise: number, locale: Locale = 'en'): string {
  const formatter = new Intl.NumberFormat(locale === 'te' ? 'te-IN' : 'en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  });
  return formatter.format(amountPaise / 100);
}
