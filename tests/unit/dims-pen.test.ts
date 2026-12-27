import './dom.ts';
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Drawn, useDrawings } from '../../src/app/drawings.ts';
import { sceneItem } from '../../src/app/scene.ts';
import { summarize } from '../../src/app/summarize.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import type { Mesh } from '../../src/engine/model3d/mesh.ts';
import { penOf } from '../../src/engine/output/guard.ts';
import { buildLac } from '../../src/engine/output/lac.ts';
import { toSvg } from '../../src/engine/output/picture.ts';
import { toolSteps } from '../../src/engine/output/tools.ts';
import { newDoc, newPaper } from '../../src/engine/papers.ts';
import { drawLayer, type LayerDrawing, placeLayers, planRoute } from '../../src/engine/plot/document.ts';
import { dimInk } from '../../src/engine/plot/fill.ts';
import { layerSignature } from '../../src/engine/plot/signature.ts';
import { usedPens } from '../../src/engine/ink.ts';
import type { GeneratorLayer, Layer, LayerBase, Pen, Stroke } from '../../src/engine/types.ts';
import { hasDims, pickDims, setDimPen, showDims } from '../../src/features/studio/dims-pen.ts';
import { layerOf, toStrokes } from '../../src/features/studio/edit.ts';
import { copyPen, dropper, givePen, pastePen, penToAll } from '../../src/features/studio/pen-moves.ts';
import { setStudio, useStudio } from '../../src/features/studio/state.ts';
import { check } from '../../src/store/check.ts';
import { openDoc, select, undo, useEditor } from '../../src/store/editor.ts';
import { copyInk, pasteInk, replaceEverywhere, setPen } from '../../src/store/pens.ts';
import { document } from '../../src/store/schema.ts';

type Sheet = LayerBase & GeneratorLayer;
const black: Pen = { color: '#24272b', width: 0.4 };
const blue: Pen = { color: '#23408f', width: 0.4 };
const red: Pen = { color: '#a63a26', width: 0.7, kind: 'marker', speed: 60, name: 'Rotstift' };
const paper = newPaper('A4L');
const x = { de: 'x', en: 'x' };

let mesh: Mesh;
beforeAll(async () => {
  mesh = await loadModel(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../fixtures/winkel.3mf'))), 'w.3mf');
});
const layer = (over: Partial<Sheet> = {}, params = {}): Sheet =>
  ({ id: 'm', name: 'Winkel', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: black, process: 'draw', type: 'generator', generator: 'model', assetId: 'a', params: { layout: 'technical', hidden: 'dashed', shading: 'none', dimensions: 'all', frame: true, titleBlock: true, ...params }, ...over }) as Sheet;
const draw = (l: Layer): LayerDrawing => drawLayer(l, paper, { font: () => undefined, image: () => undefined, asset: () => ({ kind: 'mesh', mesh }) });
const docOf = (...layers: Layer[]) => ({ ...newDoc('d', '', paper), layers });
const placed = (l: Layer) => placeLayers(docOf(l), new Map([[l.id, draw(l)]]));
const bag = (groups: readonly { strokes: readonly Stroke[] }[]): string[] => groups.flatMap((g) => g.strokes.map((s) => JSON.stringify(s))).sort();
/** Farben der Objekte in der `.lac`; das Archiv ist unverdichtet. */
const lacColors = (l: Layer): string[] => [...new TextDecoder('latin1').decode(buildLac(planRoute(placed(l)))).matchAll(/"color":\s*"([\d ]+) 255"/g)].map((m) => m[1]!).sort();

describe('Zwei Stifte auf einem Ansichtenblatt', () => {
  it('teilt dieselben Striche nur auf: nichts kommt dazu, nichts fehlt', () => {
    const [plain, own] = [draw(layer()), draw(layer({ dimPen: blue }))];
    expect(bag(own.groups)).toEqual(bag(plain.groups));
    expect(bag(placed(layer({ dimPen: blue })))).toEqual(bag(placed(layer())));
  });

  it('jede Maßlinie und Zahl steht in der Gruppe der Maße, keine Kante', () => {
    const d = draw(layer());
    const dims = d.groups.filter((g) => g.dims);
    const rest = d.groups.filter((g) => !g.dims);
    expect(dims).toHaveLength(1);
    // Ohne Maße, aber in derselben Lage, bleibt genau die Zeichnung: Alle abzuwählen ändert nichts am Maßstab.
    const off = draw(layer({}, { offDims: d.sheet!.dims.map((q) => q.id).join(' ') }));
    expect(off.groups.filter((g) => g.dims)).toEqual([]);
    expect(rest.flatMap((g) => g.strokes).length).toBe(off.groups.flatMap((g) => g.strokes).length);
    // Die Gruppe der Maße besteht genau aus den Strichen der einzelnen Maße.
    expect(new Set(bag(dims))).toEqual(new Set(bag(d.sheet!.dims)));
  });

  it('ohne eigenen Stift gibt es im Export keine zweite Gruppe, mit eigenem genau einen Stiftwechsel', () => {
    expect(planRoute(placed(layer()))).toHaveLength(1);
    expect(toolSteps(planRoute(placed(layer())))).toHaveLength(1);
    const two = planRoute(placed(layer({ dimPen: red })));
    expect(two.map((g) => penOf(g).color).sort()).toEqual([black.color, red.color].sort());
    expect(two.find((g) => g.color === red.color)).toMatchObject({ penWidth: 0.7, pen: { kind: 'marker', speed: 60 } });
    expect(toolSteps(two)).toHaveLength(2);
    const svg = toSvg(two);
    expect(svg).toContain(red.color);
    expect(svg).toContain(black.color);
    expect(lacColors(layer())).toEqual(['36 39 43']);
    expect(lacColors(layer({ dimPen: red }))).toEqual(['166 58 38', '36 39 43']);
    // Zwei Blätter in denselben zwei Stiften: weiterhin ein Wechsel.
    const [a, b] = [layer({ dimPen: blue }), layer({ id: 'n', dimPen: blue })];
    expect(toolSteps(planRoute(placeLayers(docOf(a, b), new Map([['m', draw(a)], ['n', draw(b)]]))))).toHaveLength(2);
  });

  it('eine andere Farbe und das Auge rechnen nicht neu, eine andere Breite schon', () => {
    const now = layerSignature(layer(), paper);
    expect(layerSignature(layer({ dimsHidden: true }), paper)).toBe(now);
    // Auch der erste eigene Stift nicht, solange er so breit ist wie der der Zeichnung.
    const own = layerSignature(layer({ dimPen: blue }), paper);
    expect(own).toBe(now);
    expect(layerSignature(layer({ dimPen: { ...red, width: 0.4 } }), paper)).toBe(own);
    expect(layerSignature(layer({ dimPen: red }), paper)).not.toBe(own);
    expect(layerSignature(layer({ pen: { ...black, width: 0.6 }, dimPen: blue }), paper)).not.toBe(own);
  });

  it('die Breite des Maßstifts gilt nur den Maßen, die der Zeichnung nur den Kanten', () => {
    const base = draw(layer({ dimPen: blue }));
    const wide = draw(layer({ dimPen: { ...blue, width: 1 } }));
    expect(bag(wide.groups.filter((g) => g.dims))).not.toEqual(bag(base.groups.filter((g) => g.dims)));
    const iso = (d: LayerDrawing): number => d.sheet!.scale;
    expect(iso(wide)).toBe(iso(base));
  });

  it('ausgeblendet bleibt die Zeichnung, wo sie ist, und Zeit und Stifte zählen ohne Maße', () => {
    const d = draw(layer());
    const hidden = layer({ dimsHidden: true, dimPen: blue });
    expect(bag(dimInk(hidden, d.groups))).toEqual(bag(d.groups.filter((g) => !g.dims)));
    const drawn: Drawn = { drawing: d, state: 'ready', progress: null, error: null };
    const sum = (l: Layer) => summarize(docOf(l), new Map([['m', drawn]]));
    expect(sum(hidden).pens.map((p) => p.color)).toEqual([black.color]);
    expect(sum(hidden).strokes).toBeLessThan(sum(layer()).strokes);
    expect(sum(layer({ dimPen: blue })).pens.map((p) => p.color).sort()).toEqual([blue.color, black.color]);
    expect(sceneItem(hidden, drawn).groups).toHaveLength(1);
    expect(sceneItem(layer({ dimPen: blue }), drawn).groups.map((g) => g.color ?? g.pen?.color ?? black.color).sort()).toEqual([blue.color, black.color]);
  });

  it('Schatten: verborgene Maße werfen keinen', () => {
    const second = { kind: 'shadow' as const, pen: { color: '#dddddd', width: 0.4 }, dx: 0.5, dy: 0.5, distance: 0 };
    const count = (l: Layer): number => placed(l).filter((g) => g.color === '#dddddd').flatMap((g) => g.strokes).length;
    expect(count(layer({ second, dimsHidden: true }))).toBeLessThan(count(layer({ second })));
    expect(count(layer({ second, dimsHidden: true }))).toBeGreaterThan(0);
  });
});

describe('Dateiformat', () => {
  const back = (l: unknown): Layer => check(document, JSON.parse(JSON.stringify({ ...docOf(), layers: [l] }))).layers[0]!;
  it('behält Stift und Auge der Maße, ältere Dateien bleiben unverändert', () => {
    const l = layer({ dimPen: red, dimsHidden: true });
    expect(back(l)).toEqual(l);
    expect(back(layer())).toEqual(layer());
    expect(JSON.stringify(back(layer()))).not.toContain('dimPen');
  });
  it('lehnt einen kaputten Stift ab', () => {
    expect(() => back({ ...layer(), dimPen: { color: 'blau', width: 1 } })).toThrow();
    expect(() => back({ ...layer(), dimsHidden: 'ja' })).toThrow();
  });
});

describe('Bedienen', () => {
  const qr = (id: string, pen = black): Layer => ({ id, name: id, visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen, process: 'draw', type: 'generator', generator: 'qr', assetId: null, params: {} });
  const dimPen = (id = 'm'): Pen | undefined => (layerOf(id) as Sheet).dimPen;
  let n = 0;
  beforeEach(async () => {
    await openDoc({ ...docOf(layer(), qr('q', red), layer({ id: 'n', name: 'Zweites', dimPen: red })), id: `dims${n++}` });
    setStudio({ dims: null, pipette: false });
  });

  it('die Maße gelten als gemeint, bis etwas anderes gewählt wird', () => {
    pickDims('m');
    expect(useStudio.getState().dims).toBe('m');
    expect(useEditor.getState().selection).toEqual(['m']);
    setDimPen('m', blue);
    expect(useStudio.getState().dims).toBe('m');
    select(['m']);
    expect(useStudio.getState().dims).toBeNull();
    pickDims('m');
    select(['q']);
    expect(useStudio.getState().dims).toBeNull();
  });

  it('ohne Maße gibt es keine Zeile', () => {
    expect(hasDims(layer())).toBe(true);
    expect(hasDims(layer({}, { dimensions: 'none' }))).toBe(false);
    expect(hasDims(layer({}, { layout: 'single' }))).toBe(false);
    expect(hasDims(qr('q'))).toBe(false);
  });

  it('Stift geben, zurücksetzen und widerrufen', () => {
    pickDims('m');
    givePen(blue);
    expect(dimPen()).toEqual(blue);
    expect(layerOf('m')!.pen).toEqual(black);
    setDimPen('m', undefined);
    expect(dimPen()).toBeUndefined();
    undo();
    expect(dimPen()).toEqual(blue);
    undo();
    expect(dimPen()).toBeUndefined();
  });

  it('das Auge ist ein Schritt und geht auch bei gesperrter Ebene', () => {
    showDims('m', false);
    expect(layerOf('m')).toMatchObject({ dimsHidden: true });
    showDims('m', true);
    expect(JSON.stringify(layerOf('m'))).toBe(JSON.stringify(layer()));
  });

  it('kopieren und einsetzen zwischen Maßen und Ebenen', () => {
    pickDims('n');
    copyPen();
    pickDims('m');
    pastePen();
    expect(dimPen()).toEqual(red);
    select(['m']);
    pastePen();
    expect(layerOf('m')!.pen).toEqual(red);
    // Von Blatt zu Blatt gehen beide Stifte mit.
    setPen(['m'], blue, x);
    copyInk('m');
    pasteInk(['n'], x);
    expect(layerOf('n')).toMatchObject({ pen: blue, dimPen: red });
  });

  it('Pipette: nimmt den Stift der Maße auf und gibt ihn weiter', () => {
    select(['q']);
    setPen(['q'], blue, x);
    dropper('n', false, true);
    expect(layerOf('q')!.pen).toEqual(red);
    pickDims('m');
    dropper('n', false);
    expect(dimPen()).toEqual(black);
    dropper('n', true, true);
    expect(dimPen('n')).toEqual(black);
    expect(layerOf('n')!.pen).toEqual(black);
  });

  it('auf alle Ebenen: die eigene Zeichnung behält ihren Stift', () => {
    pickDims('n');
    penToAll();
    expect(useEditor.getState().doc.layers.map((l) => l.pen.color)).toEqual([red.color, red.color, black.color]);
  });

  it('„überall ersetzen“ und die Liste der Stifte kennen die Maße', () => {
    expect(usedPens(useEditor.getState().doc)).toContainEqual(red);
    replaceEverywhere(red, blue, x);
    expect(dimPen('n')).toEqual(blue);
  });

  it('in Striche umwandeln ergibt je Stift eine Ebene, die Maße heißen auch so', () => {
    const put = (id: string): void => useDrawings.setState((s) => ({ byLayer: new Map(s.byLayer).set(id, { drawing: draw(layerOf(id)!), state: 'ready', progress: null, error: null }) }));
    put('n');
    toStrokes(['n']);
    const made = useEditor.getState().doc.layers.slice(2);
    expect(made.map((l) => [l.name, l.pen.color, l.visible])).toEqual([['Zweites', black.color, true], ['Zweites · Maße', red.color, true]]);
    undo();
    // Ausgeblendetes geht nicht verloren, bleibt aber unsichtbar.
    showDims('n', false);
    put('n');
    toStrokes(['n']);
    expect(useEditor.getState().doc.layers.slice(2).map((l) => l.visible)).toEqual([true, false]);
    // Derselbe Stift: weiterhin eine Ebene.
    put('m');
    toStrokes(['m']);
    expect(useEditor.getState().doc.layers.filter((l) => l.name.startsWith('Winkel'))).toHaveLength(1);
  });
});
