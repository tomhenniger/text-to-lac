import { label, number, type Param } from '../params.ts';
import type { Point, Stroke } from '../types.ts';

/** Blattmaße, wie sie fast jeder Generator braucht. */
export const sizeParams = (w = 180, h = 180): Param[] => [
  number('w', label('Breite', 'Width'), 20, 300, 1, w, 'mm'),
  number('h', label('Höhe', 'Height'), 20, 255, 1, h, 'mm'),
];
export const seedParam: Param = number('seed', label('Startwert', 'Seed'), 1, 9999, 1, 1, '', {
  hint: label('Anderer Wert, anderes Bild; gleicher Wert, gleiches Bild.', 'Different value, different picture; same value, same picture.'),
});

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
