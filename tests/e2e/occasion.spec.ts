import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { accessible, open, type Settings, settled } from './helpers.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const start = async (page: Page, kind = '', settings: Settings = {}): Promise<void> => {
  await open(page, settings);
  await page.getByRole('button', { name: /Brief, Karte, Etiketten|Letters, cards, labels/ }).click();
  await settled(page);
  if (kind) await page.getByRole('radio', { name: kind, exact: true }).click();
};
const foot = (page: Page) => page.locator('.text-foot');
const area = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
/** Klick auf eine Stelle des Blatts, als Anteil von Breite und Höhe. */
const tapSheet = async (page: Page, x: number, y: number): Promise<void> => {
  const b = (await page.locator('.ui-sheet').boundingBox())!;
  await page.mouse.click(b.x + b.width * x, b.y + b.height * y);
};
const exportable = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Für Bambu Suite ausgeben' }).click();
  await settled(page);
  await expect(page.getByRole('button', { name: 'Datei sichern' })).toBeEnabled();
};

test('Brief: Klick aufs Blatt führt ins Feld, das Datum steht schon da, Rückgängig und Neuladen halten', async ({ page }) => {
  await start(page);
  await expect(area(page, 'Datum')).not.toHaveValue('');
  await tapSheet(page, 0.25, 0.27);
  await expect(area(page, 'Empfänger')).toBeFocused();
  await page.keyboard.type('Sevim Öztürk\nLindenstraße 14');
  await tapSheet(page, 0.5, 0.6);
  await expect(area(page, 'Text')).toBeFocused();
  await page.keyboard.type('Danke!');
  await expect(foot(page)).toContainText('Blatt quer auflegen');
  await expect(foot(page)).toContainText('etwa');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(area(page, 'Text')).toHaveValue('');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(area(page, 'Text')).toHaveValue('Danke!');
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(area(page, 'Text')).toHaveValue('Danke!');
  await expect(area(page, 'Empfänger')).toHaveValue('Sevim Öztürk\nLindenstraße 14');
  await exportable(page);
});

test('Wechsel der Sorte: Gleiche Felder ziehen um, der Rest kommt auf dem Rückweg wieder', async ({ page }) => {
  await start(page);
  await area(page, 'Empfänger').fill('Käthe Brandt\nAhornweg 7');
  await area(page, 'Betreff').fill('Ableger');
  await page.getByRole('radio', { name: 'Umschlag', exact: true }).click();
  await expect(area(page, 'Empfänger')).toHaveValue('Käthe Brandt\nAhornweg 7');
  await expect(area(page, 'Betreff')).toHaveCount(0);
  await page.getByRole('button', { name: /^Papier:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Nr. 10 (USA)' }).click();
  await expect(area(page, 'Empfänger')).toHaveValue('Käthe Brandt\nAhornweg 7');
  await page.getByRole('radio', { name: 'Brief', exact: true }).click();
  await expect(area(page, 'Betreff')).toHaveValue('Ableger');
  await page.getByRole('radio', { name: 'Postkarte', exact: true }).click();
  await area(page, 'Text').fill('Liebe Käthe, heute blauer Himmel.');
  await exportable(page);
});

test('Klappkarte: außen und innen sind zwei Durchgänge, beide bleiben erhalten', async ({ page }) => {
  await start(page, 'Klappkarte');
  await area(page, 'Vorderseite').fill('Frohes Fest');
  await page.getByRole('radio', { name: 'Innen', exact: true }).click();
  await expect(area(page, 'Vorderseite')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Für Bambu Suite ausgeben' })).toBeDisabled();
  await area(page, 'Text').fill('Liebe Oma,\nalles Gute!');
  await page.getByRole('radio', { name: 'Außen', exact: true }).click();
  await expect(area(page, 'Vorderseite')).toHaveValue('Frohes Fest');
  await page.getByRole('radio', { name: 'Innen', exact: true }).click();
  await expect(area(page, 'Text')).toHaveValue('Liebe Oma,\nalles Gute!');
  await exportable(page);
});

test('Etiketten: Tipp auf das erste freie Etikett, dort geht es los', async ({ page }) => {
  await start(page, 'Etiketten');
  const list = area(page, 'Eins je Zeile');
  await tapSheet(page, 0.5, 0.19);
  await expect(list).toBeFocused();
  await page.keyboard.type('Rosmarin\nThymian\n\nMinze');
  await expect(list).toHaveValue('Rosmarin\nThymian\n\nMinze');
  await page.waitForTimeout(1200);
  await page.getByRole('radio', { name: 'Pro' }).click();
  await expect(page.locator('.ui-pro')).toBeVisible();
  await settled(page);
  await expect(page.getByText('Rosmarin').first()).toBeVisible();
  await page.getByRole('radio', { name: 'Einfach' }).click();
  await settled(page);
  await expect(list).toHaveValue('Rosmarin\nThymian\n\nMinze');
  // Ein Tipp auf ein beschriftetes Etikett markiert seine Zeile.
  await tapSheet(page, 0.8, 0.19);
  expect(await list.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('Thymian');
  await list.fill(Array.from({ length: 30 }, (_, i) => `Nr. ${i + 1}`).join('\n'));
  await expect(page.getByText(/passen ab hier nicht/)).toBeVisible();
});

test('Schrift und Stift gelten für alle Felder und auch für die noch leeren', async ({ page }) => {
  await start(page, 'Umschlag');
  await area(page, 'Absender').fill('Jonas');
  await page.getByRole('button', { name: /^Schrift:/ }).click();
  await page.getByRole('menuitemradio', { name: 'Schreibschrift', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Schrift:/ })).toContainText('Schreibschrift');
  await page.getByRole('button', { name: 'Stift: Blau 0,5' }).click();
  await page.getByRole('button', { name: 'Rot' }).first().click();
  await page.keyboard.press('Escape');
  await area(page, 'Empfänger').fill('Käthe');
  await expect(page.getByRole('button', { name: 'Stift: Rot 0,5' })).toBeVisible();
  await expect(foot(page)).toContainText('Ein Stift');
});

test.describe('Englisch', () => {
  test.use({ locale: 'en-US' });
  test('beginnt mit US Letter und Umschlag Nr. 10', async ({ page }) => {
    await start(page, '', { lang: 'en' });
    await expect(page.getByRole('button', { name: /^Paper:/ })).toContainText('US Letter');
    await expect(area(page, 'Date')).toHaveValue(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
    await page.getByRole('radio', { name: 'Envelope', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Paper:/ })).toContainText('No. 10');
  });
});

for (const theme of ['hell', 'dunkel'] as const)
  test(`Anlässe ohne Barrieren, ${theme}`, async ({ page }) => {
    await start(page, '', { theme });
    await expect(foot(page)).toContainText('etwa');
    await accessible(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('radio', { name: 'Klappkarte', exact: true }).click();
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
