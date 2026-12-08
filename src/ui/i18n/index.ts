/**
 * i18n runtime: key lookup, direction, and document-level application.
 *
 * Direction is a property of the locale, not the text: `ar` => rtl, `en` => ltr.
 * CSS must use logical properties so both directions work from one stylesheet.
 */
import { ar } from './ar.js';
import { en, type TranslationKey } from './en.js';

export type { TranslationKey } from './en.js';
export type Locale = 'ar' | 'en';
export type Direction = 'rtl' | 'ltr';

export const SUPPORTED_LOCALES: readonly Locale[] = ['ar', 'en'];
export const DEFAULT_LOCALE: Locale = 'ar';

const DICTIONARIES: Readonly<Record<Locale, Record<TranslationKey, string>>> = { ar, en };

export function directionFor(locale: Locale): Direction {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const dictionary = DICTIONARIES[locale] ?? DICTIONARIES[DEFAULT_LOCALE];
  let text: string = dictionary[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

export function isLocale(value: unknown): value is Locale {
  return value === 'ar' || value === 'en';
}

/** Locale-key sets, used by the parity test. */
export function keysOf(locale: Locale): readonly TranslationKey[] {
  return Object.keys(DICTIONARIES[locale]).sort() as TranslationKey[];
}

export interface I18n {
  readonly locale: Locale;
  readonly direction: Direction;
  t(key: TranslationKey, vars?: Record<string, string | number>): string;
  setLocale(locale: Locale): void;
  onChange(listener: (locale: Locale) => void): () => void;
}

export function createI18n(initial: Locale = DEFAULT_LOCALE): I18n {
  let locale = initial;
  const listeners = new Set<(locale: Locale) => void>();

  return {
    get locale(): Locale {
      return locale;
    },
    get direction(): Direction {
      return directionFor(locale);
    },
    t(key, vars) {
      return translate(locale, key, vars);
    },
    setLocale(next: Locale): void {
      if (next === locale) return;
      locale = next;
      for (const listener of listeners) listener(locale);
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * Applies locale + direction to the document root. DOM-touching, so it lives here
 * (ui) and never in src/sim.
 */
export function applyLocaleToDocument(locale: Locale, doc: Document = document): void {
  const direction = directionFor(locale);
  doc.documentElement.lang = locale;
  doc.documentElement.dir = direction;
  doc.body.dataset['locale'] = locale;
  doc.body.dataset['direction'] = direction;
}
