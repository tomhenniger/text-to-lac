import type { Point, Stroke } from '../types.ts';
import type { Field } from './raster.ts';

/**
 * Höhenlinien nach Marching Squares als geschlossene Züge (erster Punkt = letzter). Das Feld gilt außerhalb als
 * `outside`, damit auch Flächen am Bildrand geschlossen sind. Koordinaten in Pixeln, Pixelmitte bei +0,5.
 */
export function contours(f: Field, level: number, outside = 0): Stroke[] {
  const w = f.w + 2;
  const h = f.h + 2;
  const at = (x: number, y: number): number => (x < 1 || y < 1 || x > f.w || y > f.h ? outside : f.data[(y - 1) * f.w + x - 1]!) - level;
  // Jede Gitterkante trägt höchstens einen Schnittpunkt: waagerecht 2·i, senkrecht 2·i+1.
  const next = new Map<number, number[]>();
  const point = new Map<number, Point>();
  const cross = (x: number, y: number, vertical: boolean): number => {
    const id = (y * w + x) * 2 + (vertical ? 1 : 0);
    if (!point.has(id)) {
      const a = at(x, y);
      const b = vertical ? at(x, y + 1) : at(x + 1, y);
      const t = a / (a - b);
      point.set(id, vertical ? [x - 0.5, y - 0.5 + t] : [x - 0.5 + t, y - 0.5]);
    }
    return id;
  };
  const link = (a: number, b: number): void => {
    for (const [p, q] of [[a, b], [b, a]] as const) {
      const list = next.get(p);
      if (list) list.push(q);
      else next.set(p, [q]);
    }
  };
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const tl = at(x, y) > 0;
      const tr = at(x + 1, y) > 0;
      const br = at(x + 1, y + 1) > 0;
      const bl = at(x, y + 1) > 0;
      const code = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const top = (): number => cross(x, y, false);
      const bottom = (): number => cross(x, y + 1, false);
      const left = (): number => cross(x, y, true);
      const right = (): number => cross(x + 1, y, true);
      if (code === 5 || code === 10) {
        // Sattel: Die Mitte entscheidet, welche Ecken verbunden sind.
        const middle = at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1) > 0;
        if ((code === 5) === middle) {
          link(top(), left());
          link(bottom(), right());
        } else {
          link(top(), right());
          link(bottom(), left());
        }
      } else if (tl !== tr && bl !== br) link(top(), bottom());
      else if (tl !== bl && tr !== br) link(left(), right());
      else if (tl !== tr) link(top(), tl !== bl ? left() : right());
      else link(bottom(), tl !== bl ? left() : right());
    }
  const seen = new Set<number>();
  const out: Stroke[] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const s: Stroke = [];
    let cur: number | undefined = start;
    while (cur !== undefined) {
      seen.add(cur);
      s.push(point.get(cur)!);
      cur = next.get(cur)!.find((n) => !seen.has(n));
    }
    if (s.length > 2) out.push([...s, s[0]!]);
  }
  return out;
}
