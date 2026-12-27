import { defineConfig, devices } from '@playwright/test';

// Mehrere Arbeitskopien testen gleichzeitig: jede mit eigenem E2E_PORT.
const APP = Number(process.env.E2E_PORT ?? 4310);
const HARNESS = APP + 1;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: process.env.CI ? 120_000 : 60_000,
  // Der Rechner rechnet oft nebenher; fünf Sekunden sind dann für eine Zeichnung zu knapp.
  // WebKit schafft auf GitHub nur etwa vier Bilder je Sekunde, Bewegungen dauern dort entsprechend länger.
  expect: { timeout: process.env.CI ? 40_000 : 10_000 },
  // Ein zweiter Versuch steht als „flaky“ im Bericht.
  retries: process.env.CI ? 1 : 0,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: process.env.CI ? 2 : 6,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'line',
  use: { trace: 'retain-on-first-failure', actionTimeout: 10_000 },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: process.env.E2E_LIVE ? [] : [
    { command: `pnpm exec vite build && pnpm exec vite preview --port ${APP} --strictPort --host 127.0.0.1`, url: `http://127.0.0.1:${APP}/`, timeout: 60_000 },
    { command: `pnpm exec vite build -c tests/harness/vite.config.ts && pnpm exec vite preview -c tests/harness/vite.config.ts --port ${HARNESS} --strictPort --host 127.0.0.1`, url: `http://127.0.0.1:${HARNESS}/bausteine.html`, timeout: 60_000 },
  ],
  metadata: { app: `http://127.0.0.1:${APP}`, harness: `http://127.0.0.1:${HARNESS}` },
});
