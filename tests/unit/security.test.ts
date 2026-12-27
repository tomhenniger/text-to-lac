import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newFont } from '../../src/engine/font/build.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { loadOutlineFont } from '../../src/engine/font/outline.ts';
import { buildLac } from '../../src/engine/output/lac.ts';
import type { PlotGroup } from '../../src/engine/output/guard.ts';
import { newDoc } from '../../src/engine/papers.ts';
import type { Doc, Layer, Pen } from '../../src/engine/types.ts';
import * as db from '../../src/store/db.ts';
import { bringBack, catchUp, edit, flush, leave, markCopied, openDoc, undo, useEditor } from '../../src/store/editor.ts';
import { fileName } from '../../src/store/files.ts';
import { MAX_FILE_BYTES, readFile } from '../../src/store/read-file.ts';
import { loadFont } from '../../src/store/fonts.ts';
import { exportProject, importFile, saveDoc } from '../../src/store/library.ts';

const L = { de: 'x', en: 'x' };
const group = (pen: Partial<Pen> = {}): PlotGroup => ({ layerId: 'l', name: 'n', color: '#000000', penWidth: 0.5, pen: { color: '#000000', width: 0.5, ...pen }, process: 'draw', strokes: [[[50, 100], [100, 150]]] });
const pathLayer: Layer = { id: 'p', name: 'p', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: { color: '#000000', width: 0.5 }, process: 'draw', type: 'path', paths: [] };
const json = (v: unknown): Blob => new Blob([JSON.stringify(v)]);
const project = (docs: unknown[], fonts: unknown[] = [], assets: unknown[] = []) => json({ format: 'handschrift-project', version: 2, docs, fonts, assets });

afterEach(() => vi.restoreAllMocks());

describe('Sperre vor der Maschine', () => {
  it.each([NaN, Infinity, 0, -5, 5000])('Tempo %s kommt nicht in die Datei', (speed) => {
    expect(() => buildLac([group({ speed })])).toThrow();
  });
  it.each([[NaN, 0], [0, NaN], [Infinity, 0], [500, 0]])('Versatz %s/%s wird abgewiesen, auch wenn der Strich draußen liegt', (dx, dy) => {
    expect(() => buildLac([{ ...group(), strokes: [[[-500, 100], [900, 150]]] }], null, { dx, dy })).toThrow();
    expect(() => buildLac([group()], null, { dx, dy })).toThrow();
  });
  it.each(['', '#12', 'rot', '#00000g'])('Farbe „%s“ wird abgewiesen', (color) => {
    expect(() => buildLac([{ ...group(), color }])).toThrow();
  });
});

describe('fremde Dateien', () => {
  it('eine Schrift kann sich nicht für eine eingebaute ausgeben', async () => {
    const evil = { ...newFont('EMSReadability', 'Böse', 'basic', new Date().toISOString()), glyphs: [{ key: 'a', variants: [{ id: '1', advance: 10, source: 'import', position: 'any', strokes: [[[0, 0], [1, 1]]] }] }] };
    await importFile(json(evil));
    expect((await loadFont('EMSReadability'))!.name).toEqual((await loadBuiltinFont('EMSReadability'))!.name);
  });
  it('Richtungs- und Steuerzeichen verschwinden aus Namen', async () => {
    const name = 'Rechnung\u202Efdp.\u2066x\u0007\u200F';
    expect(fileName(name, 'lac')).toBe('Rechnungfdp.x.lac');
    const b = await readFile(project([{ ...newDoc('a', name) }]), () => Promise.resolve(null));
    expect(b.docs[0]!.name).toBe('Rechnungfdp.x');
  });
  it('gekürzte Dateinamen enden nicht in einem halben Zeichen', () => {
    expect(fileName('a'.repeat(79) + '😀', 'lac').isWellFormed()).toBe(true);
    expect(fileName('CON', 'lac')).not.toBe('CON.lac');
  });
  it('sagt die Größe, bevor etwas gelesen wird', async () => {
    const big = { size: MAX_FILE_BYTES + 1, text: () => { throw new Error('gelesen'); } } as unknown as Blob;
    await expect(readFile(big, () => Promise.resolve(null))).rejects.toMatchObject({ code: 'file-too-large' });
  });
});

describe('Datenverlust', () => {
  it('ohne Ablage lässt sich das Blatt trotzdem als Datei sichern', async () => {
    vi.spyOn(db, 'available').mockResolvedValue(false);
    vi.spyOn(db, 'readAll').mockRejectedValue(new Error('gesperrt'));
    const b = await readFile(await exportProject({ ...newDoc('p', 'Privat'), layers: [pathLayer] }), () => Promise.resolve(null));
    expect(b.docs[0]!.name).toBe('Privat');
  });
  it('schlägt das Sichern fehl, ersetzt nichts Neues die Arbeit', async () => {
    await openDoc(newDoc('mein', 'Meins'));
    vi.spyOn(db, 'update').mockRejectedValue(new Error('voll'));
    edit(L, (d) => ({ ...d, name: 'Ungesichert', layers: [pathLayer] }));
    await openDoc(newDoc('neu', 'Neu')).catch(() => undefined);
    expect(useEditor.getState().doc.name).toBe('Ungesichert');
    // Als Datei gesichert darf es weitergehen.
    markCopied(useEditor.getState().doc);
    await openDoc(newDoc('neu', 'Neu'));
    expect(useEditor.getState().doc.name).toBe('Neu');
  });
  it('eine Änderung während des Wartens geht nicht verloren', async () => {
    await openDoc(newDoc('warten', 'A'));
    edit(L, (d) => ({ ...d, name: 'B' }));
    const opening = openDoc(newDoc('warten-2', 'Z'));
    await Promise.resolve();
    edit(L, (d) => ({ ...d, name: 'C' }));
    await opening;
    expect((await db.read('docs', 'warten'))!.doc.name).toBe('C');
  });
  it('ein zweites Fenster überschreibt den neueren Stand nicht still', async () => {
    const mine: Doc = newDoc('tabs', 'Anfang');
    await saveDoc(mine);
    await openDoc(mine);
    // Das andere Fenster sichert dazwischen.
    await db.write({ docs: [{ id: 'tabs', updatedAt: new Date(Date.now() + 5).toISOString(), doc: { ...mine, name: 'Aus Fenster 2' } }] });
    edit(L, (d) => ({ ...d, name: 'Aus Fenster 1' }));
    await flush();
    const names = (await db.readAll('docs')).map((d) => d.doc.name);
    expect(names).toContain('Aus Fenster 2');
    expect(names).toContain('Aus Fenster 1 (2)');
    // Rückgängig bleibt im abgezweigten Projekt.
    const { id } = useEditor.getState().doc;
    undo();
    await flush();
    expect(useEditor.getState().doc.id).toBe(id);
    expect((await db.read('docs', 'tabs'))!.doc.name).toBe('Aus Fenster 2');
  });
  it('wer nichts geändert hat, bekommt den Stand des anderen Fensters', async () => {
    const mine = newDoc('folgen', 'Alt');
    await saveDoc(mine);
    await openDoc(mine);
    await db.write({ docs: [{ id: 'folgen', updatedAt: new Date(Date.now() + 5).toISOString(), doc: { ...mine, name: 'Neuer' } }] });
    await catchUp();
    expect(useEditor.getState().doc.name).toBe('Neuer');
  });
});

describe('Rest vom Schließen der Seite', () => {
  const box = (entries: Record<string, string>): Record<string, string> => {
    const store = Object.assign(Object.create({ getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v), removeItem: (k: string) => void Reflect.deleteProperty(store, k) }) as Record<string, string>, entries);
    vi.stubGlobal('localStorage', store);
    return store;
  };
  const same = async (id: string): Promise<string[]> => (await db.readAll('docs')).filter((d) => d.doc.name.startsWith(id)).map((d) => d.doc.name);
  afterEach(() => vi.unstubAllGlobals());

  it('kam das Speichern doch noch durch, entsteht keine Kopie', async () => {
    const doc = newDoc('durch', 'durch');
    await saveDoc(doc);
    const store = box({ 'handschrift-rest:a': JSON.stringify({ doc, base: null }) });
    await bringBack();
    expect(await same('durch')).toEqual(['durch']);
    expect(Object.keys(store)).toEqual([]);
  });
  it('kam nur der Stand davor durch, gewinnt der Rest ohne Kopie', async () => {
    const store = box({});
    await openDoc(newDoc('davor', 'davor'));
    edit(L, (d) => ({ ...d, name: 'davor 1' }));
    const saving = flush();
    await Promise.resolve();
    edit(L, (d) => ({ ...d, name: 'davor 2' }));
    leave();
    const rest = { ...store };
    await saving;
    const { sent } = JSON.parse(Object.values(rest)[0]!) as { sent: Doc };
    await db.write({ docs: [{ id: 'davor', updatedAt: 'spaeter', doc: sent }] });
    box(rest);
    await bringBack();
    expect(await same('davor')).toEqual(['davor 2']);
  });
  it('hat ein anderes Fenster geschrieben, bleibt beides', async () => {
    const doc = newDoc('beide', 'beide');
    await saveDoc({ ...doc, name: 'beide fremd' });
    box({ 'handschrift-rest:a': JSON.stringify({ doc, base: 'alt' }) });
    await bringBack();
    expect((await same('beide')).sort()).toEqual(['beide (2)', 'beide fremd']);
  });
  it('ein unlesbarer Rest wird weggeräumt', async () => {
    const store = box({ 'handschrift-rest:a': '{kaputt', 'handschrift-rest:b': '{}', anderes: 'x' });
    await bringBack();
    expect(Object.keys(store)).toEqual(['anderes']);
  });
});

it('eine Schrift mit erfundenen Zeichenbereichen belegt keinen Speicher', async () => {
  const d = new DataView(new ArrayBuffer(200));
  const put = (at: number, ...v: number[]): void => v.forEach((x, i) => d.setUint32(at + 4 * i, x));
  put(0, 0x00010000, 0x00010000, 0, 0x636d6170, 0, 28, 100);
  put(28, 1, 0x0003000a, 12);
  put(40, 0x000c0000, 28, 0, 1, 0, 0xffffffff, 0);
  const start = performance.now();
  await expect(loadOutlineFont(d.buffer, 'x', 'x.ttf')).rejects.toMatchObject({ code: 'font-unreadable' });
  expect(performance.now() - start).toBeLessThan(500);
});
