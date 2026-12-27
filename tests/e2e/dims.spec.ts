import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { newPaper } from '../../src/engine/papers.ts';
import { drawLayer } from '../../src/engine/plot/document.ts';
import type { Layer, Point } from '../../src/engine/types.ts';
import { expect, test } from './fixtures.ts';
import { accessible, open, openFile, settled, type Settings, still } from './helpers.ts';

/** Maße auf dem Ansichtenblatt in der echten App: wählen, eigene setzen, verschieben, sichern und widerrufen. */

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const WINKEL = readFileSync(new URL('../fixtures/winkel.3mf', import.meta.url));
const PAPER = newPaper('A4L');
const sheetLayer = (params: object = {}): Layer =>
  ({ id: 'm', name: 'winkel', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: { color: '#24272b', width: 0.4 }, process: 'draw', type: 'generator', generator: 'model', assetId: 'winkel', params: { layout: 'technical', hidden: 'dashed', shading: 'none', dimensions: true, ...params } }) as Layer;
const start = async (page: Page, settings: Settings, params: object = {}, over: object = {}, more: readonly Layer[] = []): Promise<void> => {
  await open(page, { lang: 'de', ...settings });
  const doc = { format: 'handschrift-doc', version: 2, id: 'masse', name: 'Maße', paper: PAPER, machine: 'A2L', resolution: 4, layers: [{ ...sheetLayer(params), ...over }, ...more], underlay: null };
  await openFile(page, { name: 'masse.handschrift', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'handschrift-project', version: 2, savedAt: '2026-12-27T00:00:00.000Z', docs: [doc], fonts: [], assets: [{ id: 'winkel', kind: 'mesh', name: 'winkel.3mf', mime: 'model/3mf', data: WINKEL.toString('base64') }] })) }, 'Maße');
};
/** Stelle der Vorderansicht (x, z am Modell) auf dem Papier, gerechnet wie in der App. */
const front = async (params: object = {}): Promise<(x: number, z: number) => Point> => {
  const mesh = await loadModel(new Uint8Array(WINKEL), 'w.3mf');
  const d = drawLayer(sheetLayer(params), PAPER, { font: () => undefined, image: () => undefined, asset: () => ({ kind: 'mesh', mesh }) });
  const v = d.sheet!.views.find((q) => q.name === 'front')!;
  return (x, z) => [d.place!.x + v.x + (x - 40) * d.sheet!.scale, d.place!.y + v.y - (z - 26) * d.sheet!.scale];
};
/** Rechnet Blatt-mm in Bildschirmpunkte um, abgelesen an der Koordinatenanzeige. */
const proPoint = async (page: Page): Promise<(p: Point) => Point> => {
  const b = (await page.getByRole('application').boundingBox())!;
  const read = async (x: number, y: number): Promise<Point> => {
    await page.mouse.move(x, y);
    const shown = page.getByText(/^X [−-]?\d/);
    await expect(shown).toBeVisible();
    await still(page);
    const n = [...(await shown.textContent())!.replaceAll('−', '-').matchAll(/-?\d+,\d/g)].map((m) => Number(m[0].replace(',', '.')));
    return [n[0]!, n[1]!];
  };
  const [ax, ay, bx, by] = [b.x + b.width * 0.35, b.y + b.height * 0.3, b.x + b.width * 0.65, b.y + b.height * 0.7];
  const [one, two] = [await read(ax, ay), await read(bx, by)];
  const k = (bx - ax) / (two[0] - one[0]);
  return ([x, y]) => [ax + (x - one[0]) * k, ay + (y - one[1]) * k];
};
const simplePoint = async (page: Page): Promise<(p: Point) => Point> => {
  const b = (await page.getByRole('application', { name: 'Maße auf dem Blatt' }).boundingBox())!;
  return ([x, y]) => [b.x + (x / PAPER.w) * b.width, b.y + (y / PAPER.h) * b.height];
};
const list = (page: Page) => page.getByRole('group', { name: 'Maße auf dem Blatt' });
const dim = (page: Page, name: RegExp | string) => list(page).getByRole('checkbox', { name });
const row = (page: Page) => page.getByRole('treegrid').getByRole('row', { name: /winkel/ });
const idle = async (page: Page): Promise<void> => {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await still(page);
};

test('Pro: Umfang wählen, einzelne ausschalten, widerrufen', async ({ page }) => {
  await start(page, { mode: 'pro' });
  await row(page).click();
  // Altes Projekt mit eingeschalteten Hauptmaßen: jetzt sind es alle.
  await expect(page.getByRole('radio', { name: 'Alle', exact: true })).toBeChecked();
  await expect(dim(page, '⌀34 Zapfen, vorn')).toBeChecked();
  await expect(dim(page, '2× ⌀5,5 Bohrung, oben')).toBeChecked();
  await expect(dim(page, '2× R8 Rundung außen, oben')).toBeChecked();
  await accessible(page);
  await dim(page, /^⌀34/).click();
  await expect(dim(page, /^⌀34/)).not.toBeChecked();
  await page.getByRole('radio', { name: 'Außenmaße' }).click();
  await expect(dim(page, /./)).toHaveCount(3);
  await page.getByRole('radio', { name: 'Keine', exact: true }).click();
  await expect(list(page)).toHaveCount(0);
  await page.getByRole('application').focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect(dim(page, /^⌀34/)).not.toBeChecked();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(dim(page, /^⌀34/)).toBeChecked();
});

test('Pro: eigenes Maß setzen, umschalten, verschieben, sichern, neu laden, löschen', async ({ page }) => {
  test.slow();
  await start(page, { mode: 'pro' });
  await row(page).click();
  await expect(dim(page, /^⌀34/)).toBeVisible();
  await idle(page);
  const [at, px] = [await front(), await proPoint(page)];
  await page.getByRole('button', { name: 'Maß hinzufügen' }).click();
  await expect(page.getByText(/^Klick auf dem Blatt/)).toBeVisible();
  // Kreis: ein Klick auf die Linie genügt.
  await page.mouse.click(...px(at(62 + 4.5 * Math.SQRT1_2, 30 + 4.5 * Math.SQRT1_2)));
  const nine = dim(page, /^⌀9 Eigenes Maß/);
  await expect(nine).toBeChecked();
  await expect(dim(page, /^⌀9/)).toHaveCount(1);
  // Mitte zu Mitte: 36 in der Breite, 1 in der Höhe.
  await page.mouse.click(...px(at(26, 31)));
  await expect(page.getByText(/^Jetzt das andere Ende/)).toBeVisible();
  await page.mouse.click(...px(at(62, 30)));
  const slant = dim(page, /^36,01 Eigenes Maß/);
  await expect(slant).toBeChecked();
  await page.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: 'Als Radius angeben' }).click();
  await expect(dim(page, /^R4,5 Eigenes Maß/)).toBeChecked();
  await expect(page.getByRole('button', { name: 'Lage wieder automatisch' })).toHaveCount(0);
  await idle(page);

  // An der Linie ziehen: das Maß 80 unter der Vorderansicht.
  const line = px(at(20, -14.85));
  await dim(page, /^80 Breite/).hover();
  await page.mouse.move(...line);
  const back = page.getByRole('button', { name: 'Lage wieder automatisch' });
  await page.mouse.down();
  await page.mouse.move(line[0], line[1] + 20, { steps: 4 });
  await page.mouse.up();
  await expect(back).toHaveCount(1);
  await expect(scale(page)).toContainText('1:1');

  await page.getByRole('application').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(back).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(back).toHaveCount(1);

  // Sichern und neu laden
  await page.waitForTimeout(900);
  await page.reload();
  await settled(page);
  await row(page).click();
  await expect(slant).toBeChecked();
  await expect(dim(page, /^R4,5 Eigenes Maß/)).toBeChecked();
  await expect(back).toHaveCount(1);

  // Projektdatei
  const wait = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+Shift+s');
  const file = JSON.parse(await readFile(await (await wait).path(), 'utf8')) as { docs: { layers: { params: Record<string, string> }[] }[] };
  const kept = file.docs[0]!.layers[0]!.params;
  expect(kept.ownDims!.split('\n')).toHaveLength(2);
  expect(kept.dimPlaces).toMatch(/^\w+ -?[\d.]+ -?[\d.]+$/);

  // Löschen gilt dem gewählten Maß, nicht der Ebene.
  await page.getByRole('button', { name: 'Eigenes Maß 36,01 löschen' }).click();
  await expect(slant).toHaveCount(0);
  await idle(page);
  await page.mouse.click(...px(at(-28, 45)));
  await page.keyboard.press('Delete');
  await expect(row(page)).toHaveCount(1);
  await expect(dim(page, /^52 Höhe/)).not.toBeChecked();
});

test('Pro: Tastatur setzt ein Maß, Escape hört auf', async ({ page }) => {
  await start(page, { mode: 'pro' });
  await row(page).click();
  await page.getByRole('button', { name: 'Maß hinzufügen' }).click();
  await expect(page.getByText(/^Klick auf dem Blatt/)).toBeVisible();
  await page.getByRole('application').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(dim(page, /Eigenes Maß/).or(page.getByText(/^Jetzt das andere Ende/)).first()).toBeVisible();
  const add = page.getByRole('button', { name: 'Maß hinzufügen' });
  // Erst das angefangene Maß, dann die Maß-Bedienung; die Ebene bleibt gewählt.
  for (let i = 0; i < 2 && !(await add.isVisible()); i++) await page.keyboard.press('Escape');
  await expect(add).toBeVisible();
});

const scale = (page: Page) => page.getByRole('combobox', { name: 'Maßstab' }).or(page.getByRole('button', { name: /^Maßstab/ }));

for (const theme of ['hell', 'dunkel'] as const)
  test(`Einfach (${theme}): Maße wählen, eigenes setzen, ins Blatt übernehmen und widerrufen`, async ({ page }) => {
    test.slow();
    await start(page, { mode: 'simple', theme });
    await idle(page);
    await page.getByRole('application').click();
    await page.getByRole('button', { name: 'Neu einstellen' }).click();
    await settled(page);
    await expect(dim(page, /^⌀34/)).toBeChecked();
    await dim(page, /^⌀34/).click();
    await expect(dim(page, /^⌀34/)).not.toBeChecked();
    await idle(page);
    const [at, px] = [await front(), await simplePoint(page)];
    await page.getByRole('button', { name: 'Maß hinzufügen' }).click();
    await expect(page.getByText(/^Klick auf dem Blatt/)).toBeVisible();
    await page.mouse.move(...px(at(62, 34.5)));
    await expect(page.locator('.dims-label')).toHaveText('⌀9');
    await page.mouse.click(...px(at(62, 34.5)));
    await expect(dim(page, /^⌀9 Eigenes Maß/)).toBeChecked();
    await page.getByRole('button', { name: 'Fertig' }).click();
    await accessible(page);
    // An der Linie ziehen: das Maß 80 unter der Vorderansicht.
    const line = px(at(20, -14.85));
    const back = page.getByRole('button', { name: 'Lage wieder automatisch' });
    await idle(page);
    await page.mouse.move(...line);
    await page.mouse.down();
    await page.mouse.move(line[0], line[1] + 20, { steps: 4 });
    await page.mouse.up();
    await expect(back).toHaveCount(1);
    await page.getByRole('button', { name: 'Änderung übernehmen' }).click();
    await settled(page);
    await page.getByRole('application').click();
    await page.getByRole('button', { name: 'Neu einstellen' }).click();
    await settled(page);
    await expect(dim(page, /^⌀34/)).not.toBeChecked();
    await expect(dim(page, /^⌀9 Eigenes Maß/)).toBeChecked();
    await expect(back).toHaveCount(1);
    // Zurück und widerrufen: wieder alle Maße, kein eigenes.
    await page.goBack();
    await settled(page);
    await page.keyboard.press('ControlOrMeta+z');
    await page.getByRole('application').click();
    await page.getByRole('button', { name: 'Neu einstellen' }).click();
    await settled(page);
    await expect(dim(page, /^⌀34/)).toBeChecked();
    await expect(dim(page, /Eigenes Maß/)).toHaveCount(0);
    // Wiederholen, sichern und neu laden: alles wieder da.
    await page.goBack();
    await settled(page);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await page.waitForTimeout(900);
    await page.reload();
    await settled(page);
    await page.getByRole('application').click();
    await page.getByRole('button', { name: 'Neu einstellen' }).click();
    await settled(page);
    await expect(dim(page, /^⌀9 Eigenes Maß/)).toBeChecked();
    await expect(dim(page, /^⌀34/)).not.toBeChecked();
    await expect(back).toHaveCount(1);
  });

test('Pro: eigene und ausgeschaltete Maße überleben anderes Papier und stehen im Export', async ({ page }) => {
  test.slow();
  const svg = async (): Promise<number> => {
    await page.keyboard.press('ControlOrMeta+e');
    await expect(page.getByRole('slider', { name: 'Zeit' })).toBeVisible();
    await settled(page);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Vektorgrafik' }).click();
    const wait = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Datei sichern' }).click();
    const file = (await readFile(await (await wait).path())).toString();
    await page.goBack();
    await settled(page);
    return [...file.matchAll(/ (?:d|points)="([^"]+)"/g)].reduce((n, m) => n + m[1]!.length, 0);
  };
  await start(page, { mode: 'pro' }, { ownDims: 'fd 62 0 30 4.5' });
  await row(page).click();
  // Mit der ersten Zeichnung wächst der Bereich „Stifte“ und schiebt die Liste.
  await expect(dim(page, /^⌀34/)).toBeVisible();
  await idle(page);
  await dim(page, /^⌀34/).click();
  await expect(dim(page, /^⌀34/)).not.toBeChecked();
  await idle(page);
  const all = await svg();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Format' }).or(page.getByRole('button', { name: /^Format/ })).click();
  await page.getByRole('option', { name: /US Letter/ }).or(page.getByRole('menuitemradio', { name: /US Letter/ })).first().click();
  await idle(page);
  await row(page).click();
  await expect(dim(page, /^⌀9 Eigenes Maß/)).toBeChecked();
  await expect(dim(page, /^⌀34/)).not.toBeChecked();
  await page.getByRole('radio', { name: 'Keine', exact: true }).click();
  await idle(page);
  expect(await svg()).toBeLessThan(all * 0.8);
});

test.describe('mit dem Finger', () => {
  test.use({ hasTouch: true });
  test('Einfach: ein Tipp setzt ein Maß', async ({ page }) => {
    await start(page, { mode: 'simple' });
    await idle(page);
    await page.getByRole('application').click();
    await page.getByRole('button', { name: 'Neu einstellen' }).click();
    await settled(page);
    await expect(dim(page, /^⌀34/)).toBeChecked();
    await idle(page);
    const [at, px] = [await front(), await simplePoint(page)];
    await page.getByRole('button', { name: 'Maß hinzufügen' }).tap();
    await expect(page.getByText(/^Klick auf dem Blatt/)).toBeVisible();
    // Etwas daneben, wie ein Finger trifft.
    const [x, y] = px(at(62, 34.5));
    await page.touchscreen.tap(x, y - 5);
    await expect(dim(page, /^⌀9 Eigenes Maß/)).toBeChecked();
  });
});

/* --- Eigener Stift für die Maße --- */

const QR = { id: 'q', name: 'QR-Code', visible: true, locked: false, transform: { x: 220, y: 150, scale: 0.6, rotation: 0 }, pen: { color: '#a63a26', width: 0.5 }, process: 'draw', type: 'generator', generator: 'qr', assetId: null, params: {} } as Layer;
const part = (page: Page) => page.getByRole('treegrid').getByRole('row', { level: 2 });
const names = (page: Page): Promise<string[]> => page.getByRole('treegrid').getByRole('row').allTextContents();
const penOf = (page: Page) => page.getByRole('button', { name: /^(Stift der Maße|Pen for dimensions):/ });
/** Farben, in denen auf dem Blatt gezeichnet wird, wie sie der Bereich „Stifte“ nennt. */
const inks = (page: Page) => page.locator('.ui-pro-docks .pen-list');

for (const theme of ['hell', 'dunkel'] as const)
  test(`Pro (${theme}): Stift der Maße wählen, zurücksetzen, ausblenden, widerrufen, neu laden`, async ({ page }) => {
    test.slow();
    await start(page, { mode: 'pro', theme }, {}, {}, [QR]);
    await idle(page);
    await expect.poll(() => names(page)).toEqual(['QR-Code', 'winkel', 'Maße']);
    await part(page).click();
    await expect(page.locator('.ui-props').getByRole('heading', { name: 'Maße', level: 2 })).toBeVisible();
    await expect(part(page)).toHaveAttribute('aria-selected', 'true');
    await expect(row(page)).toHaveAttribute('aria-selected', 'true');
    await accessible(page);
    await expect(inks(page)).not.toContainText('Blau');
    // Der erste Klick schlägt gleich eine andere Farbe vor.
    await expect(penOf(page)).toContainText('Wie die Zeichnung');
    await penOf(page).click();
    await expect(penOf(page)).toContainText('Blau');
    await expect(inks(page)).toContainText('Blau');
    await accessible(page);
    await page.keyboard.press('Escape');
    // Zurück zur Zeichnung und wieder her.
    await page.getByRole('button', { name: 'Wieder wie die Zeichnung' }).click();
    await expect(penOf(page)).toBeFocused();
    await expect(inks(page)).not.toContainText('Blau');
    await page.getByRole('application').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(penOf(page)).toContainText('Blau');
    // Ausblenden behält Stift und Auswahl.
    await part(page).getByRole('button', { name: 'Maße ausblenden' }).click();
    await expect(inks(page)).not.toContainText('Blau');
    await expect(inks(page)).toContainText('Schwarz');
    await expect(list(page)).toHaveCount(0);
    await accessible(page);
    await page.waitForTimeout(900);
    await page.reload();
    await settled(page);
    await part(page).click();
    await expect(penOf(page)).toContainText('Blau');
    await page.locator('.ui-props').getByRole('button', { name: 'Maße einblenden' }).click();
    await expect(inks(page)).toContainText('Blau');
    await expect(dim(page, /^⌀34/)).toBeChecked();
    // „Keine“ nimmt die Zeile weg und meint wieder die Ebene.
    await page.getByRole('radio', { name: 'Keine', exact: true }).click();
    await expect(part(page)).toHaveCount(0);
    await expect(page.locator('.ui-props').getByRole('heading', { name: 'winkel', level: 2 })).toBeVisible();
  });

test('Pro: Maße ziehen mit ihrer Ebene um und lassen sich nicht einzeln greifen', async ({ page }) => {
  await start(page, { mode: 'pro' }, {}, {}, [QR]);
  await idle(page);
  const drag = async (from: string, dy: number): Promise<void> => {
    const b = (await page.getByRole('treegrid').getByText(from, { exact: true }).boundingBox())!;
    const [x, y] = [b.x + 10, b.y + b.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy / 2, { steps: 3 });
    await page.mouse.move(x, y + dy, { steps: 3 });
    await page.mouse.up();
    await still(page);
  };
  // Über zwei Zeilen Höhe: erst ab der Hälfte.
  await drag('QR-Code', 25);
  await expect.poll(() => names(page)).toEqual(['QR-Code', 'winkel', 'Maße']);
  await drag('QR-Code', 40);
  await expect.poll(() => names(page)).toEqual(['winkel', 'Maße', 'QR-Code']);
  await drag('Maße', 40);
  await expect.poll(() => names(page)).toEqual(['winkel', 'Maße', 'QR-Code']);
  await drag('winkel', 31);
  await expect.poll(() => names(page)).toEqual(['QR-Code', 'winkel', 'Maße']);
  // Das Auge der Ebene trifft beide.
  await row(page).getByRole('button', { name: 'Ausblenden' }).click();
  await expect(inks(page)).not.toContainText('Schwarz');
  await row(page).click();
  await page.keyboard.press('Delete');
  await expect.poll(() => names(page)).toEqual(['QR-Code']);
});

test('Pro: Tastatur erreicht Zeile und Auge der Maße und ordnet beide um', async ({ page }) => {
  await start(page, { mode: 'pro' }, {}, {}, [QR]);
  await idle(page);
  await page.getByRole('row', { name: /QR-Code/ }).click();
  await page.keyboard.press('ArrowDown');
  await expect(row(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(part(page)).toBeFocused();
  await expect(page.locator('.ui-props').getByRole('heading', { name: 'Maße', level: 2 })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(part(page).getByRole('button', { name: 'Maße einblenden' })).toBeFocused();
  await part(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(row(page)).toBeFocused();
  await expect(page.locator('.ui-props').getByRole('heading', { name: 'winkel', level: 2 })).toBeVisible();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect.poll(() => names(page)).toEqual(['winkel', 'Maße', 'QR-Code']);
});

test('Pro: Stift kopieren, mit der Pipette holen und in Striche umwandeln', async ({ page }) => {
  test.slow();
  await start(page, { mode: 'pro' }, {}, {}, [QR]);
  await idle(page);
  // Pipette: Maße gemeint, Stift vom QR-Code.
  await part(page).click();
  await page.getByRole('application').focus();
  await page.keyboard.press('i');
  await page.getByRole('row', { name: /QR-Code/ }).click();
  await expect(penOf(page)).toContainText('Rot');
  await expect(part(page)).toHaveAttribute('aria-selected', 'true');
  // Umgekehrt: Der QR-Code nimmt den Stift der Zeichnung, dann den der Maße.
  await page.getByRole('row', { name: /QR-Code/ }).click();
  await page.keyboard.press('i');
  await row(page).click();
  await expect(inks(page)).toContainText('Rot');
  await page.keyboard.press('i');
  await part(page).click();
  await row(page).click();
  await idle(page);
  await page.keyboard.press('ControlOrMeta+Shift+o');
  await expect.poll(() => names(page)).toEqual(['QR-Code', 'winkel · Maße', 'winkel']);
});

test('Pro: Pipette trifft auf dem Blatt die Maßlinie, Kürzel kopieren den Stift der Maße', async ({ page }) => {
  await start(page, { mode: 'pro' }, {}, { dimPen: { color: '#23408f', width: 0.4 } }, [QR]);
  await idle(page);
  const [at, px] = [await front(), await proPoint(page)];
  const own = page.locator('.ui-props').getByRole('button', { name: /mm/ }).first();
  // Das Werkzeug wird erst bei Bedarf geladen.
  const pick = async (): Promise<void> => {
    await page.keyboard.press('i');
    await expect(page.getByRole('application')).toHaveAttribute('data-tool', 'pipette');
  };
  await page.getByRole('row', { name: /QR-Code/ }).click();
  await expect(own).toContainText('Rot');
  // Maß 80 unter der Vorderansicht: der Stift der Maße, nicht der der Kanten.
  await pick();
  await page.mouse.click(...px(at(20, -14.85)));
  await expect(own).toContainText('Blau');
  await expect(inks(page)).not.toContainText('Rot');
  await pick();
  await page.mouse.click(...px(at(0, 20)));
  await expect(own).toContainText('Schwarz');
  // Kopieren und einsetzen, während die Maße gemeint sind.
  await page.keyboard.press('Alt+ControlOrMeta+c');
  await part(page).click();
  await page.keyboard.press('Alt+ControlOrMeta+v');
  await expect(penOf(page)).toContainText('Schwarz');
  await expect(inks(page)).not.toContainText('Blau');
});

test('Einfach, Englisch, dunkel: Stift der Maße wählen, übernehmen und wieder vorfinden', async ({ page }) => {
  test.slow();
  await start(page, { mode: 'simple', theme: 'dunkel', lang: 'en' });
  await idle(page);
  const again = async (): Promise<void> => {
    await page.getByRole('application').click();
    await page.getByRole('button', { name: 'Change settings' }).click();
    await settled(page);
  };
  await again();
  await expect(penOf(page)).toContainText('Same as the drawing');
  await penOf(page).click();
  await expect(penOf(page)).toContainText('Blue');
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  await expect(penOf(page)).toContainText('Red');
  await accessible(page);
  await page.keyboard.press('Escape');
  // Eine andere Farbe zeichnet nicht neu, die Zahl der Striche steht sofort.
  await expect(page.locator('.gen-sheet')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Apply the change' }).click();
  await settled(page);
  await again();
  await expect(penOf(page)).toContainText('Red');
  await page.getByRole('button', { name: 'Same as the drawing again' }).click();
  await expect(penOf(page)).toContainText('Same as the drawing');
});

test('Einfach: ausgeblendete Maße lassen sich hier wieder einblenden', async ({ page }) => {
  await start(page, { mode: 'simple' }, {}, { dimsHidden: true });
  await idle(page);
  await page.getByRole('application').click();
  await page.getByRole('button', { name: 'Neu einstellen' }).click();
  await settled(page);
  await expect(list(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Maße einblenden' }).click();
  await expect(dim(page, /^⌀34/)).toBeChecked();
});

test.describe('Stift der Maße mit dem Finger', () => {
  test.use({ hasTouch: true });
  test('Pro: Zeile antippen, Farbe wählen, ausblenden', async ({ page }) => {
    await start(page, { mode: 'pro' });
    await idle(page);
    await part(page).tap();
    await penOf(page).tap();
    await expect(penOf(page)).toContainText('Blau');
    await page.keyboard.press('Escape');
    await part(page).getByRole('button', { name: 'Maße ausblenden' }).tap();
    await expect(page.locator('.ui-props').getByRole('button', { name: 'Maße einblenden' })).toBeVisible();
    await accessible(page);
  });
});
