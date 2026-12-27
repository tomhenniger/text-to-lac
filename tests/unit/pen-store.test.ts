import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { newDoc } from '../../src/engine/papers.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import type { Doc, Layer, LayerBase, Pen, TextLayer } from '../../src/engine/types.ts';
import { setMeta } from '../../src/store/db.ts';
import { openDoc, undo, useEditor } from '../../src/store/editor.ts';
import { readFile } from '../../src/store/read-file.ts';
import { exportProject } from '../../src/store/library.ts';
import { addPen, copyInk, dropPen, pasteInk, pickInk, replaceEverywhere, setPen } from '../../src/store/pens.ts';
import { activePrinter, choosePrinter, dropPrinter, loadPrinters, printerOffset, putPrinter, usePrinters } from '../../src/store/printers.ts';
import { check } from '../../src/store/check.ts';
import { document } from '../../src/store/schema.ts';

const x = { de: 'x', en: 'x' };

const face = (await loadBuiltinFont('EMSReadability'))!;
const black: Pen = { color: '#000000', width: 0.5 };
const red: Pen = { color: '#f54336', width: 1, kind: 'marker', speed: 100 };
const own: Pen = { color: '#123456', width: 0.8, name: 'Lieblingsstift' };
const layer = (id: string, over: Partial<LayerBase & TextLayer> = {}): LayerBase & TextLayer => ({ id, name: id, visible: true, locked: false, transform: { x: 20, y: 60, scale: 1, rotation: 0 }, pen: black, process: 'draw', ...newTextLayer('Eins zwei', face), ...over });
const full = layer('a', {
  pen: red,
  lineWidth: 1.8,
  second: { kind: 'shadow', pen: own, dx: 0.6, dy: 0.4, distance: 0 },
  pens: { marks: [{ from: 0, to: 4, pen: own }], auto: { by: 'word', order: 'cycle', pens: [black, red] } },
  frame: { height: 60, fit: true, maxSize: 20, align: 'middle', keepLines: true },
});
const doc = (id: string): Doc => ({ ...newDoc(id, 'Stifte'), pens: [own], layers: [full, layer('b'), layer('c'), layer('zu', { locked: true })] });
const now = (): Doc => useEditor.getState().doc;
const get = (id: string): Layer => now().layers.find((l) => l.id === id)!;

describe('Übertragen ist ein Schritt im Verlauf', () => {
  let n = 0;
  beforeEach(() => openDoc(doc(`d${n++}`)));

  it.each<[string, () => void]>([
    ['einfügen auf mehrere', () => (copyInk('a'), pasteInk(['b', 'c'], x))],
    ['Pipette', () => pickInk('a', ['b'], x)],
    ['auf alle Ebenen', () => pickInk('a', null, x)],
    ['Stift setzen', () => setPen(null, own, x)],
    ['überall ersetzen', () => replaceEverywhere(own, black, x)],
    ['eigener Stift dazu', () => addPen({ ...own, name: 'Zweiter' }, x)],
    ['eigener Stift weg', () => dropPen(own, x)],
  ])('%s', (_, run) => {
    const before = now();
    run();
    expect(now()).not.toEqual(before);
    expect(get('zu')).toEqual(before.layers[3]);
    expect(useEditor.getState().past).toHaveLength(1);
    undo();
    expect(now()).toEqual(before);
  });
  it('überträgt Stift, Stärke, Zweitstrich und Automatik, aber keine Textstellen', () => {
    copyInk('a');
    pasteInk(['b'], x);
    expect(get('b')).toMatchObject({ pen: red, lineWidth: 1.8, second: full.second, pens: { marks: [], auto: full.pens!.auto } });
    expect(get('c')).toEqual(layer('c'));
  });
});

describe('Speichern', () => {
  it('Projekt mit allen Stiftangaben kommt unverändert zurück', async () => {
    const d = doc('rund');
    expect(check(document, JSON.parse(JSON.stringify(d)), 'doc')).toEqual(d);
    expect((await readFile(await exportProject(d), () => Promise.resolve(null))).docs).toEqual([d]);
  });
  it.each<[string, Partial<LayerBase & TextLayer>]>([
    ['Stellen überschneiden sich', { pens: { marks: [{ from: 0, to: 4, pen: own }, { from: 3, to: 6, pen: red }], auto: null } }],
    ['leere Stelle', { pens: { marks: [{ from: 2, to: 2, pen: own }], auto: null } }],
    ['Tempo zu hoch', { pen: { ...red, speed: 5000 } }],
    ['Farbe ist keine', { pen: { ...red, color: 'url(x)' } }],
    ['Strichstärke unendlich', { lineWidth: Infinity }],
    ['unbekannte Stiftart', { pen: { ...red, kind: 'laser' as never } }],
  ])('weist ab: %s', (_, over) => expect(() => check(document, { ...doc('x'), layers: [layer('a', over)] }, 'doc')).toThrow());
});

describe('Drucker', () => {
  it('Versatz gilt je Drucker und überlebt den Neustart', async () => {
    await putPrinter({ ...activePrinter(), offset: { dx: -2, dy: 1 }, measuredAt: '2026-12-27T00:00:00Z' });
    await putPrinter({ id: 'zwei', name: 'Büro', machine: 'A2L', offset: { dx: 0.5, dy: 0 }, measuredAt: null });
    expect(printerOffset()).toEqual({ dx: -2, dy: 1 });
    await choosePrinter('zwei');
    const saved = usePrinters.getState();
    usePrinters.setState({ printers: [], active: '' });
    await loadPrinters();
    expect(usePrinters.getState()).toEqual(saved);
    expect(printerOffset()).toEqual({ dx: 0.5, dy: 0 });
    await dropPrinter('zwei');
    expect(printerOffset()).toEqual({ dx: -2, dy: 1 });
    await dropPrinter('a2l');
    expect(usePrinters.getState().printers).toHaveLength(1);
  });
  it.each([{ printers: [], active: 'a' }, { printers: [{ id: 'a', name: '', machine: 'A2L', offset: { dx: 900, dy: 0 }, measuredAt: null }], active: 'a' }, 'kaputt'])('Unlesbares gilt als nicht eingemessen', async (raw) => {
    await setMeta('printers', raw);
    await loadPrinters();
    expect(printerOffset()).toEqual({ dx: 0, dy: 0 });
  });
});
