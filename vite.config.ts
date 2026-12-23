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
    ...(polling ? { watch: { usePolling: true } } : {}),
  },
  build: {
    // Keep the engine in its own chunk: the app code changes often, the
    // three.js bundle rarely does, so the two can be cached independently.
    // The vendor chunk itself is ~600 kB — the size of three.js, not bloat —
    // hence the raised warning limit for it.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules\/three/ }],
        },
      },
    },
    chunkSizeWarningLimit: 1000,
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
      // there cannot quietly go untested. UI is exercised under jsdom;
      // audio's WebAudio paths are covered by the smoke test instead.
      thresholds: {
        statements: 65,
        branches: 60,
        functions: 70,
        lines: 66,
        'src/sim/**/*.ts': { statements: 85, branches: 80, functions: 93, lines: 89 },
        'src/content/**/*.ts': { statements: 90, branches: 75, functions: 94, lines: 95 },
        'src/core/**/*.ts': { statements: 92, branches: 88, functions: 86, lines: 92 },
        'src/ui/**/*.ts': { statements: 85, branches: 65, functions: 85, lines: 85 },
      },
    },
  },
});
