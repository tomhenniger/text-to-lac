import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { csp } from '../../vite.csp.ts';

const repo = resolve(import.meta.dirname, '../..');

/** Baut Prüfseite und Bausteinseite mit derselben Richtlinie wie die App. */
export default defineConfig({
  root: repo,
  base: '/',
  plugins: [react(), tailwindcss(), csp()],
  worker: { format: 'es' },
  build: { outDir: '.harness', emptyOutDir: true, rolldownOptions: { input: { harness: resolve(repo, 'tests/harness/index.html'), bausteine: resolve(repo, 'bausteine.html') } }, assetsInlineLimit: 0, target: ['chrome111', 'safari16.4', 'firefox115'] },
});
