import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { bbox, strokeLength } from '../../src/engine/geometry.ts';
import { orderStrokes, travel } from '../../src/engine/linking.ts';
import { toPng } from '../../src/engine/output/picture.ts';
import type { Stroke } from '../../src/engine/types.ts';

/** Striche mit echter Stiftbreite als PNG, dazu die Kennzahlen nach dem Ordnen. */
export async function plot(file: string, strokes: readonly Stroke[], pen: number, pxPerMm = 8, margin = 5): Promise<PlotStats> {
  const b = bbox(strokes) ?? { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const frame = { x: b.minX - margin, y: b.minY - margin, w: b.maxX - b.minX + margin * 2, h: b.maxY - b.minY + margin * 2 };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, await toPng([{ layerId: 'x', name: 'x', color: '#1a2340', penWidth: pen, process: 'draw', strokes: [...strokes] }], pxPerMm, frame));
  return stats(strokes);
}

export interface PlotStats {
  strokes: number;
  drawn: number;
  travel: number;
}
export function stats(strokes: readonly Stroke[]): PlotStats {
  const ordered = orderStrokes(strokes);
  return { strokes: ordered.length, drawn: Math.round(ordered.reduce((a, s) => a + strokeLength(s), 0)), travel: Math.round(travel(ordered)) };
}
