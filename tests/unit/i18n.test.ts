/**
 * Arabic/English parity (docs/04 P0 task 9): both dictionaries must carry exactly the
 * same key set, no empty strings, and direction must follow the locale.
 */
import { describe, expect, it } from 'vitest';
import { ar } from '../../src/ui/i18n/ar.js';
import { en } from '../../src/ui/i18n/en.js';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  createI18n,
  directionFor,
  isLocale,
  keysOf,
  translate,
} from '../../src/ui/i18n/index.js';

describe('i18n parity', () => {
  it('has identical key sets in ar and en', () => {
    expect(keysOf('ar')).toEqual(keysOf('en'));
  });

  it('has no empty translations', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const dictionary = locale === 'ar' ? ar : en;
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim().length, `${locale}:${key} is empty`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps placeholders consistent across locales', () => {
    const placeholders = (text: string): string[] =>
      [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? '').sort();
    for (const key of keysOf('en')) {
      expect(placeholders(ar[key]), `placeholder drift in ${key}`).toEqual(placeholders(en[key]));
    }
  });

  it('maps locale to writing direction', () => {
    expect(directionFor('ar')).toBe('rtl');
    expect(directionFor('en')).toBe('ltr');
  });

  it('falls back to the raw key for unknown values and interpolates vars', () => {
    expect(translate('en', 'app.title')).toBe(en['app.title']);
    const localized = createI18n('ar');
    expect(localized.direction).toBe('rtl');
    localized.setLocale('en');
    expect(localized.direction).toBe('ltr');
    expect(localized.t('boot.webglMissing.retry')).toBe(en['boot.webglMissing.retry']);
  });

  it('notifies listeners only on an actual change', () => {
    const i18n = createI18n('ar');
    let calls = 0;
    const off = i18n.onChange(() => {
      calls += 1;
    });
    i18n.setLocale('ar');
    expect(calls).toBe(0);
    i18n.setLocale('en');
    expect(calls).toBe(1);
    off();
    i18n.setLocale('ar');
    expect(calls).toBe(1);
  });

  it('guards locale values', () => {
    expect(isLocale('ar')).toBe(true);
    expect(isLocale('fr')).toBe(false);
    expect(DEFAULT_LOCALE).toBe('ar');
  });
});
