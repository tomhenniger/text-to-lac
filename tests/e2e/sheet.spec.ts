import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { newPaper } from '../../src/engine/papers.ts';
import { writableArea } from '../../src/engine/place.ts';
import { paperRoom } from '../../src/engine/plot/fill.ts';
import type { Paper } from '../../src/engine/types.ts';
import { expect, test } from './fixtures.ts';
import { accessible, open, openFile, settled, type Settings } from './helpers.ts';

/** Das Ansichtenblatt füllt in der echten App immer den beschreibbaren Bereich. Gemessen wird an der gesicherten SVG. */

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const WINKEL = await readFile(new URL('../fixtures/winkel.3mf', import.meta.url));
/** So hat Tom es vorgefunden: verschoben, vergrößert und gedreht. */
const ASTRAY = { x: -40.7, y: 61, scale: 1.51, rotation: 12 };
const project = (params: object = {}, paper = 'A4P') => {
  const layer = { id: 'm', name: 'winkel', visible: true, locked: false, transform: ASTRAY, mirrored: true, pen: { color: '#24272b', width: 0.4 }, process: 'draw', type: 'generator', generator: 'model', assetId: 'winkel', params: { layout: 'technical', hidden: 'dashed', shading: 'none', w: 159, h: 184, ...params } };
  const doc = { format: 'handschrift-doc', version: 2, id: 'altes', name: 'Altes Blatt', paper: newPaper(paper), machine: 'A2L', resolution: 4, layers: [layer], underlay: null };
  return { name: 'alt.handschrift', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'handschrift-project', version: 2, savedAt: '2026-12-27T00:00:00.000Z', docs: [doc], fonts: [], assets: [{ id: 'winkel', kind: 'mesh', name: 'winkel.3mf', mime: 'model/3mf', data: WINKEL.toString('base64') }] })) };
};
const old = async (page: Page, settings: Settings, params: object = {}): Promise<void> => {
  await open(page, { lang: 'de', ...settings });
  await openFile(page, project(params), 'Altes Blatt');
};
/** Rahmen alles Gezeichneten in der gesicherten SVG, in mm auf dem Blatt; danach geht es zurück aufs Blatt. */
const saved = async (page: Page): Promise<number[]> => {
  await page.keyboard.press('ControlOrMeta+e');
  await expect(page.getByRole('slider', { name: 'Zeit' })).toBeVisible();
  await settled(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Vektorgrafik' }).click();
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Datei sichern' }).click();
  const svg = (await readFile(await (await wait).path())).toString();
  const n = [...svg.matchAll(/ (?:d|points)="([^"]+)"/g)].flatMap((m) => [...m[1]!.matchAll(/-?\d*\.?\d+/g)].map(Number));
  const [x, y] = [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2 === 1)];
  // Kein neues Laden: der Verlauf soll bleiben.
  await page.goBack();
  await settled(page);
  return [x, y].flatMap((v) => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))]);
};
const fills = async (page: Page, paper: Paper): Promise<void> => {
  const a = paperRoom({}, paper);
  const box = await saved(page);
  for (const [i, v] of [a.minX, a.maxX, a.minY, a.maxY].entries()) expect(box[i], `${paper.w} × ${paper.h}: ${box.join(' ')}`).toBeCloseTo(v, 1);
};
const choosePaper = async (page: Page, name: RegExp): Promise<void> => {
  await page.getByRole('combobox', { name: 'Format' }).or(page.getByRole('button', { name: /^Format/ })).click();
  await page.getByRole('option', { name }).or(page.getByRole('menuitemradio', { name })).first().click();
};
/** Die Zeichnung steht und wird nicht mehr gerechnet. */
const drawn = async (page: Page): Promise<void> => {
  await expect(page.getByText(/^[\d.]+ Striche$/).last()).not.toHaveText('0 Striche');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
};
const row = (page: Page) => page.getByRole('treegrid').getByRole('row', { name: /winkel/ });
const scale = (page: Page) => page.getByRole('combobox', { name: 'Maßstab' }).or(page.getByRole('button', { name: /^Maßstab/ }));

test('Pro: altes Blatt füllt den Bereich, lässt sich nicht verschieben und folgt dem Papier', async ({ page }) => {
  test.slow();
  await old(page, { mode: 'pro' });
  await fills(page, newPaper('A4P'));
  await row(page).click();
  await expect(page.getByText('Füllt das Blatt von selbst, auch wenn du das Papier wechselst.')).toBeVisible();
  for (const name of ['X', 'Y', 'Breite', 'Höhe', 'Winkel', 'Größe', 'Blattbreite', 'Blatthöhe']) await expect(page.getByRole('spinbutton', { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Auf dem Blatt platzieren' })).toHaveCount(0);
  await expect(scale(page)).toContainText('1:1');
  await accessible(page);

  // Pfeiltasten und Ziehen ändern nichts am Blatt, auch nicht im Verlauf.
  await page.getByRole('application').focus();
  await page.keyboard.press('Shift+ArrowRight');
  const mat = (await page.getByRole('application').boundingBox())!;
  const middle = [mat.x + mat.width / 2, mat.y + mat.height / 2] as const;
  await page.mouse.move(...middle);
  await page.mouse.down();
  await page.mouse.move(middle[0] + 90, middle[1] + 40, { steps: 4 });
  await page.mouse.up();
  await fills(page, newPaper('A4P'));
  await expect(page.getByRole('button', { name: /^Widerrufen/ }).first()).toBeDisabled();

  await page.keyboard.press('Escape');
  await choosePaper(page, /US Letter/);
  await fills(page, newPaper('Letter'));
  await page.keyboard.press('ControlOrMeta+z');
  await fills(page, newPaper('A4P'));
});

test('Pro: umschalten füllt das Blatt, zurück liegt das Modell, wo es war', async ({ page }) => {
  test.slow();
  await old(page, { mode: 'pro' }, { layout: 'single', size: 80 });
  await row(page).click();
  const x = page.getByRole('spinbutton', { name: 'X', exact: true });
  await drawn(page);
  await x.fill('60');
  await x.press('Enter');
  const y = page.getByRole('spinbutton', { name: 'Y', exact: true });
  await y.fill('70');
  await y.press('Enter');
  await expect(x).toHaveValue(/^60,0\smm$/);
  await expect(y).toHaveValue(/^70,0\smm$/);
  await page.getByRole('radio', { name: 'Ansichtenblatt' }).click();
  await expect(x).toHaveCount(0);
  await fills(page, newPaper('A4P'));
  await row(page).click();
  await page.getByRole('radio', { name: 'Drehfolge' }).click();
  await expect(x).toBeVisible();
  const mm = async (name: string): Promise<number> => Number.parseFloat((await page.getByRole('spinbutton', { name, exact: true }).inputValue()).replace(',', '.'));
  const area = writableArea(newPaper('A4P'));
  await expect.poll(() => mm('X')).toBeGreaterThan(area.minX - 1);
  expect((await mm('X')) + (await mm('Breite'))).toBeLessThan(area.maxX + 1);
  // Danach ist sie frei beweglich.
  await x.fill('12');
  await x.press('Enter');
  await expect(x).toHaveValue(/^12,0\smm$/);
  await page.getByRole('radio', { name: 'Eine Ansicht' }).click();
  await expect(x).toHaveValue(/^60,0\smm$/);
  await expect(y).toHaveValue(/^70,0\smm$/);
});

test('Einfach: altes Blatt füllt den Bereich, der Maßstab warnt, wenn er nicht passt', async ({ page }) => {
  test.slow();
  await old(page, { mode: 'simple' });
  await fills(page, newPaper('A4P'));
  await page.getByRole('application').click();
  await expect(page.getByText('Füllt das Blatt von selbst, auch wenn du das Papier wechselst.')).toBeVisible();
  await scale(page).click();
  await page.getByRole('option', { name: '2:1' }).or(page.getByRole('menuitemradio', { name: '2:1' })).click();
  await expect(page.getByText('2:1 passt nicht auf dieses Papier. Gezeichnet ist 1:1.')).toBeVisible();
  expect(await page.locator('.ui-side > .ui-scroll').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  await accessible(page);
  await fills(page, newPaper('A4P'));
});
