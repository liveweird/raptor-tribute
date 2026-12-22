import { defineConfig } from 'vitest/config';

// Vite dev server inside Docker on macOS needs polling for HMR to see
// host-side file changes reliably.
const polling = process.env.CHOKIDAR_USEPOLLING === '1';

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      '/ws': {
        target: process.env.VITE_RELAY_PROXY ?? 'ws://localhost:8080',
        ws: true,
      },
    },
    watch: polling ? { usePolling: true } : undefined,
  },
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.mjs'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'html'],
      // Floors, not targets: global is just below current coverage, and the
      // pure layers (sim/content/core) carry stricter floors so new code
      // there cannot quietly go untested. Presentation layers are covered
      // by the smoke test instead of line coverage.
      thresholds: {
        statements: 55,
        branches: 54,
        functions: 55,
        lines: 56,
        'src/sim/**/*.ts': { statements: 85, branches: 80, functions: 93, lines: 89 },
        'src/content/**/*.ts': { statements: 90, branches: 75, functions: 94, lines: 95 },
        'src/core/**/*.ts': { statements: 92, branches: 88, functions: 86, lines: 92 },
      },
    },
  },
});
