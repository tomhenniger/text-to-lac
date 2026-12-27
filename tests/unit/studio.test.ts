import './dom.ts';
import { describe, expect, it } from 'vitest';
import { newLayer } from '../../src/app/layers.ts';
import { DEFAULT_STYLE, type FontFace, makeFace, V1_METRICS } from '../../src/engine/font/face.ts';
import { GENERATORS } from '../../src/engine/generators/index.ts';
import { bbox, mapStrokes, transformer } from '../../src/engine/geometry.ts';
import { newPaper } from '../../src/engine/papers.ts';
import { drawLayer, type Sources } from '../../src/engine/plot/document.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import { layoutText } from '../../src/engine/text/layout.ts';
import { faceLettering } from '../../src/engine/text/lettering.ts';
import { traceImage } from '../../src/engine/trace/auto.ts';
import type { Glyph, Layer, Stroke } from '../../src/engine/types.ts';
import { flipLayer } from '../../src/features/studio/edit.ts';
import { GROUPS } from '../../src/features/studio/gallery.tsx';
import { type Bezier, curveOf, insertAnchor, isSmooth, nearest, removeAnchors, setHandle, toggleSmooth } from '../../src/features/studio/nodes.ts';
import { fieldIndex } from '../../src/features/studio/text-pens.ts';
import { moveStop, stopAt, stopsOf } from '../../src/features/studio/text-layout.ts';

const glyph = (id: string): Glyph => ({ id, advance: 500, position: 'any', source: 'screen', strokes: [[[50, 0], [250, 480], [450, 0]]] });
const face: FontFace = makeFace({ id: 't', name: { de: 't', en: 't' }, kind: 'hand', metrics: V1_METRICS, spaceWidth: 280, glyphs: new Map([...'abcdefghijklmnop'].map((k) => [k, [glyph(k)]])), style: DEFAULT_STYLE });
const none: Sources = { face: () => null, image: () => null, asset: () => null } as unknown as Sources;
const paper = newPaper('A4P');

describe('Knoten', () => {
  const b: Bezier = { kind: 'bezier', closed: false, color: null, anchors: [{ x: 0, y: 0, in: null, out: [10, 0] }, { x: 30, y: 30, in: [0, -10], out: null }] };
  const at = (c: Bezier): number[] => bbox([curveOf(c)] as Stroke[]) ? Object.values(bbox([curveOf(c)] as Stroke[])!).map((v) => Math.round(v * 10) / 10) : [];
  it('fügt einen Anker ein, ohne die Kurve zu ändern, und nimmt ihn wieder weg', () => {
    const hit = nearest(b, [20, 10]);
    const more = insertAnchor(b, hit.segment, hit.t);
    expect(more.anchors).toHaveLength(3);
    expect(isSmooth(more.anchors[1]!)).toBe(true);
    expect(at(more)).toEqual(at(b));
    for (const p of curveOf(more)) expect(nearest(b, p).distance).toBeLessThan(0.1);
    expect(removeAnchors(more, [1])!.anchors).toHaveLength(2);
    expect(removeAnchors(b, [0, 1])).toBeNull();
  });
  it('dreht an glatten Ankern den zweiten Griff mit, an Ecken nicht', () => {
    const smooth = toggleSmooth({ ...b, anchors: [...b.anchors, { x: 60, y: 0, in: null, out: null }] }, [1], true);
    expect(isSmooth(smooth.anchors[1]!)).toBe(true);
    expect(isSmooth(setHandle(smooth, 1, 'out', [0, 12], false).anchors[1]!)).toBe(true);
    expect(isSmooth(setHandle(smooth, 1, 'out', [0, 12], true).anchors[1]!)).toBe(false);
    expect(toggleSmooth(smooth, [1], false).anchors[1]).toMatchObject({ in: null, out: null });
  });
});

describe('Schreibmarke', () => {
  const layer = newTextLayer('abc def\nghi', face, { width: null });
  const stops = stopsOf(layer, layoutText(layer, face));
  it('hat vor jedem Zeichen und am Ende eine Stelle', () => {
    expect(stops).toHaveLength(12);
    expect(stops.map((s) => s.line)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
    for (let i = 1; i < 8; i++) expect(stops[i]!.x).toBeGreaterThan(stops[i - 1]!.x);
  });
  it('findet die Stelle unter dem Punkt und geht Zeilen auf und ab', () => {
    stops.forEach((s, i) => expect(stopAt(stops, [s.x, (s.top + s.bottom) / 2])).toBe(i));
    expect(moveStop(stops, 1, 'down')).toBe(9);
    expect(moveStop(stops, 9, 'up')).toBe(1);
    expect([moveStop(stops, 2, 'end'), moveStop(stops, 10, 'start')]).toEqual([7, 8]);
  });
  it('kommt mit leerem Text aus', () => {
    const empty = newTextLayer('', face, { width: 50 });
    expect(stopsOf(empty, layoutText(empty, face))).toHaveLength(1);
  });
  it('rechnet zwischen Zeichen und Feld um, auch bei Emoji', () => {
    expect([fieldIndex('a👍b', 0), fieldIndex('a👍b', 1), fieldIndex('a👍b', 2)]).toEqual([0, 1, 3]);
  });
});

describe('Spiegeln', () => {
  const box = (l: Layer) => bbox(drawLayer(l, paper, none).groups.flatMap((g) => mapStrokes(g.strokes, transformer(l.transform))))!;
  const same = (a: object, b: object): void => Object.values(a).forEach((v, i) => expect(v).toBeCloseTo(Object.values(b)[i] as number, 1));
  const mandala = GENERATORS.find((g) => g.id === 'letter')!;
  const layers: Layer[] = [
    newLayer({ type: 'path', paths: [{ kind: 'line', color: null, points: [[5, 5], [30, 8], [25, 40]] }] }, 'Pfad', { x: 20, y: 30, rotation: 25 }),
    newLayer({ type: 'generator', generator: mandala.id, assetId: null, params: {} }, 'Generator', { x: 40, y: 10, rotation: 15, scale: 0.5 }),
  ];
  for (const l of layers)
    for (const axis of ['x', 'y'] as const)
      it(`${l.name} bleibt an Ort und Stelle und ist nach zweimal wie vorher, ${axis}`, () => {
        const b = box(l);
        const w = drawLayer(l, paper, none).w;
        const once = flipLayer(l, b, w, axis);
        same(box(once), b);
        expect(JSON.stringify(drawLayer(once, paper, none).groups)).not.toBe(JSON.stringify(drawLayer(l, paper, none).groups));
        const twice = flipLayer(once, b, w, axis);
        same(box(twice), b);
        expect(twice.mirrored).toBeFalsy();
        expect(twice.transform.rotation).toBeCloseTo(l.transform.rotation, 5);
      });
});

it('zeigt jeden Generator genau einmal in der Übersicht', () => {
  expect(GROUPS.flatMap(([, ids]) => [...ids] as string[]).sort()).toEqual(GENERATORS.map((g) => g.id).sort());
});

it('beschriftet in einer eigenen Schrift', () => {
  const { strokes, width } = faceLettering(face)('abc', 5);
  expect(strokes).toHaveLength(3);
  expect(width).toBeGreaterThan(5);
});

it('schließt Lücken beim Nachzeichnen nur auf Wunsch', () => {
  const [w, h] = [400, 100];
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let x = 40; x < 360; x++) if (x < 197 || x > 202) for (let y = 48; y < 53; y++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
  const lines = (gaps: number): number => traceImage({ w, h, data } as Parameters<typeof traceImage>[0], { width: 100, corners: null, params: { gaps } } as Parameters<typeof traceImage>[1]).groups.flatMap((g) => g.strokes).length;
  expect([lines(0), lines(3)]).toEqual([2, 1]);
});
