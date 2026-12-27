import type { Page } from '@playwright/test';
import { v1Font, v1Layout } from '../support/v1-data.ts';
import { APP, expect, test } from './fixtures.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

/** Ein Browser, der Version 1 schon kennt. */
const withV1 = (page: Page): Promise<unknown> =>
  page.addInitScript(([font, layout]) => {
    if (localStorage.getItem('hw_fonts')) return;
    localStorage.setItem('hw_fonts', JSON.stringify({ hw_meine_schrift: font }));
    localStorage.setItem('ttl_studio_layout', JSON.stringify(layout));
  }, [v1Font, v1Layout] as const);

test('Alte Studio-Adresse mit Schrift: v1-Daten kommen mit, ein neues Blatt in dieser Schrift, das alte bleibt', async ({ page }) => {
  await withV1(page);
  await page.goto(`${APP}/app/studio.html?font=hw_meine_schrift`);
  const field = page.getByLabel('Dein Text');
  await expect(field).toHaveValue('');
  await expect(page.getByText(/Version 1|übernommen/).first()).toBeVisible();
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ ansicht: 'text' });
  await expect(page.getByRole('radio', { name: /Meine Schrift/ })).toBeChecked();
  await field.fill('aa');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.start-doc')).toHaveCount(2);
  await expect(page.locator('.start-doc', { hasText: 'Karte' })).toBeVisible();
  expect(await page.evaluate(() => [localStorage.getItem('hw_fonts') !== null, localStorage.getItem('ttl_studio_layout') !== null])).toEqual([true, true]);
  // Ein zweiter Besuch übernimmt nichts doppelt
  await page.waitForTimeout(1200);
  await page.goto(`${APP}/app/index.html`);
  await expect(page.locator('.start-doc')).toHaveCount(2);
});

test('Ohne Schrift in der Adresse öffnet sich das alte Layout aus dem Studio', async ({ page }) => {
  await withV1(page);
  await page.goto(`${APP}/app/studio.html`);
  await page.locator('.start-doc', { hasText: 'Karte' }).click();
  await expect(page.getByRole('button', { name: 'Karte', exact: true })).toBeVisible();
});
