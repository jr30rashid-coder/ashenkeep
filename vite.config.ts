import { defineConfig } from 'vite';

/**
 * Base is kept relative by default so the same build works from a sub-path
 * (GitHub Pages and similar) without a rebuild. Override with VITE_BASE when a
 * platform adapter needs an absolute origin. No publish workflow exists yet:
 * publishing is an owner-approved step (docs/01 §5, P8/P9).
 */
const base = process.env['VITE_BASE'] ?? './';

export default defineConfig({
  base,
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      output: {
        // Babylon is isolated in its own chunk so loading and cache behaviour are
        // predictable and the size budget in tools/size-report.mjs is meaningful.
        manualChunks(id: string): string | undefined {
          if (id.includes('node_modules/@babylonjs/core')) return 'babylon';
          if (id.includes('node_modules')) return 'vendor';
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    // Sandbox/preview hosts are proxied under *.e2b.app; allow them explicitly.
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
