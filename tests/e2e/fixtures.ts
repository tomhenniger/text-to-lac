import { expect, type Page, test as base } from '@playwright/test';
import type { Harness } from '../harness/main.ts';

declare global {
  interface Window {
    hs: Harness;
  }
}
const PORT = Number(process.env.E2E_PORT ?? 4310);
/** Nach dem Ausrollen: `E2E_LIVE=https://handschrift.art pnpm e2e v1 landing pages export`. */
const LIVE = process.env.E2E_LIVE;
export const APP = LIVE ?? `http://127.0.0.1:${PORT}`;
export const HARNESS = `http://127.0.0.1:${PORT + 1}/tests/harness/`;
export const BAUSTEINE = `http://127.0.0.1:${PORT + 1}/bausteine.html`;

/** Jeder Test scheitert an Konsolenfehlern, CSP-Verstößen, unbehandelten Fehlern und fehlenden Dateien. */
export const test = base.extend<{ page: Page; allow: RegExp[] }>({
  // eslint-disable-next-line no-empty-pattern
  allow: async ({}, use) => use([]),
  page: async ({ page, allow }, use) => {
    const problems: string[] = [];
    const note = (s: string): void => {
      if (!allow.some((r) => r.test(s))) problems.push(s);
    };
    page.on('console', (m) => m.type() === 'error' && note(`Konsole: ${m.text()}`));
    page.on('pageerror', (e) => note(`Fehler: ${e.message}`));
    page.on('response', (r) => r.status() >= 400 && note(`${r.status()}: ${r.url()}`));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP: ${e.violatedDirective} ${e.blockedURI}`)));
    // Prüfungen zählen nicht als Besuch.
    if (LIVE) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

export async function openHarness(page: Page): Promise<void> {
  await page.goto(HARNESS);
  await page.waitForFunction(() => 'hs' in window);
}
