/**
 * E2E smoke: the production build boots, renders, exposes its debug surface and
 * switches language direction. Runs against `npm run preview` (see playwright.config).
 *
 * NOTE: browser binaries cannot be downloaded in the agent sandbox; this suite is
 * executed on GitHub Actions CI only (reported as "not run locally").
 */
import { expect, test } from '@playwright/test';

test.describe('ASHENKEEP boot', () => {
  test('renders the scene and exposes the P0 surface', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const canvas = page.locator('#render-canvas');
    await expect(canvas).toBeVisible();

    // WebGL2 context actually created.
    const hasWebgl2 = await canvas.evaluate((element) => {
      const gl = (element as HTMLCanvasElement).getContext('webgl2');
      return gl !== null;
    });
    expect(hasWebgl2).toBe(true);

    // Boot completed and hung the read-only surface.
    await page.waitForFunction(() => '__ASHENKEEP__' in window, undefined, { timeout: 20_000 });

    const surface = await page.evaluate(() => {
      const target = (window as unknown as Record<string, unknown>)['__ASHENKEEP__'];
      return target && typeof target === 'object' ? (target as Record<string, unknown>) : null;
    });
    expect(surface).not.toBeNull();
    expect(surface?.['phase']).toBe('P0');

    // Loading screen hides after boot.
    await expect(page.locator('.loading-screen')).toHaveClass(/is-hidden/, { timeout: 20_000 });
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('applies RTL by default and LTR for English', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => '__ASHENKEEP__' in window, undefined, { timeout: 20_000 });

    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');

    await page.evaluate(() => {
      const i18n = (
        (window as unknown as Record<string, unknown>)['__ASHENKEEP__'] as {
          i18n: { setLocale(l: string): void };
        }
      ).i18n;
      i18n.setLocale('en');
    });
    await expect(page.locator('body')).toHaveAttribute('data-direction', 'ltr');
  });

  test('?debug reveals the overlay', async ({ page }) => {
    await page.goto('/?debug');
    await page.waitForFunction(() => '__ASHENKEEP__' in window, undefined, { timeout: 20_000 });
    await expect(page.locator('.debug-overlay')).toBeVisible();
  });
});
