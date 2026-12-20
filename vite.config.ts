import { defineConfig } from 'vitest/config';

// Vite dev server inside Docker on macOS needs polling for HMR to see
// host-side file changes reliably.
const polling = process.env.CHOKIDAR_USEPOLLING === '1';

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    watch: polling ? { usePolling: true } : undefined,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'html'],
      thresholds: {
        statements: 46,
        branches: 49,
        functions: 46,
        lines: 47,
      },
    },
  },
});
