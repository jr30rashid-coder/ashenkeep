import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/sim/**/*.test.ts'],
    // E2E lives in tests/e2e and is driven by Playwright, not Vitest.
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**'],
    environment: 'node',
    globals: false,
    reporters: ['default'],
    coverage: {
      enabled: false,
    },
  },
});
