import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { newFont } from '../../src/engine/font/build.ts';
import { bbox } from '../../src/engine/geometry.ts';
import { newDoc } from '../../src/engine/papers.ts';
import { drawLayer, placeLayers, type Sources } from '../../src/engine/plot/document.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import type { Doc, HandFont, Layer } from '../../src/engine/types.ts';
import { read, readAll, update, write } from '../../src/store/db.ts';
import { check } from '../../src/store/check.ts';
import { handFont } from '../../src/store/schema.ts';
import { edit, editLayer, flush, openDoc, redo, select, undo, useEditor } from '../../src/store/editor.ts';
import { fileName, fontFile, outlineFontId } from '../../src/store/files.ts';
import { readFile } from '../../src/store/read-file.ts';
import { loadFont } from '../../src/store/fonts.ts';
import { addAsset, addFont, changeFont, dropUnusedAssets, exportAll, exportProject, importFile, refresh, useLibrary } from '../../src/store/library.ts';
import { takeOverV1 } from '../../src/store/start.ts';
import { docFromV1, fontFromV1 } from '../../src/store/v1.ts';
import { v1Font, v1Layout } from '../support/v1-data.ts';

const L = (de: string) => ({ de, en: de });

const noFonts = (): Promise<null> => Promise.resolve(null);
const json = (v: unknown): Blob => new Blob([typeof v === 'string' ? v : JSON.stringify(v)]);
const base = { visible: true, locked: false, transform: { x: 10, y: 60, scale: 1, rotation: 0 }, pen: { color: '#112233', width: 0.4 }, process: 'draw' as const };

const font = (id: string): HandFont => ({ ...fontFromV1(v1Font), id });
async function fullDoc(imageId: string, fontId: string): Promise<Doc> {
  const face = (await loadFont('EMSReadability'))!;
  const layers: Layer[] = [
    { ...base, ...newTextLayer('Hallo „Welt“ 👋', face, { fontId, glyphOverrides: [{ index: 0, char: 'H', dx: 1, dy: 0, variant: null }], lineOffsets: [{ line: 0, dx: 1, dy: 2 }] }), id: 't', name: 'Text' },
    { ...base, id: 'n', name: 'Zeichnung', type: 'trace', imageId, width: 120, corners: [[0, 0], [1, 0], [1, 1], [0, 1]], params: { sensitivity: 60 } },
    { ...base, id: 'f', name: 'Foto', type: 'image', imageId, width: 100, style: 'ascii', params: {}, palette: ['#ff0000'], fontId: outlineFontId(imageId) },
    { ...base, id: 'p', name: 'Pfad', type: 'path', paths: [{ kind: 'line', points: [[0, 0], [1, 1]], color: null }, { kind: 'bezier', closed: true, color: '#00ff00', anchors: [{ x: 0, y: 0, in: null, out: [1, 1] }, { x: 5, y: 5, in: [0, 1], out: null }] }] },
    { ...base, id: 's', name: 'SVG', type: 'svg', source: '<svg/>', width: 50, params: {} },
    { ...base, id: 'g', name: 'QR', type: 'generator', generator: 'qr', params: { text: 'x', outline: true, size: 40 }, assetId: null },
  ];
  return { ...newDoc('doc-1', 'Alles'), layers, underlay: { imageId, x: 0, y: 0, width: 100, rotation: 0, opacity: 0.3, visible: true } };
}

describe('Dateien', () => {
  it('Projekt hinaus und wieder herein ergibt dasselbe, samt Bild und Schrift', async () => {
    const image = await addAsset('image', 'bild.png', 'image/png', new Uint8Array([1, 2, 3, 250]).buffer);
    await addFont(font('hw_a'));
    const doc = await fullDoc(image, 'hw_a');
    const b = await readFile(await exportProject(doc), noFonts);
    expect(b.kind).toBe('project');
    expect(b.docs).toEqual([doc]);
    expect(b.fonts.map((f) => f.id)).toEqual(['hw_a']);
    expect(b.assets).toHaveLength(1);
    expect([...new Uint8Array(b.assets[0]!.data)]).toEqual([1, 2, 3, 250]);
  });
  it('beim Import bleibt Vorhandenes unangetastet', async () => {
    const image = await addAsset('image', 'bild.png', 'image/png', new Uint8Array([9]).buffer);
    await addFont(font('hw_b'));
    const doc = { ...(await fullDoc(image, 'hw_b')), id: 'doc-2' };
    await write({ docs: [{ id: doc.id, updatedAt: '', doc }] });
    const file = await exportProject(doc);
    await changeFont('hw_b', (f) => ({ ...f, name: 'Geändert' }));
    const b = await importFile(file);
    expect(b.docs[0]!.id).not.toBe('doc-2');
    const text = b.docs[0]!.layers[0]! as Layer & { type: 'text' };
    expect(text.fontId).not.toBe('hw_b');
    expect((await read('fonts', 'hw_b'))!.name).toBe('Geändert');
    expect((await read('fonts', text.fontId))!.name).toBe('Meine Schrift');
    // Unverändert importiert entsteht keine zweite Schrift.
    const before = (await readAll('fonts')).length;
    await importFile(await exportProject({ ...doc, id: 'doc-3' }));
    expect(await readAll('fonts')).toHaveLength(before);
  });
  it('Gesamtsicherung enthält alles', async () => {
    const b = await readFile(await exportAll(), noFonts);
    expect(b.kind).toBe('backup');
    expect(b.docs.map((d) => d.id)).toContain('doc-2');
    expect(b.fonts).toHaveLength((await readAll('fonts')).length);
  });
  it('räumt nur Dateien weg, auf die nichts verweist', async () => {
    const orphan = await addAsset('image', 'x', 'image/png', new Uint8Array([7, 7]).buffer);
    const open = await addAsset('image', 'y', 'image/png', new Uint8Array([8, 8]).buffer);
    await dropUnusedAssets([await fullDoc(open, 'hw_a')]);
    expect(await read('assets', orphan)).toBeUndefined();
    expect(await read('assets', open)).toBeDefined();
  });
  it('Dateinamen sind überall erlaubt', () => {
    expect(fileName('a/b:c*?"<>|\u0000 d', 'lac')).toBe('a b c d.lac');
    expect(fileName('../..', 'svg')).not.toContain('/');
    expect(fileName('  ', 'png')).toBe('Handschrift.png');
  });
});

describe('Paarabstände', () => {
  const pairs = [{ left: 'A', right: 'v', gap: -40.5, count: 3 }];
  it('gehen durch die Datei, alte Schriften ohne sie bleiben gültig', () => {
    expect(check(handFont, { ...font('a'), pairs }).pairs).toEqual(pairs);
    expect('pairs' in check(handFont, font('a'))).toBe(false);
  });
  it.each([[{ left: 'Av', right: 'v' }], [{ gap: 1e6 }], [{ gap: NaN }], [{ count: -1 }]])('weist %j ab', (bad) => {
    expect(() => check(handFont, { ...font('a'), pairs: [{ ...pairs[0], ...bad }] })).toThrow();
  });
});

describe('Schriftgröße vom Prüfblatt', () => {
  it('geht durch die Datei und bleibt freiwillig', () => {
    expect(check(handFont, { ...font('a'), size: 3.4 }).size).toBe(3.4);
    expect('size' in check(handFont, font('a'))).toBe(false);
  });
  it.each([0, 60, NaN, '3'])('weist %j ab', (size) => {
    expect(() => check(handFont, { ...font('a'), size })).toThrow();
  });
});

describe('böse Dateien', () => {
  const good = font('x');
  it.each<[string, unknown]>([
    ['kein JSON', '{'],
    ['leer', ''],
    ['fremdes JSON', { a: 1 }],
    ['Liste', []],
    ['null', null],
    ['falsche Fassung', { ...good, version: 3 }],
    ['NaN als Text', { ...good, spaceWidth: 'NaN' }],
    ['null statt Zahl (so schreibt JSON NaN)', { ...good, spaceWidth: null }],
    ['riesige Zahl', { ...good, spaceWidth: 1e300 }],
    ['unendlich', JSON.stringify(good).replace('"spaceWidth":300', '"spaceWidth":1e999')],
    ['Strich mit einem Punkt', { ...good, glyphs: [{ key: 'a', variants: [{ id: '1', advance: 1, source: 'v1', position: 'any', strokes: [[[0, 0]]] }] }] }],
    ['doppeltes Zeichen', { ...good, glyphs: [...good.glyphs, good.glyphs[0]] }],
    ['überlanger Name', { ...good, name: 'x'.repeat(1e4) }],
    ['Datum als Skript', { ...good, createdAt: '<script>' }],
    ['v1-Schrift ohne Buchstaben', { name: 'x', glyphsVar: {} }],
    ['Projekt mit unbekannter Ebene', { format: 'handschrift-project', version: 2, docs: [{ ...newDoc('a', 'b'), layers: [{ type: 'constructor' }] }], fonts: [], assets: [] }],
    ['Anhang ist kein Base64', { format: 'handschrift-project', version: 2, docs: [], fonts: [], assets: [{ id: 'a', kind: 'image', name: '', mime: '', data: '%%%' }] }],
  ])('%s wird abgelehnt', async (_, v) => {
    await expect(readFile(json(v), noFonts)).rejects.toMatchObject({ code: 'file-invalid' });
  });
  it('__proto__ verändert nichts und verschwindet', async () => {
    const evil = JSON.stringify(good).replace(/^\{/, '{"__proto__":{"böse":1},"constructor":{"prototype":{"böse":1}},');
    const f = (await readFile(json(evil), noFonts)).fonts[0]!;
    expect(f).toEqual(good);
    expect(({} as Record<string, unknown>).böse).toBeUndefined();
    const v1 = JSON.stringify(v1Font).replace('"glyphsVar":{', '"glyphsVar":{"__proto__":[{"adv":1,"strokes":[[[0,0],[1,1]]]}],');
    const g = (await readFile(json(v1), noFonts)).fonts[0]!;
    expect(g.glyphs.map((x) => x.key)).toContain('__proto__');
    expect(({} as Record<string, unknown>).adv).toBeUndefined();
    const doc = { ...newDoc('a', 'b'), layers: [{ ...base, id: 'g', name: 'g', type: 'generator', generator: 'qr', params: JSON.parse('{"__proto__":{"x":1},"text":"y"}') as unknown, assetId: null }] };
    const d = (await readFile(json({ format: 'handschrift-project', version: 2, docs: [doc], fonts: [], assets: [] }), noFonts)).docs[0]!;
    expect(Object.keys((d.layers[0] as Layer & { type: 'generator' }).params)).toEqual(['text']);
  });
  it('Markup im Namen bleibt Text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    expect((await readFile(json({ ...good, name }), noFonts)).fonts[0]!.name).toBe(name);
  });
  it('eine Anhang-Kennung wird durch den Hash ersetzt', async () => {
    const doc = { ...newDoc('a', 'b'), layers: [{ ...base, id: 'n', name: '', type: 'trace', imageId: 'gelogen', width: 10, corners: null, params: {} }] };
    const b = await readFile(json({ format: 'handschrift-project', version: 2, docs: [doc], fonts: [], assets: [{ id: 'gelogen', kind: 'image', name: '', mime: '', data: 'AAAA' }] }), noFonts);
    expect(b.assets[0]!.id).toMatch(/^[0-9a-f]{32}$/);
    expect((b.docs[0]!.layers[0] as Layer & { type: 'trace' }).imageId).toBe(b.assets[0]!.id);
  });
});

describe('v1', () => {
  it('übernimmt Schriften mit allen Varianten', () => {
    const f = fontFromV1(v1Font, 'hw_x');
    expect(f.spaceWidth).toBe(300);
    expect(f.glyphs.map((g) => [g.key, g.variants.length])).toEqual([['a', 2], ['H', 1], ['ß', 1]]);
    expect(f.glyphs[0]!.variants[0]!.strokes).toEqual(v1Font.glyphsVar.a[0]!.strokes);
    expect(fontFromV1({ ...v1Font, glyphsVar: { a: [{ adv: 'x', strokes: [[[0, 0], [100, 100]], 'kaputt', [[1, null], [2, 2]]] }] } }).glyphs[0]!.variants[0]!).toMatchObject({ strokes: [[[0, 0], [100, 100]]], advance: 135 });
  });
  it('übernimmt ein Layout: Text und Formen bearbeitbar, der Rest als Pfad am selben Platz', async () => {
    const { faceOf } = await import('../../src/engine/font/face.ts');
    const face = faceOf(fontFromV1(v1Font, 'hw_meine_schrift'));
    const doc = await docFromV1(v1Layout, (id) => Promise.resolve(id === 'hw_meine_schrift' ? face : null));
    expect(doc.name).toBe('Karte');
    expect(doc.resolution).toBe(4);
    expect(doc.layers.map((l) => l.type)).toEqual(['text', 'generator', 'path', 'path', 'path']);
    const src: Sources = { font: () => face, image: () => undefined, asset: () => undefined };
    const groups = placeLayers(doc, new Map(doc.layers.map((l) => [l.id, drawLayer(l, doc.paper, src)])));
    const box = (i: number) => bbox(groups.filter((g) => g.layerId === doc.layers[i]!.id).flatMap((g) => g.strokes))!;
    // Text: Mitte der Tinte dort, wo v1 sie hatte (50 + 13,4/2, 60 + 10/2).
    expect((box(0).minX + box(0).maxX) / 2).toBeCloseTo(56.7, 1);
    expect((box(0).minY + box(0).maxY) / 2).toBeCloseTo(65, 1);
    // Kasten 80 × 40, doppelt so groß, um 90° um die Mitte (180, 140) gedreht.
    expect(Object.values(box(1)).map(Math.round)).toEqual([140, 60, 220, 220]);
    expect(groups.find((g) => g.layerId === doc.layers[1]!.id)!.color).toBe('#c81e1e');
    expect(Object.values(box(2)).map(Math.round)).toEqual([50, 60, 100, 110]);
    expect(groups.filter((g) => g.layerId === doc.layers[3]!.id).map((g) => [g.color, g.process])).toEqual([['#ff0000', 'cut'], ['#0000ff', 'cut']]);
    expect(Object.values(box(4)).map(Math.round)).toEqual([50, 50, 100, 100]);
  });
  it('ohne die Schrift bleibt der Text als Striche erhalten', async () => {
    expect((await docFromV1(v1Layout, noFonts)).layers[0]!.type).toBe('path');
  });
  it('beim ersten Start einmal, ohne die alten Daten anzufassen', async () => {
    const old = new Map([['hw_fonts', JSON.stringify({ hw_meine_schrift: v1Font, hw_kaputt: { name: 'Kaputt' } })], ['ttl_studio_layout', JSON.stringify(v1Layout)]]);
    const storage = { getItem: (k: string) => old.get(k) ?? null };
    expect(await takeOverV1(storage)).toEqual({ fonts: ['Meine Schrift'], layout: true, failed: ['Kaputt'] });
    expect(await takeOverV1(storage)).toBeNull();
    expect((await read('fonts', 'hw_meine_schrift'))!.name).toBe('Meine Schrift');
    await refresh();
    expect(useLibrary.getState().docs.map((d) => d.name)).toContain('Karte');
  });
});

describe('Dokument', () => {
  const layer = (id: string): Layer => ({ ...base, id, name: id, type: 'path', paths: [] });
  it('macht rückgängig und wieder her, fasst Reglerzüge zusammen', async () => {
    await openDoc(newDoc('e', 'E'));
    edit(L('Neu'), (d) => ({ ...d, layers: [layer('a'), layer('b')] }));
    select(['a', 'weg']);
    expect(useEditor.getState().selection).toEqual(['a']);
    for (let i = 1; i <= 5; i++) editLayer('a', L('Verschieben'), (l) => ({ ...l, transform: { ...l.transform, x: i } }), 'x');
    expect(useEditor.getState().past.map((p) => p.label.de)).toEqual(['Neu', 'Verschieben']);
    undo();
    expect(useEditor.getState().doc.layers[0]!.transform.x).toBe(10);
    undo();
    expect(useEditor.getState().doc.layers).toEqual([]);
    expect(useEditor.getState().selection).toEqual([]);
    redo();
    redo();
    redo();
    expect(useEditor.getState().doc.layers[0]!.transform.x).toBe(5);
    undo();
    edit(L('Anders'), (d) => ({ ...d, name: 'F' }));
    expect(useEditor.getState().future).toEqual([]);
    await flush();
    expect((await read('docs', 'e'))!.doc).toEqual(useEditor.getState().doc);
    expect(useEditor.getState().saving).toBe('saved');
  });
  it('gesperrte Ebenen ändern sich nicht', async () => {
    await openDoc({ ...newDoc('l', 'L'), layers: [{ ...layer('a'), locked: true }] });
    editLayer('a', L('x'), (l) => ({ ...l, name: 'neu' }));
    expect(useEditor.getState().doc.layers[0]!.name).toBe('a');
  });
});

it('zwei Fenster überschreiben einander keine Buchstaben', async () => {
  await addFont(newFont('hw_z', 'Z', 'basic', new Date().toISOString()));
  const glyph = font('q').glyphs;
  await Promise.all(glyph.map((g) => update('fonts', 'hw_z', (f) => ({ ...f!, glyphs: [...f!.glyphs, g] }))));
  expect((await read('fonts', 'hw_z'))!.glyphs).toHaveLength(glyph.length);
  await expect(update('fonts', 'hw_z', () => { throw new Error('nein'); })).rejects.toThrow('nein');
  expect(await fontFile(font('q')).text()).toContain('handschrift-font');
});
