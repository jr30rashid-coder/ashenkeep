/**
 * E2E smoke: the production build boots, renders the P1 arena, exposes its debug
 * surface, moves the warden and switches language direction. Runs against
 * `npm run preview` (see playwright.config.ts).
 *
 * NOTE: browser binaries cannot be downloaded in the agent sandbox; this suite is
 * executed on GitHub Actions CI only (reported as "not run locally").
 */
import { expect, test, type Page } from '@playwright/test';

interface AshenkeepSurface {
  phase: string;
  warden: () => { x: number; z: number };
  setQuality: (level: 0 | 1 | 2 | 3) => void;
  i18n: { setLocale: (locale: string) => void; locale: string };
  quality: number;
}

declare global {
  interface Window {
    __ASHENKEEP__?: AshenkeepSurface;
  }
}

async function waitForBoot(page: Page): Promise<void> {
  await page.waitForFunction(() => '__ASHENKEEP__' in window, undefined, { timeout: 30_000 });
  await expect(page.locator('.loading-screen')).toHaveClass(/is-hidden/, { timeout: 30_000 });
}

test.describe('ASHENKEEP P1 boot', () => {
  test('renders the arena and exposes the P1 surface', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    const canvas = page.locator('#render-canvas');
    await expect(canvas).toBeVisible();

    const hasWebgl2 = await canvas.evaluate((element) => {
      const gl = (element as HTMLCanvasElement).getContext('webgl2');
      return gl !== null;
    });
    expect(hasWebgl2).toBe(true);

    await waitForBoot(page);
    const phase = await page.evaluate(() => window.__ASHENKEEP__?.phase);
    expect(phase).toBe('P1');

    // The right-thumb controls exist and respect the tap target rule.
    const dash = page.locator('.p1-hud__button--dash');
    await expect(dash).toBeVisible();
    const box = await dash.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(56);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('moves the warden with the keyboard', async ({ page }) => {
    await page.goto('/');
    await waitForBoot(page);

    const before = await page.evaluate(() => window.__ASHENKEEP__?.warden());
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(450);
    await page.keyboard.up('KeyW');
    const after = await page.evaluate(() => window.__ASHENKEEP__?.warden());

    expect(before && after).toBeTruthy();
    const moved = Math.hypot((after?.x ?? 0) - (before?.x ?? 0), (after?.z ?? 0) - (before?.z ?? 0));
    // Screen-up must translate into a real world displacement.
    expect(moved).toBeGreaterThan(0.5);
  });

  test('applies RTL by default and LTR for English', async ({ page }) => {
    await page.goto('/');
    await waitForBoot(page);

    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');

    // Switch through the real runtime, then verify BOTH the runtime and the DOM:
    // a locale change that does not reach the document is the exact P1 regression.
    const switched = await page.evaluate(() => {
      window.__ASHENKEEP__?.i18n.setLocale('en');
      return {
        locale: window.__ASHENKEEP__?.i18n.locale,
        dir: document.documentElement.dir,
        lang: document.documentElement.lang,
        dataDirection: document.body.dataset['direction'],
      };
    });
    expect(switched.locale).toBe('en');
    expect(switched.dir).toBe('ltr');
    expect(switched.lang).toBe('en');
    expect(switched.dataDirection).toBe('ltr');

    await expect(page.locator('body')).toHaveAttribute('data-direction', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('?debug reveals the overlay with the quality switch', async ({ page }) => {
    await page.goto('/?debug');
    await waitForBoot(page);
    await expect(page.locator('.debug-overlay')).toBeVisible();
    await expect(page.locator('.debug-overlay__quality-button')).toHaveCount(4);
  });

  test('?stress=1 boots without errors', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto('/?stress=1');
    await waitForBoot(page);
    expect(pageErrors).toEqual([]);
  });
});
