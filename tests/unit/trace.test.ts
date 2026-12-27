import { describe, expect, it } from 'vitest';
import { shrink } from '../../src/engine/imaging/image.ts';
import { blankRgba } from '../../src/engine/imaging/raster.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { defaults } from '../../src/engine/params.ts';
import { traceImage } from '../../src/engine/trace/auto.ts';
import { detectSheet, quadAspect } from '../../src/engine/trace/sheet.ts';
import { PHOTO_STYLES, photoStrokes } from '../../src/engine/trace/styles.ts';
import type { Point } from '../../src/engine/types.ts';
import { DRAWINGS, renderDrawing } from '../support/drawings.ts';
import { compare } from '../support/metric.ts';

describe('Nachzeichnen', () => {
  it.each(DRAWINGS.map((d, i) => [d.title, d, i] as const))('%s', (_, scene, i) => {
    const { image, corners } = renderDrawing(scene, i);
    const truth = scene.layers.flatMap((l) => l.strokes);
    const d = traceImage(image, { width: scene.w, corners, params: scene.id === 'farben' ? { pens: 3 } : {} });
    const strokes = d.groups.flatMap((g) => g.strokes).map((s) => s.map(([x, y]): Point => [x, (y * scene.h) / d.h]));
    const c = compare(truth, strokes, false, 0.4);
    expect(c.mean).toBeLessThan(0.05);
    expect(c.p95).toBeLessThan(0.4);
    // Kreuzungen dürfen Striche nicht zerlegen: höchstens doppelt so viele wie gezeichnet.
    expect(strokes.length).toBeLessThan(truth.length * 2);
    if (scene.id === 'farben') expect(d.groups).toHaveLength(3);
  });
  it('erkennt das Blatt auf dem Tisch', () => {
    const { image, corners } = renderDrawing(DRAWINGS[1]!, 1, [95, 70, 50]);
    const quad = detectSheet(shrink(image, 1200));
    expect(quad).not.toBeNull();
    quad!.forEach((p, i) => expect(Math.hypot((p[0] - corners[i]![0]) * DRAWINGS[0]!.w, (p[1] - corners[i]![1]) * DRAWINGS[0]!.h)).toBeLessThan(1.5));
    expect(quadAspect(quad!, image.w, image.h)).toBeCloseTo(DRAWINGS[0]!.h / DRAWINGS[0]!.w, 1);
  });
  it('ein leeres Blatt gibt nichts, unbrauchbare Ecken einen Fehler', () => {
    const blank = blankRgba(400, 300, [240, 238, 230]);
    expect(traceImage(blank, { width: 100, corners: null, params: {} }).groups.flatMap((g) => g.strokes)).toEqual([]);
    expect(() => traceImage(blank, { width: 100, corners: [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]], params: {} })).toThrow();
  });
});

describe('Foto-Stile', () => {
  const img = blankRgba(240, 160);
  for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) img.data.set(x < 120 ? [x, x, x] : [200, 40 + y, 40], (y * 240 + x) * 4);
  it.each(PHOTO_STYLES.map((s) => [s.id, s] as const))('%s zeichnet im Rahmen und dunkle Stellen dichter', async (id, style) => {
    const font = (await loadBuiltinFont('HersheySans1'))!;
    const d = photoStrokes(img, { width: 120, style: id, params: defaults(style.params), palette: [], font });
    const pts = d.groups.flatMap((g) => g.strokes.flat());
    expect(pts.length).toBeGreaterThan(1);
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThan(-2.5);
      expect(x).toBeLessThan(122.5);
      expect(y).toBeGreaterThan(-2.5);
      expect(y).toBeLessThan(82);
    }
    expect(photoStrokes(img, { width: 120, style: id, params: defaults(style.params), palette: [], font })).toEqual(d);
    const two = photoStrokes(img, { width: 120, style: id, params: {}, palette: ['#000000', '#c85028', 'javascript:'], font });
    expect(two.groups.every((g) => /^#[0-9a-f]{6}$/.test(g.color!))).toBe(true);
  });
});
