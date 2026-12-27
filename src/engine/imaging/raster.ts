import type { Point, Stroke } from '../types.ts';

/** Einkanalbild, Zeilen von oben nach unten. */
export interface Field {
  data: Float32Array;
  w: number;
  h: number;
}

export const field = (w: number, h: number, fill = 0): Field => {
  const data = new Float32Array(w * h);
  if (fill) data.fill(fill);
  return { data, w, h };
};

/** Deckung 0..1 einer Linie mit runden Enden, kantengeglättet. Pixelmitte liegt bei +0,5. */
export function drawLine(f: Field, pts: readonly Point[], width: number | ((i: number) => number)): void {
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1]!;
    const [bx, by] = pts[i]!;
    const ra = (typeof width === 'number' ? width : width(i - 1)) / 2;
    const rb = (typeof width === 'number' ? width : width(i)) / 2;
    const r = Math.max(ra, rb) + 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r));
    const x1 = Math.min(f.w - 1, Math.ceil(Math.max(ax, bx) + r));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r));
    const y1 = Math.min(f.h - 1, Math.ceil(Math.max(ay, by) + r));
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
        const half = ra + (rb - ra) * t;
        // Haarlinien unter einem Pixel werden heller statt breiter.
        const cover = Math.min(Math.min(1, half * 2), Math.max(0, half + 0.5 - d));
        const at = y * f.w + x;
        if (cover > f.data[at]!) f.data[at] = cover;
      }
    }
  }
}

/** Flächenfüllung mit exakter waagerechter Deckung und vier Unterzeilen je Pixel. */
export function fillPolygons(f: Field, polys: readonly Stroke[], rule: 'nonzero' | 'evenodd' = 'nonzero'): void {
  const SUB = 4;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of polys)
    for (const [, y] of p) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(f.h - 1, Math.floor(maxY));
  if (!(y0 <= y1)) return;
  const buckets: [number, number, number, number, number][][] = Array.from({ length: y1 - y0 + 1 }, () => []);
  for (const p of polys) {
    for (let i = 0; i < p.length; i++) {
      const [ax, ay] = p[i]!;
      const [bx, by] = p[(i + 1) % p.length]!;
      if (ay === by) continue;
      const edge: [number, number, number, number, number] = ay < by ? [ax, ay, bx, by, 1] : [bx, by, ax, ay, -1];
      const from = Math.max(y0, Math.floor(edge[1]));
      const to = Math.min(y1, Math.floor(edge[3]));
      for (let y = from; y <= to; y++) buckets[y - y0]!.push(edge);
    }
  }
  const row = new Float32Array(f.w);
  for (let y = y0; y <= y1; y++) {
    row.fill(0);
    for (let s = 0; s < SUB; s++) {
      const yy = y + (s + 0.5) / SUB;
      const hits: [number, number][] = [];
      for (const [ax, ay, bx, by, dir] of buckets[y - y0]!) if (ay <= yy && by > yy) hits.push([ax + ((yy - ay) / (by - ay)) * (bx - ax), dir]);
      hits.sort((a, b) => a[0] - b[0]);
      let wind = 0;
      for (let i = 0; i + 1 < hits.length; i++) {
        wind += rule === 'nonzero' ? hits[i]![1] : 1;
        if (rule === 'nonzero' ? wind !== 0 : wind % 2 === 1) addSpan(row, hits[i]![0], hits[i + 1]![0], 1 / SUB);
      }
    }
    for (let x = 0; x < f.w; x++) {
      const at = y * f.w + x;
      if (row[x]! > f.data[at]!) f.data[at] = Math.min(1, row[x]!);
    }
  }
}

function addSpan(row: Float32Array, from: number, to: number, weight: number): void {
  const a = Math.max(0, from);
  const b = Math.min(row.length, to);
  if (b <= a) return;
  const ia = Math.floor(a);
  const ib = Math.min(row.length - 1, Math.floor(b));
  if (ia === ib) {
    row[ia]! += (b - a) * weight;
    return;
  }
  row[ia]! += (ia + 1 - a) * weight;
  for (let x = ia + 1; x < ib; x++) row[x]! += weight;
  row[ib]! += (b - ib) * weight;
}

export interface Rgba {
  data: Uint8ClampedArray | Uint8Array;
  w: number;
  h: number;
}

export const blankRgba = (w: number, h: number, rgb: readonly [number, number, number] = [255, 255, 255]): Rgba => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
  return { data, w, h };
};

/** Trägt eine Farbe mit der Deckung des Feldes auf. */
export function paint(img: Rgba, cover: Field, rgb: readonly [number, number, number], opacity = 1): void {
  for (let i = 0; i < cover.data.length; i++) {
    const a = cover.data[i]! * opacity;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) img.data[i * 4 + c] = Math.round(img.data[i * 4 + c]! * (1 - a) + rgb[c]! * a);
  }
}
