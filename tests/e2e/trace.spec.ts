import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures.ts';
import { accessible, open, type Settings, settled } from './helpers.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const HOUSE = fileURLToPath(new URL('../../src/ui/foto-haus.jpg', import.meta.url));
type File = string | { name: string; mimeType: string; buffer: Buffer };
const pick = async (page: Page, file: File = HOUSE): Promise<void> => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^(Bild wählen|Choose a picture)$/ }).click();
  await (await chooser).setFiles(file);
};
const begin = async (page: Page, settings: Settings = {}): Promise<void> => {
  await open(page, settings);
  await page.getByRole('button', { name: /Zeichnung nachzeichnen|Trace a drawing/ }).click();
  await settled(page);
};
const corners = async (page: Page, settings: Settings = {}): Promise<void> => {
  await begin(page, settings);
  await pick(page);
  await expect(page.getByRole('heading', { name: /auf den Ecken|on the corners/ })).toBeVisible();
};
const lines = async (page: Page, settings: Settings = {}): Promise<void> => {
  await corners(page, settings);
  await page.getByRole('button', { name: /^(Linien erkennen|Find the lines)$/ }).click();
  await expect(page.getByRole('slider', { name: /Trennlinie|Divider/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Linien übernehmen|Use these lines/ })).toBeEnabled();
};
const strokes = async (page: Page): Promise<number> => Number(/(\d+) Strich/.exec(await page.locator('.trace-pens').innerText())?.[1]);
/** Mitte eines Eckpunkts als Anteil des Bilds. */
const cornerAt = async (page: Page, name: string): Promise<[number, number]> => {
  const [dot, img] = [(await page.getByRole('button', { name }).boundingBox())!, (await page.locator('.ui-corners').boundingBox())!];
  return [(dot.x + dot.width / 2 - img.x) / img.width, (dot.y + dot.height / 2 - img.y) / img.height];
};

test('Vom Foto bis zur Datei: Blatt gefunden, Linien, Farben auf zwei Stifte, Ausgeben', async ({ page }) => {
  await corners(page);
  await expect(page.getByText('Das Blatt wurde erkannt.')).toBeVisible();
  await expect(page.getByText(/foto-haus.*960 × 720 Pixel/)).toBeVisible();
  // Auch die Ecke im Schatten unter dem Bleistift.
  const [x, y] = await cornerAt(page, 'Ecke unten rechts');
  expect(Math.hypot(x - 0.937, y - 0.905)).toBeLessThan(0.02);
  await page.getByRole('button', { name: 'Linien erkennen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Linien übernehmen' })).toBeEnabled({ timeout: 30_000 });
  expect(await strokes(page)).toBeGreaterThan(100);
  await expect(page.getByText(/m Stiftweg, etwa/)).toBeVisible();
  await page.getByRole('switch', { name: 'Farben auf Stifte aufteilen' }).click();
  await expect(page.locator('.trace-pens li')).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator('.trace-pens')).toContainText('Rot');
  await page.getByRole('button', { name: 'Linien übernehmen' }).click();
  await settled(page);
  await expect(page.getByRole('button', { name: 'Datei sichern' })).toBeEnabled({ timeout: 20_000 });
});

test('Regler wirken, lassen sich zurücknehmen und bleiben nach dem Neuladen', async ({ page }) => {
  await lines(page);
  const before = await strokes(page);
  const speck = page.getByRole('slider', { name: 'Kleine Flecken weglassen' });
  await speck.focus();
  await page.keyboard.press('End');
  await expect.poll(() => strokes(page), { timeout: 20_000 }).toBeLessThan(before);
  await page.getByRole('button', { name: /^Widerrufen/ }).click();
  await expect.poll(() => strokes(page), { timeout: 20_000 }).toBe(before);
  // Ansichten und der Vergleich mit der Tastatur
  const grip = page.getByRole('slider', { name: /Trennlinie/ });
  await grip.focus();
  await page.keyboard.press('ArrowRight');
  await expect(grip).toHaveAttribute('aria-valuenow', '48');
  await page.getByRole('radio', { name: 'Nur Linien' }).click();
  await expect(grip).toHaveCount(0);
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Passen die Linien?' })).toBeVisible();
  await expect.poll(() => strokes(page), { timeout: 20_000 }).toBe(before);
});

test('Ecken: Jede lässt sich sofort ziehen, die Lupe ist ab dem Drücken da und bleibt', async ({ page }) => {
  await corners(page);
  const loupe = page.locator('.ui-loupe');
  for (const name of ['Ecke oben links', 'Ecke oben rechts', 'Ecke unten rechts', 'Ecke unten links', 'Ecke oben links']) {
    const before = await cornerAt(page, name);
    const b = (await page.getByRole('button', { name }).boundingBox())!;
    await page.mouse.move(b.x + 22, b.y + 22);
    await page.mouse.down();
    await expect(loupe, name).toBeVisible();
    await page.mouse.move(b.x + 42, b.y + 12, { steps: 4 });
    await expect(loupe, name).toBeVisible();
    await page.mouse.up();
    await expect(loupe, name).toHaveCount(0);
    expect(await cornerAt(page, name), name).not.toEqual(before);
  }
});

test('Ecken: ziehen, Tastatur, drehen, ganzes Bild, neu erkennen; die Größe bestimmt das Papier', async ({ page }) => {
  await corners(page);
  const start = await cornerAt(page, 'Ecke oben links');
  const dot = page.getByRole('button', { name: 'Ecke oben links' });
  const b = (await dot.boundingBox())!;
  await page.mouse.move(b.x + 22, b.y + 22);
  await page.mouse.down();
  await page.mouse.move(b.x + 82, b.y + 62, { steps: 5 });
  await expect(page.locator('.ui-loupe')).toBeVisible();
  await page.mouse.up();
  const moved = await cornerAt(page, 'Ecke oben links');
  expect(moved[0]).toBeGreaterThan(start[0] + 0.03);
  await page.getByRole('button', { name: 'Ecken neu erkennen' }).click();
  await expect.poll(async () => Math.abs((await cornerAt(page, 'Ecke oben links'))[0] - start[0])).toBeLessThan(0.005);
  const box = (await page.locator('.ui-corners').boundingBox())!;
  await page.getByRole('button', { name: 'Um 90 Grad drehen' }).click();
  await expect.poll(async () => { const r = (await page.locator('.ui-corners').boundingBox())!; return r.height > r.width; }).toBe(true);
  expect(box.width).toBeGreaterThan(box.height);
  // Nach dem Drehen ist die frühere Ecke unten links die obere linke.
  expect((await cornerAt(page, 'Ecke oben links'))[1]).toBeLessThan(0.3);
  await page.getByRole('button', { name: 'Ganzes Bild verwenden' }).click();
  await expect.poll(async () => (await cornerAt(page, 'Ecke oben links'))[0]).toBeLessThan(0.005);
  await page.getByRole('button', { name: /^Größe des Originals/ }).click();
  await page.getByRole('menuitemradio', { name: 'A5' }).click();
  await page.getByRole('button', { name: 'Linien erkennen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Passen die Linien?' })).toBeVisible();
  // Zurück über die Schritte: Größe und Drehung sind noch da.
  await page.getByRole('button', { name: 'Blatt ausrichten' }).click();
  await expect(page.getByRole('button', { name: 'Größe des Originals: A5' })).toBeVisible();
  await expect.poll(async () => { const r = (await page.locator('.ui-corners').boundingBox())!; return r.height > r.width; }).toBe(true);
});

test('Einfach, Pro und zurück: dieselbe Zeichnung, dieselbe Ansicht', async ({ page }) => {
  await lines(page);
  const before = await strokes(page);
  await page.getByRole('button', { name: 'Einzelne Striche bearbeiten' }).click();
  await expect(page.locator('.ui-pro')).toBeVisible();
  await settled(page);
  await page.getByRole('radio', { name: 'Einfach' }).click();
  await expect(page.getByRole('heading', { name: 'Passen die Linien?' })).toBeVisible();
  await expect.poll(() => strokes(page)).toBe(before);
});

test('Kein Blatt, keine Linien, kaputtes Bild: jeder Fall sagt, was hilft', async ({ page }) => {
  await begin(page);
  await pick(page, { name: 'kaputt.png', mimeType: 'image/png', buffer: Buffer.from('kein Bild') });
  await expect(page.getByRole('alert')).toContainText('Das Bild ließ sich nicht öffnen');
  const blank = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 });
    const x = c.getContext('2d')!;
    x.fillStyle = '#f4f2ea';
    x.fillRect(0, 0, 400, 300);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await pick(page, { name: 'leer.png', mimeType: 'image/png', buffer: Buffer.from(blank, 'base64') });
  await expect(page.getByText('Hier war kein Blattrand zu erkennen.')).toBeVisible();
  await page.getByRole('button', { name: 'Linien erkennen', exact: true }).click();
  await expect(page.getByText('Hier sind keine Linien zu sehen')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Linien übernehmen' })).toBeDisabled();
  await expect(page.getByRole('switch', { name: 'Helle Linien auf dunklem Grund' })).toBeVisible();
});

test('Ein Bild auf den Start gezogen beginnt das Nachzeichnen', async ({ page }) => {
  await open(page);
  const data = await page.evaluateHandle(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 200 });
    c.getContext('2d')!.fillRect(20, 20, 200, 4);
    const bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]!), (x) => x.charCodeAt(0));
    const t = new DataTransfer();
    t.items.add(new File([bytes], 'strich.png', { type: 'image/png' }));
    return t;
  });
  await page.dispatchEvent('body', 'drop', { dataTransfer: data });
  await expect(page.getByRole('heading', { name: /auf den Ecken/ })).toBeVisible();
});

for (const theme of ['hell', 'dunkel'] as const)
  test(`Nachzeichnen ohne Barrieren, ${theme}`, async ({ page }) => {
    await begin(page, { theme, lang: 'en' });
    await accessible(page);
    await pick(page);
    await expect(page.getByRole('heading', { name: /on the corners/ })).toBeVisible();
    await expect(page.locator('.ui-corner').first()).toBeVisible();
    await accessible(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Find the lines', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Use these lines' })).toBeEnabled({ timeout: 30_000 });
    await accessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
