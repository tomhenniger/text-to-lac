import { type Box, bbox, strokeLength } from './geometry.ts';
import type { Point, Stroke } from './types.ts';

export interface Shape {
  lines: readonly Stroke[];
  /** Geschlossener Umriss, der alles Dahinterliegende verdeckt. */
  cover?: Stroke;
}

function inside([x, y]: Point, poly: Stroke): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

/**
 * Formen übereinanderlegen, die vorderste zuerst: Striche verschwinden, wo eine vordere Form liegt.
 * `step` ist die Genauigkeit entlang der Striche; Reste unter `least` fallen weg.
 */
export function layOver(shapes: readonly Shape[], step: number, least: number): Stroke[] {
  const front: { box: Box; poly: Stroke }[] = [];
  const out: Stroke[] = [];
  for (const shape of shapes) {
    for (const s of shape.lines) {
      const b = bbox([s]);
      if (!b) continue;
      const near = front.filter((f) => f.box.minX < b.maxX && f.box.maxX > b.minX && f.box.minY < b.maxY && f.box.maxY > b.minY);
      if (!near.length) {
        out.push(s);
        continue;
      }
      const hidden = (p: Point): boolean =>
        near.some((f) => p[0] > f.box.minX && p[0] < f.box.maxX && p[1] > f.box.minY && p[1] < f.box.maxY && inside(p, f.poly));
      let cur: Stroke = [];
      const flush = (): void => {
        if (cur.length > 1 && strokeLength(cur) >= least) out.push(cur);
        cur = [];
      };
      let was = hidden(s[0]!);
      if (!was) cur.push(s[0]!);
      for (let i = 1; i < s.length; i++) {
        const [a, c] = [s[i - 1]!, s[i]!];
        const n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / step));
        for (let k = 1; k <= n; k++) {
          const at = (t: number): Point => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
          const p = at(k / n);
          const now = hidden(p);
          if (now !== was) {
            // Übergang durch Halbieren genau treffen.
            let [u, v] = [(k - 1) / n, k / n];
            for (let q = 0; q < 8; q++) {
              const m = (u + v) / 2;
              if (hidden(at(m)) === was) u = m;
              else v = m;
            }
            cur.push(at(was ? v : u));
            if (now) flush();
          }
          if (!now && k === n) cur.push(p);
          was = now;
        }
      }
      flush();
    }
    if (shape.cover) {
      const box = bbox([shape.cover]);
      if (box) front.push({ box, poly: shape.cover });
    }
  }
  return out;
}
