import { dist } from './geometry.ts';
import type { Point, Stroke } from './types.ts';

/** Gleichmäßiges Raster über Punkte, für Nachbarn im Umkreis. */
class PointHash {
  readonly #cells = new Map<number, number[]>();
  readonly #size: number;
  constructor(size: number) {
    this.#size = size;
  }
  #key(cx: number, cy: number): number {
    return (cx + 0x100000) * 0x200000 + (cy + 0x100000);
  }
  add(p: Point, id: number): void {
    const k = this.#key(Math.floor(p[0] / this.#size), Math.floor(p[1] / this.#size));
    const c = this.#cells.get(k);
    if (c) c.push(id);
    else this.#cells.set(k, [id]);
  }
  *near(p: Point): Iterable<number> {
    const cx = Math.floor(p[0] / this.#size);
    const cy = Math.floor(p[1] / this.#size);
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) yield* this.#cells.get(this.#key(x, y)) ?? [];
  }
}

/** Richtung, in der ein Strich sein Ende verlässt; über eine kurze Strecke gemittelt. */
function heading(s: Stroke, atEnd: boolean, reach: number): Point {
  const n = s.length;
  const end = s[atEnd ? n - 1 : 0]!;
  let from = s[atEnd ? n - 2 : 1]!;
  for (let i = 1; i < n; i++) {
    from = s[atEnd ? n - 1 - i : i]!;
    if (dist(from, end) >= reach) break;
  }
  const l = dist(from, end) || 1;
  return [(end[0] - from[0]) / l, (end[1] - from[1]) / l];
}

/**
 * Verbindet Striche, deren Enden höchstens `tol` auseinanderliegen, zu möglichst langen Zügen. An Kreuzungen
 * gewinnt die geradeste Fortsetzung. `minCos` begrenzt den Knick (-1 = jeder, 0,7 = höchstens 45°).
 */
export function linkStrokes(input: readonly Stroke[], tol: number, minCos = -1): Stroke[] {
  const strokes = input.filter((s) => s.length > 1);
  const hash = new PointHash(Math.max(tol, 1e-6));
  const at = (e: number): Point => {
    const s = strokes[e >> 1]!;
    return e & 1 ? s[s.length - 1]! : s[0]!;
  };
  const heads: Point[] = [];
  for (let e = 0; e < strokes.length * 2; e++) {
    heads.push(heading(strokes[e >> 1]!, (e & 1) === 1, tol * 2));
    hash.add(at(e), e);
  }
  const pairs: [score: number, a: number, b: number][] = [];
  for (let e = 0; e < strokes.length * 2; e++) {
    const p = at(e);
    for (const o of hash.near(p)) {
      if (o <= e) continue;
      const d = dist(p, at(o));
      if (d > tol) continue;
      if (o >> 1 === e >> 1 && strokes[e >> 1]!.length < 4) continue;
      const cos = -(heads[e]![0] * heads[o]![0] + heads[e]![1] * heads[o]![1]);
      if (cos >= minCos) pairs.push([d / tol / 2 - cos, e, o]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const mate = new Int32Array(strokes.length * 2).fill(-1);
  for (const [, a, b] of pairs) {
    if (mate[a]! >= 0 || mate[b]! >= 0) continue;
    mate[a] = b;
    mate[b] = a;
  }
  const used = new Uint8Array(strokes.length);
  const out: Stroke[] = [];
  const walk = (first: number, start: number): void => {
    const line: Stroke = [];
    let e = start;
    for (;;) {
      const i = e >> 1;
      if (used[i]) break;
      used[i] = 1;
      const s = strokes[i]!;
      const pts = e & 1 ? s.toReversed() : s;
      const last = line[line.length - 1];
      for (let k = last && dist(last, pts[0]!) < 1e-9 ? 1 : 0; k < pts.length; k++) line.push(pts[k]!);
      const next = mate[e ^ 1]!;
      if (next < 0) break;
      e = next;
      if (e >> 1 === first && line.length > 2) {
        if (dist(line[0]!, line[line.length - 1]!) > 1e-9) line.push([...line[0]!]);
        break;
      }
    }
    if (line.length > 1) out.push(line);
  };
  // Erst offene Ketten von ihren freien Enden aus, danach bleiben nur Ringe.
  for (let e = 0; e < mate.length; e++) if (mate[e]! < 0 && !used[e >> 1]) walk(-1, e);
  for (let i = 0; i < strokes.length; i++) if (!used[i]) walk(i, i * 2);
  return out;
}

/** Kürzeste-Nachbarn-Reihenfolge mit Umkehren; geschlossene Striche dürfen überall beginnen. */
export function orderStrokes(input: readonly Stroke[], start: Point = [0, 0]): Stroke[] {
  const strokes = input.filter((s) => s.length > 1);
  if (strokes.length < 2) return [...strokes];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes)
    for (const [x, y] of [s[0]!, s[s.length - 1]!]) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  const n = Math.max(1, Math.min(400, Math.ceil(Math.sqrt(strokes.length))));
  const cw = (maxX - minX) / n || 1;
  const ch = (maxY - minY) / n || 1;
  const cellOf = (p: Point): [number, number] => [
    Math.max(0, Math.min(n - 1, Math.floor((p[0] - minX) / cw))),
    Math.max(0, Math.min(n - 1, Math.floor((p[1] - minY) / ch))),
  ];
  const cells: number[][] = Array.from({ length: n * n }, () => []);
  const at = (e: number): Point => {
    const s = strokes[e >> 1]!;
    return e & 1 ? s[s.length - 1]! : s[0]!;
  };
  for (let e = 0; e < strokes.length * 2; e++) {
    const [x, y] = cellOf(at(e));
    cells[y * n + x]!.push(e);
  }
  const used = new Uint8Array(strokes.length);
  const out: Stroke[] = [];
  let pen = start;
  while (out.length < strokes.length) {
    const [cx, cy] = cellOf(pen);
    let best = -1;
    let bestD = Infinity;
    for (let r = 0; r <= n; r++) {
      if (best >= 0 && bestD <= (r - 1) * Math.min(cw, ch)) break;
      for (let y = Math.max(0, cy - r); y <= Math.min(n - 1, cy + r); y++) {
        const edge = Math.abs(y - cy) === r;
        for (let x = cx - r; x <= cx + r; x += edge || r === 0 ? 1 : 2 * r) {
          if (x < 0 || x >= n) continue;
          const c = cells[y * n + x]!;
          for (let k = c.length - 1; k >= 0; k--) {
            const e = c[k]!;
            if (used[e >> 1]) {
              c[k] = c[c.length - 1]!;
              c.pop();
              continue;
            }
            const d = dist(pen, at(e));
            if (d < bestD) {
              bestD = d;
              best = e;
            }
          }
        }
      }
    }
    if (best < 0) break;
    used[best >> 1] = 1;
    const s = strokes[best >> 1]!;
    const run = best & 1 ? s.toReversed() : s;
    out.push(run);
    pen = run[run.length - 1]!;
  }
  return out;
}

export function travel(strokes: readonly Stroke[]): number {
  let d = 0;
  for (let i = 1; i < strokes.length; i++) d += dist(strokes[i - 1]![strokes[i - 1]!.length - 1]!, strokes[i]![0]!);
  return d;
}

/** Kräftige Kontur: den Strich mehrfach mit etwas Versatz ziehen, damit er aus demselben Stift breiter kommt. */
export function thicken(strokes: readonly Stroke[], times: number, pen: number): Stroke[] {
  if (times <= 1) return [...strokes];
  return strokes.flatMap((s) => {
    const out: Stroke = [];
    for (let k = 0; k < times; k++) {
      const line = offset(s, (k - (times - 1) / 2) * pen * 0.6);
      // Hin und zurück in einem Zug, ohne den Stift zu heben.
      out.push(...(k % 2 ? line.toReversed() : line));
    }
    return [out];
  });
}

function offset(s: Stroke, d: number): Stroke {
  const closed = s.length > 3 && dist(s[0]!, s[s.length - 1]!) < 1e-6;
  return s.map((p, i): Point => {
    const a = s[i > 0 ? i - 1 : closed ? s.length - 2 : 0]!;
    const b = s[i < s.length - 1 ? i + 1 : closed ? 1 : i]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
  });
}
