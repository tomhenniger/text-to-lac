import { defineConfig } from 'vite';
import { csp } from '../../vite.csp.ts';

/** Baut die Prüfseite mit derselben Richtlinie wie die App. */
export default defineConfig({
  root: import.meta.dirname,
  base: '/',
  publicDir: false,
  plugins: [csp()],
  worker: { format: 'es' },
  build: { outDir: '../../.harness', emptyOutDir: true, assetsInlineLimit: 0, target: ['chrome111', 'safari16.4', 'firefox115'] },
});
