/**
 * Keeps the document in sync with the i18n runtime (docs/02 §15: RTL/LTR support).
 *
 * Setting the locale must immediately update `<html lang>` and `<html dir>` plus the
 * `data-direction` attribute the stylesheets key off. Doing this only once at boot
 * is a bug that reaches users as "the language switched but the layout did not" —
 * which is exactly what the P1 E2E run caught in CI.
 *
 * Extracted from main.ts so it can be unit tested in jsdom without booting WebGL.
 */
import { applyLocaleToDocument, type I18n, type Locale } from './i18n/index.js';

export interface LocaleBindingOptions {
  i18n: I18n;
  document?: Document;
  /** Persists the new locale (save layer). Errors must not break the switch. */
  onLocaleChanged?: (locale: Locale) => void;
}

export interface LocaleBinding {
  /** Applies the current locale to the document right away. */
  apply(): void;
  /** Detaches the listener. */
  dispose(): void;
  /** Number of change notifications received (used by tests). */
  readonly changes: number;
}

export function bindLocaleToDocument(options: LocaleBindingOptions): LocaleBinding {
  const doc = options.document ?? document;
  let changes = 0;

  const apply = (locale: Locale = options.i18n.locale): void => {
    applyLocaleToDocument(locale, doc);
  };

  // Apply once at bind time so callers cannot forget the initial state.
  apply();

  const unsubscribe = options.i18n.onChange((locale) => {
    changes += 1;
    apply(locale);
    try {
      options.onLocaleChanged?.(locale);
    } catch (error) {
      // Persisting must never take the UI down with it.
      console.warn('[i18n] failed to persist locale', error);
    }
  });

  return {
    apply,
    dispose: unsubscribe,
    get changes(): number {
      return changes;
    },
  };
}
