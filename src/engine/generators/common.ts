import { bbox, mapStrokes } from '../geometry.ts';
import { label as L, number, type NumberParam, type Param, type ParamValues, select, type SelectParam } from '../params.ts';
import type { Drawing, Point, Stroke } from '../types.ts';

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

/** Blattmaße, wie sie fast jeder Generator braucht. */
export const sizeParams = (w = 180, h = 180): Param[] => [
  number('w', L('Breite', 'Width'), 20, 300, 1, w, 'mm'),
  number('h', L('Höhe', 'Height'), 20, 255, 1, h, 'mm'),
];
export const seedParam: Param = number('seed', L('Startwert', 'Seed'), 1, 9999, 1, 1, '', {
  hint: L('Anderer Wert, anderes Bild; gleicher Wert, gleiches Bild.', 'Different value, different picture; same value, same picture.'),
});

/** Neue Zeichnungen folgen der Schreibsprache (`startValues`), gespeicherte behalten das Komma. */
export const decimalParam = (extra: Pick<Param, 'visibleIf'> = {}): SelectParam => select('lang', L('Dezimalzeichen', 'Decimal mark'), [['de', 'Komma: 0,5', 'Comma: 0,5'], ['en', 'Punkt: 0.5', 'Point: 0.5']], 'de', extra);
export const decimal = (n: string, p: ParamValues): string => (p.lang === 'en' ? n : n.replace('.', ','));

export const rectangle = (x: number, y: number, w: number, h: number): Stroke => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];

/** Bogen mit so vielen Punkten, dass der Fehler unter 0,02 mm bleibt. */
export function arc(cx: number, cy: number, r: number, from: number, to: number): Stroke {
  const step = 2 * Math.acos(Math.max(0, 1 - 0.02 / Math.max(0.03, r)));
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / step));
  return Array.from({ length: n + 1 }, (_, i): Point => {
    const a = from + ((to - from) * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}
export const circle = (cx: number, cy: number, r: number): Stroke => arc(cx, cy, r, 0, 2 * Math.PI);

/** Rundet Ecken ab, indem jede durch zwei Punkte auf ihren Kanten ersetzt wird. */
export function chaikin(s: Stroke, rounds: number, closed: boolean): Stroke {
  let cur = closed ? s.slice(0, -1) : s;
  for (let k = 0; k < rounds; k++) {
    const next: Stroke = closed ? [] : [cur[0]!];
    const n = cur.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [ax, ay] = cur[i]!;
      const [bx, by] = cur[(i + 1) % n]!;
      next.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    if (!closed) next.push(cur[n - 1]!);
    cur = next;
  }
  return closed ? [...cur, [...cur[0]!]] : cur;
}
