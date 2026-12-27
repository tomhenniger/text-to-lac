import { fileURLToPath } from 'node:url';
import type { FileChooser, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { accessible, open, openBrief, settled } from './helpers.ts';

const ANGLE = fileURLToPath(new URL('../fixtures/winkel.3mf', import.meta.url));
const lay = (page: Page) => page.getByRole('button', { name: 'Auf das Blatt legen' });
const choose = async (page: Page, button: string, file: Parameters<FileChooser['setFiles']>[0]): Promise<void> => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(file);
};
/** Kurzer Ton als WAV. */
function tone(): Buffer {
  const n = 8000;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(n, 24);
  b.writeUInt32LE(n * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(20000 * Math.sin(i / 5) * Math.sin(i / 900)), 44 + i * 2);
  return b;
}

test('vom Start zum Muster aufs Blatt, wieder ändern und in Pro weiter', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'de' });
  await page.getByRole('button', { name: 'Generatoren' }).click();
  await settled(page);
  await expect(page.getByRole('radio', { name: 'Höhenlinien' })).toBeChecked();
  await expect(lay(page)).toBeEnabled();
  await accessible(page);

  await page.getByRole('radio', { name: 'Höhenlinien' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Strömung' })).toBeVisible();
  await expect(lay(page)).toBeEnabled();
  const numbers = page.getByRole('status').filter({ hasText: 'Striche' });
  const before = await numbers.textContent();
  await page.getByRole('slider', { name: 'Linienabstand' }).press('End');
  await expect(numbers).not.toHaveText(before!);
  // Zwei Strömungen können gleich viele Striche haben, die Linien selbst sind verschieden.
  const picture = (): Promise<string> => page.getByRole('img', { name: 'Strömung, Vorschau' }).evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  let wide = '';
  // Die Vorschau zeichnet sich erst: warten, bis sie steht.
  await expect.poll(async () => wide === (wide = await picture()), { intervals: [300] }).toBe(true);
  await page.getByRole('button', { name: 'Andere Strömung' }).click();
  await expect.poll(picture).not.toBe(wide);
  await expect(lay(page)).toBeEnabled();
  await lay(page).click();

  await expect(page.getByRole('heading', { name: 'Strömung' })).toBeVisible();
  await settled(page);
  await accessible(page);
  await page.getByRole('radio', { name: 'Oben links' }).click();
  await expect(page.getByRole('radio', { name: 'Oben links' })).toBeChecked();

  await page.getByRole('button', { name: 'Neu einstellen' }).click();
  await settled(page);
  await expect(page.getByRole('slider', { name: 'Linienabstand' })).toHaveAttribute('aria-valuenow', '8');
  await page.getByRole('slider', { name: 'Linienabstand' }).press('Home');
  await page.getByRole('button', { name: 'Änderung übernehmen' }).click();
  await settled(page);
  // Über die ganze Breite ist links zugleich mittig.
  await expect(page.getByRole('radio', { name: /^Oben/, checked: true })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await page.getByRole('button', { name: 'Neu einstellen' }).click();
  await expect(page.getByRole('slider', { name: 'Linienabstand' })).toHaveAttribute('aria-valuenow', '8');
  await page.goBack();
  await settled(page);

  await page.getByRole('radio', { name: 'Pro' }).click();
  await expect(page.locator('.ui-pro')).toBeVisible();
  await expect(page.getByText('Strömung').first()).toBeVisible();
});

test('jeder Generator ohne Datei zeichnet etwas', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'de' }, '?ansicht=werkzeuge');
  for (const name of ['Höhenlinien', 'Strömung', 'Gebirge', 'Kacheln', 'Zellen', 'Raumfüller', 'Spirograph', 'Pendel', 'Mandala', 'Zweig', 'Formen', 'Papier', 'Labyrinth', 'Funktion', 'Stifttest']) {
    await page.getByRole('radio', { name, exact: true }).click();
    await expect(page.getByRole('img', { name: `${name}, Vorschau` })).toBeVisible();
    await expect(lay(page)).toBeEnabled();
  }
  await page.getByRole('radio', { name: 'QR und Spotify' }).click();
  await page.getByLabel('Text oder Link').fill('https://example.org');
  await expect(lay(page)).toBeEnabled();
});

test('3D: Modell drehen, Licht setzen, Ansichtenblatt und Drehfolge', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'de' }, '?ansicht=werkzeuge&art=model');
  await expect(lay(page)).toBeDisabled();
  await choose(page, 'Modell wählen', { name: 'kaputt.stl', mimeType: 'model/stl', buffer: Buffer.from('nichts') });
  await expect(page.getByText('Diese Datei ging nicht.')).toBeVisible();
  await choose(page, 'Modell wählen', ANGLE);
  const sheet = page.getByRole('group', { name: /winkel\.3mf, drehen/ });
  await expect(sheet).toBeVisible();
  await expect(lay(page)).toBeEnabled();
  await accessible(page);

  await expect(page.getByRole('radio', { name: 'Schräg' })).toBeChecked();
  const box = (await sheet.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole('radio', { name: 'Schräg' })).not.toBeChecked();
  await page.getByRole('radio', { name: 'Vorn' }).click();
  await sheet.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Vorn' })).not.toBeChecked();
  const lamp = page.getByRole('slider', { name: 'Lichtrichtung' });
  await expect(lamp).toHaveAttribute('aria-valuetext', 'von links oben');
  const l = (await lamp.boundingBox())!;
  await page.mouse.click(l.x + l.width * 0.8, l.y + l.height * 0.25);
  await expect(lamp).toHaveAttribute('aria-valuetext', 'von rechts oben');
  await page.getByRole('radio', { name: 'Nur Kanten' }).click();
  await expect(lamp).toBeHidden();

  await page.getByRole('radio', { name: 'Drehfolge' }).click();
  await expect(page.getByText('6 Ansichten, jeweils 40 Grad weiter')).toBeVisible();
  await page.getByRole('slider', { name: 'Anzahl' }).press('ArrowLeft');
  await expect(page.getByText('5 Ansichten, jeweils 40 Grad weiter')).toBeVisible();
  await page.getByRole('radio', { name: 'Ansichtenblatt' }).click();
  await expect(page.getByLabel('Benennung')).toHaveValue('winkel');
  await expect(lay(page)).toBeEnabled();
  await accessible(page);
  await lay(page).click();
  await expect(page.getByRole('heading', { name: 'winkel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ausgeben' })).toBeEnabled();
  await settled(page);
  await page.getByRole('button', { name: 'Neu einstellen' }).click();
  await expect(page.getByRole('radio', { name: 'Ansichtenblatt' })).toBeChecked();
});

test('Spielfigur, Foto und Ton', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'de' }, '?ansicht=werkzeuge&art=model');
  await page.getByRole('button', { name: 'Mit einer Spielfigur ausprobieren' }).click();
  await expect(page.getByRole('group', { name: /Spielfigur\.stl/ })).toBeVisible();
  await expect(lay(page)).toBeEnabled();
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Weiter mit dem Modell' }).click();
  await expect(page.getByRole('group', { name: /Spielfigur\.stl/ })).toBeVisible();
  await page.getByRole('button', { name: 'Zurück' }).click();

  await page.getByRole('radio', { name: 'Punktbild' }).click();
  const photo = await page.evaluate(async () => {
    const c = new OffscreenCanvas(200, 160);
    const g = c.getContext('2d')!;
    const fade = g.createLinearGradient(0, 0, 200, 0);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, '#fff');
    g.fillStyle = fade;
    g.fillRect(0, 0, 200, 160);
    return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
  });
  await choose(page, 'Foto wählen', { name: 'verlauf.png', mimeType: 'image/png', buffer: Buffer.from(photo) });
  await expect(lay(page)).toBeEnabled();
  await page.getByRole('button', { name: /^Art:/ }).click();
  await page.getByRole('menuitemradio', { name: 'In einem Zug' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 Strich' })).toBeVisible();

  await page.getByRole('radio', { name: 'Tonspur' }).click();
  await choose(page, 'Aufnahme wählen', { name: 'ton.wav', mimeType: 'audio/wav', buffer: tone() });
  await expect(lay(page)).toBeEnabled();
});

test('Spotify: Code holen, falscher Link, keine Antwort', async ({ page }) => {
  const bars = Array.from({ length: 23 }, (_, i) => `<rect x="${100 + i * 12}" y="${30 - (i % 7) * 3}" width="6" height="${20 + (i % 7) * 6}" fill="#000000"/>`).join('');
  let answer = true;
  await page.route('https://scannables.scdn.co/**', (r) => (answer ? r.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><rect width="400" height="100" fill="#ffffff"/>${bars}</svg>` }) : r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })));
  await open(page, { mode: 'simple', lang: 'de' }, '?ansicht=werkzeuge&tool=spotify');
  await expect(page.getByRole('radio', { name: 'Spotify-Code' })).toBeChecked();
  const link = page.getByLabel('Link aus Spotify');
  await link.fill('https://example.org');
  await page.getByRole('button', { name: 'Code holen' }).click();
  await expect(page.getByText('Das ist kein Spotify-Link.')).toBeVisible();
  answer = false;
  await link.fill('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
  await page.getByRole('button', { name: 'Code holen' }).click();
  await expect(page.getByText('Spotify hat zu diesem Link keinen Code geliefert.')).toBeVisible();
  answer = true;
  await page.getByRole('button', { name: 'Code holen' }).click();
  await expect(lay(page)).toBeEnabled();
});

test('dazulegen behält das offene Blatt; der Umschlag führt zum Anlass', async ({ page }) => {
  await openBrief(page, { mode: 'simple', lang: 'de' });
  await page.goto(`${page.url().split('?')[0]}?ansicht=werkzeuge&dazu=1&art=spiro`);
  await expect(lay(page)).toBeEnabled();
  await lay(page).click();
  await expect(page.getByRole('button', { name: 'Brief an Oma' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Spirograph' })).toBeVisible();
  await page.getByRole('button', { name: 'Noch etwas dazulegen' }).click();
  await settled(page);
  await page.getByRole('radio', { name: 'Umschlag' }).click();
  await page.getByRole('button', { name: 'Umschlag beschriften' }).click();
  await expect(page.locator('#feld-to')).toBeVisible();
});

test('Englisch, Telefon', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { mode: 'simple', lang: 'en' }, '?ansicht=werkzeuge#art=model');
  await expect(page.getByRole('heading', { name: '3D model' })).toBeVisible();
  await page.getByRole('button', { name: 'Try it with a game piece' }).click();
  await expect(page.getByRole('button', { name: 'Put it on the sheet' })).toBeEnabled();
  await accessible(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('dunkles Thema: Bogen, Blatt und 3D ohne ernste Befunde', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'de', theme: 'dunkel' }, '?ansicht=werkzeuge');
  await expect(lay(page)).toBeEnabled();
  await accessible(page);
  await lay(page).click();
  await expect(page.getByRole('button', { name: 'Neu einstellen' })).toBeVisible();
  await accessible(page);
  await page.getByRole('button', { name: 'Noch etwas dazulegen' }).click();
  await settled(page);
  await page.getByRole('radio', { name: '3D-Modell' }).click();
  await page.getByRole('button', { name: 'Mit einer Spielfigur ausprobieren' }).click();
  await expect(lay(page)).toBeEnabled();
  await accessible(page);
});

test('Ansichtenblatt schreibt in der Sprache des Schreibens', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'en', writingLang: 'en' }, '?ansicht=werkzeuge&art=model');
  await page.getByRole('button', { name: 'Try it with a game piece' }).click();
  await page.getByRole('radio', { name: 'View sheet' }).click();
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
});

test('Link der Startseite öffnet die 3D-Kachel', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'de' });
  await page.goto(page.url().split('/app/')[0]! + '/');
  const link = page.locator('a[href*="art=model"]').first();
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page.getByRole('radio', { name: '3D-Modell' })).toBeChecked();
});

test('anderer Fotostil an einer Ebene übersteht Sichern und Neuladen', async ({ page }) => {
  await open(page, { mode: 'simple', lang: 'de' }, '?ansicht=werkzeuge&art=punkte');
  await choose(page, 'Foto wählen', fileURLToPath(new URL('../../src/ui/foto-haus.jpg', import.meta.url)));
  await lay(page).click();
  await page.getByRole('button', { name: 'Neu einstellen' }).click();
  await settled(page);
  await page.getByRole('button', { name: /^Art:/ }).click();
  await page.getByRole('menuitemradio', { name: 'In einem Zug' }).click();
  await page.getByRole('button', { name: 'Änderung übernehmen' }).click();
  await settled(page);
  await expect(page.getByRole('button', { name: 'Neu einstellen' })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole('button', { name: 'Neu einstellen' }).click();
  await expect(page.getByRole('button', { name: 'Art: In einem Zug' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Änderung übernehmen' })).toBeEnabled();
});
