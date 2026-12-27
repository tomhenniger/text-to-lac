import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { csp } from './vite.csp.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), csp()],
  worker: { format: 'es' },
  build: {
    target: ['chrome111', 'safari16.4', 'firefox115'],
    // Eingebettete data:-Skripte und -Worker würden an der CSP scheitern.
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: { landing: resolve(import.meta.dirname, 'index.html'), app: resolve(import.meta.dirname, 'app/index.html') },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    testTimeout: process.env.CI ? 120_000 : 60_000,
    hookTimeout: process.env.CI ? 120_000 : 60_000,
  },
});
