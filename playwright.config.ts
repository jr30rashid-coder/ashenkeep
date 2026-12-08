import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke/E2E configuration only. Browser binaries are downloaded by Playwright on
 * CI (see .github/workflows/ci.yml); in the local sandbox that download host is
 * blocked, so this suite is expected to be "not run locally" and reported as such.
 */
const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  // CI runners are noisy and the loop is frame-driven; two retries keep a single
  // slow timer from failing the build while still surfacing real breakage.
  retries: process.env['CI'] ? 2 : 0,
  expect: { timeout: 15_000 },
  // The `github` reporter turns every failure into a check-run annotation, which is
  // the only failure channel readable from an agent sandbox (CI logs/artifacts live
  // on a blocked blob host). Keep `list` for human-readable console output.
  reporter: process.env['CI'] ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run preview',
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env['CI'],
    timeout: 60_000,
  },
});
