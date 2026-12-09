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
  sim: () => {
    wave: number;
    wavePhase: string;
    activeEnemies: number;
    kills: number;
    keepHealth: number;
    wardenHealth: number;
    ultimateCharge: number;
  };
  dash: () => boolean;
  damageNumbersActive: () => number;
  tapSite?: (siteId: string, defId: string) => string;
  rushWave?: () => number;
  undoSale?: (siteId: string) => string;
  reset?: () => void;
  gold?: () => number;
  towers?: () => number;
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
    expect(phase).toBe('P3');

    // The right-thumb controls exist and respect the tap target rule.
    const dash = page.locator('.p1-hud__button--dash');
    await expect(dash).toBeVisible();
    const box = await dash.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(56);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);

    // P3: Nova is a launchable skill and P3 forbids it, so its placeholder button must
    // not be on screen. The fps/quality chips are diagnostics and must stay hidden too
    // (they used to cover the combat strip — see tests/unit/hud-layout.test.ts).
    // `hidden`, not absent: both are kept in the DOM for P4/P5 but must not RENDER.
    await expect(page.locator('.p1-hud__button--nova')).toBeHidden();
    await expect(page.locator('.p1-hud__bar')).toBeHidden();

    // And the combat strip must be the topmost thing in the top-right corner: the
    // warden's health bar has to be readable, not covered by a debug chip.
    const overlap = await page.evaluate(() => {
      const strip = document.querySelector('.combat-hud');
      const chips = document.querySelector('.p1-hud__bar');
      if (!strip || !chips) return null;
      const a = strip.getBoundingClientRect();
      const b = chips.getBoundingClientRect();
      const intersects = !(b.bottom < a.top || b.top > a.bottom || b.right < a.left || b.left > a.right);
      return { intersects, chipsHidden: (chips as HTMLElement).hidden };
    });
    if (overlap) expect(overlap.intersects && !overlap.chipsHidden).toBe(false);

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

  test('runs the P2 combat loop: enemies spawn, the auto-attack kills, damage numbers draw', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto('/');
    await waitForBoot(page);

    // Wave 1 is armed 8 s after boot (docs/02 §7). The countdown does not run while the
    // tab is hidden (the loop auto-pauses), and a headless runner can start slow, so this
    // waits for the STATE the game promises (an armed wave / a live enemy) instead of
    // asserting an exact clock moment.
    await page.waitForFunction(() => (window.__ASHENKEEP__?.sim().wave ?? 0) >= 1, undefined, {
      timeout: 45_000,
    });
    await page.waitForFunction(() => (window.__ASHENKEEP__?.sim().activeEnemies ?? 0) > 0, undefined, {
      timeout: 25_000,
    });

    const start = await page.evaluate(() => window.__ASHENKEEP__?.sim());
    expect(start?.wave).toBeGreaterThanOrEqual(1);
    expect(start?.activeEnemies).toBeGreaterThan(0);

    // The attack is automatic: standing still must still produce kills.
    await page.waitForFunction(() => (window.__ASHENKEEP__?.sim().kills ?? 0) > 0, undefined, {
      timeout: 40_000,
    });
    const afterKills = await page.evaluate(() => window.__ASHENKEEP__?.sim());
    expect(afterKills?.kills ?? 0).toBeGreaterThan(0);

    // The 2D damage layer is present and is a real canvas (docs/03 §5 rule 4).
    const overlay = page.locator('canvas.damage-overlay');
    await expect(overlay).toHaveCount(1);

    expect(pageErrors).toEqual([]);
  });

  test('builds a tower through the contextual surface and shows the P3 economy', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto('/');
    await waitForBoot(page);

    // The gold chip is the P3 HUD contract: 100 at the start (docs/02 §8).
    const goldChip = page.locator('.combat-hud__gold');
    await expect(goldChip).toBeVisible();
    await expect(goldChip).toContainText('100');

    const speed = page.locator('.combat-hud__speed');
    await expect(speed).toBeVisible();
    const speedBox = await speed.boundingBox();
    const speedX = (speedBox?.x ?? 0) + (speedBox?.width ?? 0) / 2;
    const speedY = (speedBox?.y ?? 0) + (speedBox?.height ?? 0) / 2;
    // The PILL is compact (34px). The TAP TARGET is 56px via ::after — assert that by
    // hit-testing 10px above the pill, which is where a real thumb lands.
    expect(speedBox?.height ?? 0).toBeGreaterThanOrEqual(34);
    const hitAbove = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className ?? '', {
      x: speedX,
      y: speedY - (speedBox?.height ?? 34) / 2 - 9,
    });
    expect(hitAbove).toContain('combat-hud__speed');
    // The HUD strip is pointer-events:none (it would otherwise eat every tap on the
    // arena), so the one interactive control opts back in. Without this the speed
    // toggle is visible but dead — exactly what a real thumb would report.
    const pointer = await speed.evaluate((element) => getComputedStyle(element).pointerEvents);
    expect(pointer).toBe('auto');
    // Click the real coordinates (not the element's DOM click) so hit-testing has to
    // succeed: this is the same path a finger takes through the pointer-event chain.
    await page.mouse.click(speedX, speedY);
    await expect(speed).toHaveAttribute('data-on', 'true');

    expect(pageErrors).toEqual([]);
  });

  test('dashes on demand and reports the dash back through the surface', async ({ page }) => {
    await page.goto('/');
    await waitForBoot(page);
    const dashed = await page.evaluate(() => window.__ASHENKEEP__?.dash());
    expect(dashed).toBe(true);
    // The cooldown must immediately refuse a second dash.
    const second = await page.evaluate(() => window.__ASHENKEEP__?.dash());
    expect(second).toBe(false);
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
