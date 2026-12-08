/**
 * Regression guard for the RTL/LTR switch (docs/02 §15).
 *
 * CI caught this in P1: the locale could change while `<html dir>` stayed stale,
 * because the listener that synced them was lost during a refactor. This test boots
 * the binding in jsdom and asserts the document actually flips.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../../src/ui/i18n/index.js';
import { bindLocaleToDocument } from '../../src/ui/locale-binding.js';

describe('locale binding', () => {
  beforeEach(() => {
    document.documentElement.lang = '';
    document.documentElement.removeAttribute('dir');
    document.body.removeAttribute('data-locale');
    document.body.removeAttribute('data-direction');
  });

  it('applies the initial locale immediately', () => {
    const i18n = createI18n('ar');
    const binding = bindLocaleToDocument({ i18n });

    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.body.dataset['direction']).toBe('rtl');

    binding.dispose();
  });

  it('flips the document to LTR when the locale changes (the CI failure)', () => {
    const i18n = createI18n('ar');
    const binding = bindLocaleToDocument({ i18n });

    i18n.setLocale('en');

    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.body.dataset['locale']).toBe('en');
    expect(document.body.dataset['direction']).toBe('ltr');
    expect(binding.changes).toBe(1);

    binding.dispose();
  });

  it('flips back to RTL', () => {
    const i18n = createI18n('en');
    const binding = bindLocaleToDocument({ i18n });

    i18n.setLocale('ar');

    expect(document.documentElement.dir).toBe('rtl');
    expect(document.body.dataset['direction']).toBe('rtl');
    expect(binding.changes).toBe(1);

    binding.dispose();
  });

  it('persists through the callback and never throws if persistence fails', () => {
    const i18n = createI18n('ar');
    const onLocaleChanged = vi.fn(() => {
      throw new Error('storage disabled');
    });
    const binding = bindLocaleToDocument({ i18n, onLocaleChanged });

    expect(() => i18n.setLocale('en')).not.toThrow();
    expect(onLocaleChanged).toHaveBeenCalledWith('en');
    // The document must still be correct even though saving blew up.
    expect(document.documentElement.dir).toBe('ltr');

    binding.dispose();
  });

  it('stops syncing after dispose', () => {
    const i18n = createI18n('ar');
    const binding = bindLocaleToDocument({ i18n });
    binding.dispose();

    i18n.setLocale('en');

    expect(document.documentElement.dir).toBe('rtl');
    expect(binding.changes).toBe(0);
  });
});
