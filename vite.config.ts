import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { csp } from './vite.csp.ts';

/** Der Entwicklungsserver liefert JSON als Modul aus; mit `{ type: 'json' }` lehnt der Browser es ab. */
const devJson = (): Plugin => ({
  name: 'handschrift-dev-json',
  apply: 'serve',
  enforce: 'pre',
  transform: { filter: { code: "with: { type: 'json' }" }, handler: (code) => ({ code: code.replaceAll(", { with: { type: 'json' } }", ''), map: null }) },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), csp(), devJson()],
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
