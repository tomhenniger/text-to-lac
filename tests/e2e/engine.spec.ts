import { readFileSync } from 'node:fs';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { rngAt } from '../../src/engine/rng.ts';
import { shrink } from '../../src/engine/imaging/image.ts';
import { createSheets, sheetArt } from '../../src/engine/template/sheet.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { DRAWINGS, renderDrawing } from '../support/drawings.ts';
import { loadLegacy } from '../support/legacy.ts';
import { handwrite, photograph, SCANNER } from '../support/synth.ts';
import { v1Font, v1Layout } from '../support/v1-data.ts';
import { expect, openHarness, test } from './fixtures.ts';

const base64 = (b: Uint8Array): string => Buffer.from(b).toString('base64');

test('Text schreiben, exportieren, neu laden', async ({ page }) => {
  await openHarness(page);
  const first = await page.evaluate(async () => {
    const { hs } = window;
    await hs.start.start();
    const face = (await hs.fonts.loadFont('EMSReadability'))!;
    const layer = { id: 'l1', name: 'Text', visible: true, locked: false, transform: { x: 30, y: 60, scale: 1, rotation: 0 }, pen: { color: '#1a1a1a', width: 0.5 }, process: 'draw' as const, ...hs.defaults.newTextLayer('Schöne Grüße!', face) };
    hs.editor.edit('Text', (d) => ({ ...d, name: 'Karte', layers: [layer] }));
    const { doc } = hs.editor.useEditor.getState();
    const drawn = await hs.client.drawing.run('draw', { layer, paper: doc.paper });
    const groups = await hs.client.tasks.run('route', { groups: hs.document.placeLayers(doc, new Map([[layer.id, drawn]])) });
    const lac = await hs.client.tasks.run('lac', { groups });
    const png = await hs.client.tasks.run('png', { groups, pxPerMm: 2, frame: { x: 0, y: 0, w: 300, h: 300 } });
    await hs.editor.flush();
    return { missing: drawn.missing, strokes: groups[0]!.strokes.length, zip: [...lac.slice(0, 2)], png: [...png.slice(1, 4)], id: doc.id };
  });
  expect(first.missing).toEqual([]);
  expect(first.strokes).toBeGreaterThan(8);
  expect(String.fromCharCode(...first.zip)).toBe('PK');
  expect(String.fromCharCode(...first.png)).toBe('PNG');
  await page.reload();
  await page.waitForFunction(() => 'hs' in window);
  const again = await page.evaluate(async () => {
    await window.hs.start.start();
    const { doc } = window.hs.editor.useEditor.getState();
    return { id: doc.id, name: doc.name, layers: doc.layers.length };
  });
  expect(again).toEqual({ id: first.id, name: 'Karte', layers: 1 });
});

test('v1-Daten übernehmen', async ({ page }) => {
  await openHarness(page);
  const out = await page.evaluate(
    async ([font, layout]) => {
      localStorage.setItem('hw_fonts', JSON.stringify({ hw_meine_schrift: font }));
      localStorage.setItem('ttl_studio_layout', JSON.stringify(layout));
      const taken = await window.hs.start.start();
      const { doc } = window.hs.editor.useEditor.getState();
      return { taken, name: doc.name, types: doc.layers.map((l) => l.type), fonts: window.hs.library.useLibrary.getState().fonts.map((f) => f.name), kept: localStorage.getItem('hw_fonts') !== null };
    },
    [v1Font, v1Layout] as const,
  );
  expect(out).toEqual({ taken: { fonts: ['Meine Schrift'], layout: true, failed: [] }, name: 'Karte', types: ['text', 'generator', 'path', 'path', 'path'], fonts: ['Meine Schrift'], kept: true });
});

test('Papier-Foto einlesen und damit schreiben', async ({ page }) => {
  const v1 = loadLegacy('fonts.js');
  const sheet = createSheets({ extent: 'basic', lang: 'de', format: 'A4', positions: false })[0]!;
  const strokes = sheet.cells.filter((c) => c.kind === 'glyph').slice(0, 40).flatMap((c, i): Stroke[] => (handwrite(v1.SL_FONTS.EMSFelix!, c.key, 5, rngAt(1, i))?.strokes ?? []).map((s) => s.map(([x, y]): Point => [x + c.x + c.inkX + 1, y + c.y + c.baseY])));
  const photo = await encodePng(photograph(sheetArt(sheet, 1), [{ strokes, ink: { rgb: [30, 40, 110], width: 0.5 } }], { ...SCANNER, pxPerMm: 8 }, 1));
  await openHarness(page);
  const out = await page.evaluate(async (data) => {
    const { hs } = window;
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const steps: number[] = [];
    const scanned = await hs.client.tasks.run('scan', { file: new Blob([bytes]) }, { onProgress: (d) => steps.push(d) });
    const { font } = hs.build.mergeScan(hs.build.newFont('hw_foto', 'Foto', 'basic', new Date().toISOString()), [scanned], new Date().toISOString());
    await hs.library.addFont(font);
    const face = (await hs.fonts.loadFont('hw_foto'))!;
    const layer = { id: 'x', name: '', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: { color: '#000000', width: 0.5 }, process: 'draw' as const, ...hs.defaults.newTextLayer('abc', face) };
    const d = await hs.client.drawing.run('draw', { layer, paper: hs.papers.newPaper() });
    return { glyphs: font.glyphs.length, steps: steps.length, strokes: d.groups[0]?.strokes.length ?? 0, missing: d.missing };
  }, base64(photo));
  expect(out.glyphs).toBe(21);
  expect(out.steps).toBeGreaterThan(1);
  expect(out.strokes).toBeGreaterThan(2);
  expect(out.missing).toEqual([]);
});

test('Zeichnung nachzeichnen, Blatt finden, Dateien der Generatoren', async ({ page }) => {
  const { image } = renderDrawing(DRAWINGS[1]!, 1, [95, 70, 50]);
  const png = await encodePng(shrink(image, 1400));
  await openHarness(page);
  const out = await page.evaluate(async (data) => {
    const { hs } = window;
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const id = await hs.imports.addImage(new File([bytes], 'z.png'));
    const corners = await hs.client.tasks.run('detectSheet', { imageId: id });
    const base = { id: 'x', name: '', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: { color: '#000000', width: 0.5 }, process: 'draw' as const };
    const paper = hs.papers.newPaper();
    const traced = await hs.client.drawing.run('draw', { paper, layer: { ...base, type: 'trace', imageId: id, width: 150, corners, params: {} } });
    const tsp = await hs.client.drawing.run('draw', { paper, layer: { ...base, type: 'generator', generator: 'tsp', params: { points: 300 }, assetId: id } });
    const palette = await hs.client.tasks.run('palette', { imageId: id, count: 3 });
    // Ein kurzer Ton als WAV, 8 Bit.
    const wav = new Uint8Array(44 + 800);
    const v = new DataView(wav.buffer);
    [...'RIFF'].forEach((c, i) => (wav[i] = c.charCodeAt(0)));
    v.setUint32(4, 36 + 800, true);
    [...'WAVEfmt '].forEach((c, i) => (wav[8 + i] = c.charCodeAt(0)));
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true);
    v.setUint32(28, 8000, true);
    v.setUint16(32, 1, true);
    v.setUint16(34, 8, true);
    [...'data'].forEach((c, i) => (wav[36 + i] = c.charCodeAt(0)));
    v.setUint32(40, 800, true);
    for (let i = 0; i < 800; i++) wav[44 + i] = 128 + 100 * Math.sin(i / 5);
    const audio = await hs.imports.addAudio(new File([wav], 't.wav'));
    const wave = await hs.client.drawing.run('draw', { paper, layer: { ...base, type: 'generator', generator: 'wave', params: {}, assetId: audio } });
    return { corners: corners?.length, traced: traced.groups[0]!.strokes.length, tsp: tsp.groups[0]!.strokes.length, palette: palette.length, wave: wave.groups[0]!.strokes.length };
  }, base64(png));
  expect(out).toMatchObject({ corners: 4, tsp: 1, wave: 160 });
  expect(out.traced).toBeGreaterThan(80);
  expect(out.palette).toBeGreaterThan(0);
});

test('Abbruch, Zeitgrenze und Ersetzen wartender Aufträge', async ({ page }) => {
  await openHarness(page);
  const out = await page.evaluate(async () => {
    const { client, papers } = window.hs;
    const paper = papers.newPaper();
    const layer = (points: number) => ({ id: 'x', name: '', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: { color: '#000000', width: 0.5 }, process: 'draw' as const, type: 'generator' as const, generator: 'spacefill', params: { order: points }, assetId: null });
    const outcome = (p: Promise<unknown>): Promise<string> => p.then(() => 'fertig', (e: { code?: unknown; name: string }) => (typeof e.code === 'string' ? e.code : e.name));
    const groups = [{ layerId: '', name: '', color: '#000000', penWidth: 0.4, process: 'draw' as const, strokes: Array.from({ length: 30_000 }, (_, i): [number, number][] => [[(i * 7919) % 290, 50 + ((i * 104_729) % 240)], [(i * 7919) % 290, 51 + ((i * 104_729) % 240)]]) }];
    const e = new client.Engine();
    const stop = new AbortController();
    const long = outcome(e.run('route', { groups }, { signal: stop.signal }));
    setTimeout(() => stop.abort(), 150);
    const old = outcome(e.run('draw', { layer: layer(1), paper }, { key: 'x' }));
    const next = outcome(e.run('draw', { layer: layer(2), paper }, { key: 'x' }));
    const first = [await long, await old, await next];
    const slow = await outcome(e.run('route', { groups }, { limit: 0.1 }));
    const blocked = await e.run('lac', { groups: [{ ...groups[0]!, strokes: [[[0, 0], [10, 10]]] }] }).then(() => null, (x: { code: string; violations?: unknown[] }) => [x.code, x.violations?.length]);
    const bad = await outcome(e.run('scan', { file: new Blob(['<svg onload=alert(1)>'.repeat(10)]) }));
    return { first, slow, blocked, bad, after: await outcome(e.run('draw', { layer: layer(1), paper })) };
  });
  expect(out).toEqual({ first: ['AbortError', 'AbortError', 'fertig'], slow: 'timeout', blocked: ['export-blocked', 1], bad: 'image-type', after: 'fertig' });
});

test('TTF als Umriss-Schrift', async ({ page }) => {
  let ttf: Buffer;
  try {
    ttf = readFileSync('/System/Library/Fonts/Supplemental/Georgia.ttf');
  } catch {
    test.skip(true, 'keine Systemschrift zum Prüfen');
    return;
  }
  await openHarness(page);
  const out = await page.evaluate(async (data) => {
    const { hs } = window;
    const id = await hs.library.addOutlineFont(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], 'Georgia.ttf'));
    const face = (await hs.fonts.loadFont(id))!;
    const broken = await hs.library.addOutlineFont(new File(['kein font'], 'x.ttf')).then(() => 'ok', (e: { code: string }) => e.code);
    return { kind: face.kind, name: face.name.de, broken };
  }, base64(ttf));
  expect(out.kind).toBe('outline');
  expect(out.name).toContain('Georgia');
  expect(out.broken).not.toBe('ok');
});
