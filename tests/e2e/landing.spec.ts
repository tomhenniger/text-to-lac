import type { Page } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { APP, expect, test } from './fixtures.ts';
import { accessible as axe, settled } from './helpers.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const field = (page: Page) => page.getByRole('textbox', { name: /Dein Text|Your text/ });
const strokes = (page: Page): Promise<string[]> => page.locator('.land-sheet g.ui-line path').evaluateAll((l) => l.map((p) => p.getAttribute('d')!));
/** Wie viele Striche ganz dastehen. */
const written = (page: Page): Promise<boolean> => page.locator('.land-sheet g.ui-line path').evaluateAll((l) => l.length > 0 && l.every((p) => (p as SVGPathElement).style.strokeDashoffset !== '' && Number.parseFloat((p as SVGPathElement).style.strokeDashoffset) === 0));

test('Bühne: schreibt von selbst, folgt dem Tippen und lässt stehen, was schon da ist', async ({ page }) => {
  await page.goto(APP);
  await expect.poll(() => written(page), { timeout: 15_000 }).toBe(true);
  const before = await strokes(page);
  expect(before.length).toBeGreaterThan(10);
  await field(page).fill('Hallo');
  await expect.poll(() => written(page)).toBe(true);
  const hello = await strokes(page);
  await field(page).pressSequentially('!');
  await expect.poll(async () => (await strokes(page)).length).toBeGreaterThan(hello.length);
  // Andere Schrift, andere Striche
  await page.getByRole('combobox', { name: 'Schrift' }).or(page.getByRole('button', { name: /^Schrift/ })).click();
  await page.getByRole('option', { name: 'Zügig' }).or(page.getByRole('menuitemradio', { name: 'Zügig' })).click();
  await expect.poll(async () => (await strokes(page))[0]).not.toBe(hello[0]);
  await field(page).fill('Hallo 漢');
  await expect(page.getByRole('status')).toContainText('漢');
  await field(page).fill('');
  await expect.poll(async () => (await strokes(page)).length).toBe(0);
});

test('Damit weitermachen: Text und Schrift kommen in der App an, auch im Pro-Modus und nach Neuladen nur einmal', async ({ page }) => {
  await page.goto(APP);
  await field(page).fill('Für Öztürks,\nviel Glück & Spaß!');
  await expect.poll(() => written(page), { timeout: 15_000 }).toBe(true);
  const sent: string[] = [];
  page.on('request', (r) => sent.push(r.url()));
  await page.getByRole('link', { name: 'Damit weitermachen' }).click();
  await expect(page.getByLabel('Dein Text')).toHaveValue('Für Öztürks,\nviel Glück & Spaß!');
  expect(sent.join()).not.toContain('zt%C3%BCrk');
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.getByRole('radio', { name: 'Schwungvoll', exact: true })).toBeChecked();
  await settled(page);
  await page.waitForTimeout(1200);
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(page.getByLabel('Dein Text')).toHaveValue('Für Öztürks,\nviel Glück & Spaß!');
  await page.getByRole('button', { name: 'Start' }).click();
  await settled(page);
  await expect(page.locator('.start-doc')).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  // Noch einmal von der Startseite: ein zweites Blatt, das erste bleibt
  await page.evaluate(() => localStorage.setItem('handschrift-bedienung', JSON.stringify({ mode: 'pro' })));
  await page.goto(`${APP}/app/?ansicht=text#text=Zweites`);
  await expect(page.locator('.ui-screen[data-mode="pro"][data-state="in"]')).toBeVisible();
  await expect(page.getByText('Zweites', { exact: true }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
});

test('Sprache und Thema: sofort umgestellt, Titel und Beschreibung auch, und die App übernimmt es', async ({ page }) => {
  await page.goto(APP);
  await expect(page).toHaveTitle(/mit echtem Stift aufs Papier/);
  await page.getByRole('button', { name: 'Sprache wählen' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Text and drawings');
  await expect(page).toHaveTitle(/with a real pen/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /pen holder/);
  await expect(field(page)).toHaveValue(/Write something here/);
  await page.getByRole('button', { name: 'Dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dunkel');
  await page.getByRole('link', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('What would you like');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dunkel');
});

test('Weniger Bewegung: Der Text steht sofort da, der Stift ruht am Rand', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(APP);
  await expect.poll(() => written(page)).toBe(true);
  const at = () => page.locator('.land-moves').last().getAttribute('style');
  const first = await at();
  await field(page).fill('Ganz ruhig');
  await expect.poll(() => written(page)).toBe(true);
  expect(await at()).toBe(first);
});

test('Jeder Weg führt in die App', async ({ page }) => {
  for (const [name, view] of [['Handschrift erfassen', 'erfassen'], ['Zeichnung nachzeichnen', 'nachzeichnen'], ['Modell zeichnen', 'werkzeuge'], ['Text schreiben', 'text']] as const) {
    await page.goto(APP);
    await page.getByRole('link', { name }).click();
    await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('ansicht')).toBe(view);
  }
  await expect(page.getByLabel('Dein Text')).toHaveValue('');
});

test('Startseite bleibt klein: Beispielbilder kommen erst beim Hinscrollen', async ({ page }) => {
  const parts: Promise<number>[] = [];
  const late: string[] = [];
  page.on('response', (r) => {
    const { pathname } = new URL(r.url());
    if (/\.(js|css)$/.test(pathname)) parts.push(r.body().then((b) => gzipSync(b).length));
    if (/art/.test(pathname)) late.push(pathname);
  });
  await page.goto(APP);
  await expect(field(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(late).toEqual([]);
  const size = (await Promise.all(parts)).reduce((a, b) => a + b, 0);
  expect(size).toBeLessThan(190_000);
  await page.locator('#brauchst').scrollIntoViewIfNeeded();
  await expect.poll(() => late.length).toBeGreaterThan(0);
  await page.getByRole('img', { name: /Teekanne/ }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('img', { name: /Teekanne/ }).locator('canvas')).toBeVisible();
});

for (const [name, viewport] of [['Telefon', { width: 390, height: 844 }], ['iPad', { width: 820, height: 1180 }], ['Schreibtisch', { width: 1440, height: 900 }]] as const)
  for (const [lang, theme] of [['de', 'dunkel'], ['en', 'hell']] as const)
    test(`Barrierefrei auf ${name}, ${lang}, ${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((s) => localStorage.setItem('handschrift-bedienung', s), JSON.stringify({ lang, theme }));
      await page.goto(APP);
      await expect.poll(() => written(page), { timeout: 15_000 }).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.locator('.land-in').first().waitFor();
      await axe(page);
    });
