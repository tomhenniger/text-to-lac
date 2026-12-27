import { bbox, mapStrokes } from '../geometry.ts';
import { label as L, number, type NumberParam } from '../params.ts';
import type { Drawing, Stroke } from '../types.ts';

export const sizeParam = (def = 120): NumberParam => number('size', L('Größe', 'Size'), 5, 300, 1, def, 'mm', { v1: 'inpSize' });
export const drawing = (strokes: Stroke[], w: number, h: number): Drawing => ({ groups: strokes.length ? [{ name: '', color: null, strokes }] : [], w, h });

/** Schiebt die Zeichnung an den Ursprung und bringt ihre längste Seite auf `size` (ohne `size` bleibt sie, wie sie ist). */
export function fit(strokes: Stroke[], size?: number): Drawing {
  const b = bbox(strokes);
  if (!b) return drawing([], 0, 0);
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const k = size === undefined || span <= 0 ? 1 : size / span;
  return drawing(mapStrokes(strokes, ([x, y]) => [(x - b.minX) * k, (y - b.minY) * k]), (b.maxX - b.minX) * k, (b.maxY - b.minY) * k);
}
