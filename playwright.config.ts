import { defineConfig, devices } from '@playwright/test';

const APP = 4310;
const HARNESS = 4311;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: process.env.CI ? 120_000 : 60_000,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: process.env.CI ? 2 : 6,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'line',
  use: { trace: 'retain-on-failure', actionTimeout: 10_000 },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: [
    { command: `pnpm exec vite build && pnpm exec vite preview --port ${APP} --strictPort --host 127.0.0.1`, url: `http://127.0.0.1:${APP}/`, timeout: 60_000 },
    { command: `pnpm exec vite build -c tests/harness/vite.config.ts && pnpm exec vite preview -c tests/harness/vite.config.ts --port ${HARNESS} --strictPort --host 127.0.0.1`, url: `http://127.0.0.1:${HARNESS}/bausteine.html`, timeout: 60_000 },
  ],
  metadata: { app: `http://127.0.0.1:${APP}`, harness: `http://127.0.0.1:${HARNESS}` },
});
