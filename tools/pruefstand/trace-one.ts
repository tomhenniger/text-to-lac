import { mkdirSync, writeFileSync } from 'node:fs';
import { homography } from '../../src/engine/imaging/homography.ts';
import { shrink, unwarp } from '../../src/engine/imaging/image.ts';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { blankRgba, drawLine, field, paint } from '../../src/engine/imaging/raster.ts';
import { traceImage } from '../../src/engine/trace/auto.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { DRAWINGS, renderDrawing } from '../../tests/support/drawings.ts';
import { legacyLineart } from '../../tests/support/legacy.ts';
import { compare } from '../../tests/support/metric.ts';
import { drawStrokes, sheet } from '../../tests/support/overlay.ts';

export interface TraceScore {
  mean: number;
  p95: number;
  strokes: number;
  turn: number;
  ms: number;
}
export interface TraceResult {
  id: string;
  title: string;
  truth: number;
  turnTruth: number;
  v1: TraceScore;
  v2: TraceScore;
}

export async function runDrawing(index: number): Promise<TraceResult> {
  const scene = DRAWINGS[index]!;
  const { image, corners } = renderDrawing(scene, index);
  const truth = scene.layers.flatMap((l) => l.strokes);
  // v1 kann nicht entzerren; es bekommt das fertig entzerrte Bild, sonst mäße der Vergleich nur die Perspektive.
  const w = 1800;
  const h = Math.round((w * scene.h) / scene.w);
  const flat = unwarp(image, homography([[0, 0], [w, 0], [w, h], [0, h]], corners.map(([x, y]): Point => [x * image.w, y * image.h]))!, w, h);
  let t = performance.now();
  const old = legacyLineart(shrink(flat, 900), scene.w, scene.h);
  const msOld = performance.now() - t;
  t = performance.now();
  const drawing = traceImage(image, { width: scene.w, corners, params: { pens: scene.layers.length > 1 && scene.id === 'farben' ? 3 : 1 } });
  const msNew = performance.now() - t;
  const now = drawing.groups.flatMap((g) => g.strokes).map((s) => s.map(([x, y]): Point => [x, (y * scene.h) / drawing.h]));

  const score = (r: Stroke[], ms: number): TraceScore & { turnTruth: number } => {
    const c = compare(truth, r, false, 0.4);
    return { mean: c.mean, p95: c.p95, strokes: r.length, turn: c.turnResult, turnTruth: c.turnTruth, ms };
  };
  const S = 7;
  const picture = (r: Stroke[], colors?: string[]) => {
    const img = blankRgba(Math.round(scene.w * S), Math.round(scene.h * S));
    for (const l of scene.layers) {
      const f = field(img.w, img.h);
      for (const s of l.strokes) drawLine(f, s.map(([x, y]) => [x * S, y * S]), l.ink.width * S);
      paint(img, f, [205, 205, 205]);
    }
    if (colors) drawing.groups.forEach((g, i) => drawStrokes(img, g.strokes, ([x, y]) => [x * S, y * S], 2, [1, 3, 5].map((k) => parseInt(colors[i]!.slice(k, k + 2), 16)) as [number, number, number]));
    else drawStrokes(img, r, ([x, y]) => [x * S, y * S], 1.8);
    return img;
  };
  const out = new URL('../../.pruefstand/', import.meta.url);
  mkdirSync(out, { recursive: true });
  const tiles = [picture(old), picture(now)];
  if (scene.id === 'farben') tiles.push(picture(now, drawing.groups.map((g) => g.color!)));
  writeFileSync(new URL(`trace-${scene.id}.png`, out), await encodePng(sheet(tiles, 2)));
  const a = score(old, msOld);
  return { id: scene.id, title: scene.title, truth: truth.length, turnTruth: a.turnTruth, v1: a, v2: score(now, msNew) };
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(await runDrawing(Number(process.argv[2]))));
