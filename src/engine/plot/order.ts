import { bbox, dist } from '../geometry.ts';
import type { Point, Stroke } from '../types.ts';

const NEIGHBOURS = 8;
/** Bewegte Einträge beim Umdrehen; ein festes Budget statt Zeit, damit gleiche Eingaben gleiche Wege ergeben. */
const SWAP_BUDGET = 4e7;
const JOIN = 0.02;

/** Endpunkte in einem Raster. Endpunkt 2·i ist der Anfang von Strich i, 2·i + 1 sein Ende. */
class EndGrid {
  readonly pts: Point[];
  private readonly cells: number[][];
  private readonly n: number;
  private readonly x0: number;
  private readonly y0: number;
  private readonly size: number;
  constructor(strokes: readonly Stroke[]) {
    this.pts = strokes.flatMap((s) => [s[0]!, s[s.length - 1]!]);
    const b = bbox([this.pts]) ?? { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    this.n = Math.max(1, Math.min(400, Math.floor(Math.sqrt(strokes.length))));
    this.x0 = b.minX;
    this.y0 = b.minY;
    this.size = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-6) / this.n;
    this.cells = Array.from({ length: this.n * this.n }, () => []);
    this.pts.forEach((p, i) => this.cells[this.cell(p)]!.push(i));
  }
  private axis(v: number, from: number): number {
    return Math.max(0, Math.min(this.n - 1, Math.floor((v - from) / this.size)));
  }
  private cell(p: Point): number {
    return this.axis(p[1], this.y0) * this.n + this.axis(p[0], this.x0);
  }
  remove(end: number): void {
    const c = this.cells[this.cell(this.pts[end]!)]!;
    c[c.indexOf(end)] = c[c.length - 1]!;
    c.pop();
  }
  /** Die nächsten `k` Endpunkte, nach Abstand sortiert. */
  near(p: Point, k: number, skip = -1): number[] {
    const cx = this.axis(p[0], this.x0);
    const cy = this.axis(p[1], this.y0);
    const found: [number, number][] = [];
    for (let r = 0; r < this.n; r++) {
      if (found.length >= k && found[k - 1]![0] <= (r - 1) * this.size) break;
      for (let y = Math.max(0, cy - r); y <= Math.min(this.n - 1, cy + r); y++) {
        const edge = y === cy - r || y === cy + r;
        for (let x = cx - r; x <= cx + r; x += edge || r === 0 ? 1 : 2 * r) {
          if (x < 0 || x >= this.n) continue;
          for (const e of this.cells[y * this.n + x]!) {
            if (e >> 1 === skip) continue;
            const d = dist(p, this.pts[e]!);
            if (found.length === k && d >= found[k - 1]![0]) continue;
            let at = found.length;
            while (at > 0 && found[at - 1]![0] > d) at--;
            found.splice(at, 0, [d, e]);
            if (found.length > k) found.pop();
          }
        }
      }
    }
    return found.map((f) => f[1]);
  }
}

/** Reihenfolge und Richtung mit kurzen Leerwegen: nächster Nachbar, danach 2-opt über nahe Endpunkte. */
export function orderStrokes(strokes: readonly Stroke[], from: Point): Stroke[] {
  const list = strokes.filter((s) => s.length > 0);
  const n = list.length;
  if (n < 2) return list.map((s) => (dist(from, s[s.length - 1]!) < dist(from, s[0]!) ? s.slice().reverse() : s));
  const near = neighbours(list);
  const grid = new EndGrid(list);
  const order = new Int32Array(n);
  const flip = new Uint8Array(n);
  let at = from;
  for (let i = 0; i < n; i++) {
    const e = grid.near(at, 1)[0]!;
    order[i] = e >> 1;
    flip[e >> 1] = e & 1;
    grid.remove(e);
    grid.remove(e ^ 1);
    at = grid.pts[e ^ 1]!;
  }
  improve(order, flip, grid.pts, near, from, SWAP_BUDGET);
  return Array.from(order, (s) => (flip[s] ? list[s]!.slice().reverse() : list[s]!));
}

/** Rundweg-artiger Weg durch einzelne Punkte. Beginnt entlang einer Hilbertkurve statt beim nächsten Nachbarn: Der
 *  lässt am Ende weite Rückwege quer durchs Bild übrig, die 2-opt nicht mehr auflöst. */
export function orderPoints(points: readonly Point[], effort: number): Point[] {
  const n = points.length;
  if (n < 3) return points.slice();
  const strokes = points.map((p): Stroke => [p]);
  const box = points.reduce((b, p) => [Math.min(b[0]!, p[0]), Math.min(b[1]!, p[1]), Math.max(b[2]!, p[0]), Math.max(b[3]!, p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const scale = 1023 / Math.max(box[2]! - box[0]!, box[3]! - box[1]!, 1e-9);
  const rank = points.map((p) => hilbert(Math.floor((p[0] - box[0]!) * scale), Math.floor((p[1] - box[1]!) * scale)));
  const order = Int32Array.from(points.keys()).sort((a, b) => rank[a]! - rank[b]!);
  const near = neighbours(strokes);
  improve(order, new Uint8Array(n), points.flatMap((p) => [p, p]), near, points[order[0]!]!, effort);
  return Array.from(order, (i) => points[i]!);
}

/** Stelle einer Zelle auf der Hilbertkurve über 1024 × 1024 Zellen. */
function hilbert(x: number, y: number): number {
  let d = 0;
  for (let s = 512; s > 0; s >>= 1) {
    const [rx, ry] = [x & s ? 1 : 0, y & s ? 1 : 0];
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) [x, y] = [1023 - x, 1023 - y];
      [x, y] = [y, x];
    }
  }
  return d;
}

const neighbours = (list: readonly Stroke[]): number[][] => {
  const grid = new EndGrid(list);
  return grid.pts.map((p, e) => grid.near(p, NEIGHBOURS, e >> 1));
};

function improve(order: Int32Array, flip: Uint8Array, pts: readonly Point[], near: readonly number[][], from: Point, effort: number): void {
  const n = order.length;
  const pos = new Int32Array(n);
  order.forEach((s, i) => (pos[s] = i));
  /** Endpunkt, an dem der Stift ankommt bzw. weiterfährt. */
  const entry = (i: number): number => order[i]! * 2 + flip[order[i]!]!;
  const exit = (i: number): number => entry(i) ^ 1;
  const gap = (a: Point, b: number): number => dist(a, pts[b]!);
  let budget = effort;
  /** Nur Striche, an deren Nachbarschaft sich etwas geändert hat, werden wieder geprüft. */
  const active = new Uint8Array(n).fill(1);
  const reverse = (l: number, r: number): void => {
    budget -= r - l + 1;
    for (const i of [l - 1, l, r, r + 1]) if (i >= 0 && i < n) active[order[i]!] = 1;
    for (; l <= r; l++, r--) {
      const x = order[l]!;
      const y = order[r]!;
      order[l] = y;
      order[r] = x;
      pos[y] = l;
      pos[x] = r;
      flip[x]! ^= 1;
      if (x !== y) flip[y]! ^= 1;
    }
  };
  /** Endpunkt vor bzw. nach einer Stelle; am Anfang der Startpunkt, am Ende nichts. */
  const before = (i: number): Point => (i > 0 ? pts[exit(i - 1)]! : from);
  const link = (a: Point, i: number): number => (i < n ? gap(a, entry(i)) : 0);
  /** Setzt die Strecke i .. k hinter die Stelle j, vorwärts oder rückwärts, wenn das kürzer ist. */
  const tryMove = (i: number, k: number, j: number): boolean => {
    if (k >= n || (j >= i - 1 && j <= k)) return false;
    const [a, b] = [entry(i), exit(k)];
    const target = j < 0 ? from : pts[exit(j)]!;
    const saved = gap(before(i), a) + link(pts[b]!, k + 1) - link(before(i), k + 1) + link(target, j + 1);
    const forward = gap(target, a) + link(pts[b]!, j + 1);
    const backward = gap(target, b) + link(pts[a]!, j + 1);
    if (Math.min(forward, backward) > saved - 1e-6) return false;
    const len = k - i + 1;
    // Drei Umkehrungen tauschen zwei Nachbarblöcke; die letzte entscheidet über die Richtung.
    const [lo, hi] = j < i ? [j + 1, k] : [i, j];
    reverse(lo, hi);
    if (j < i) reverse(lo + len, hi);
    else reverse(lo, hi - len);
    if (forward <= backward) reverse(...((j < i ? [lo, lo + len - 1] : [hi - len + 1, hi]) as [number, number]));
    return true;
  };
  /** Dreht die Stelle lo + 1 .. hi um, wenn das kürzer ist. lo = -1 meint den Startpunkt. */
  const tryFlip = (lo: number, hi: number): boolean => {
    if (hi <= lo) return false;
    const a = lo < 0 ? from : pts[exit(lo)]!;
    const old = gap(a, entry(lo + 1)) + (hi + 1 < n ? gap(pts[exit(hi)]!, entry(hi + 1)) : 0);
    const after = gap(a, exit(hi)) + (hi + 1 < n ? gap(pts[entry(lo + 1)]!, entry(hi + 1)) : 0);
    if (after > old - 1e-6) return false;
    reverse(lo + 1, hi);
    return true;
  };
  for (let round = 0, better = true; better && round < 40; round++) {
    better = false;
    for (let i = 0; i < n && budget > 0; i++) {
      if (!active[order[i]!]) continue;
      active[order[i]!] = 0;
      const out = exit(i);
      for (const q of near[out]!) {
        const j = pos[q >> 1]!;
        if (exit(j) === q && tryFlip(Math.min(i, j), Math.max(i, j))) {
          better = true;
          break;
        }
      }
      const inn = entry(i);
      for (const q of near[inn]!) {
        const j = pos[q >> 1]!;
        if (entry(j) === q && tryFlip(Math.min(i, j) - 1, Math.max(i, j) - 1)) {
          better = true;
          break;
        }
      }
      if (tryFlip(-1, i)) better = true;
      for (let k = i; k < i + 3 && k < n; k++) {
        const spots = [...near[entry(i)]!, ...near[exit(k)]!].map((q) => pos[q >> 1]!);
        if (spots.some((j) => tryMove(i, k, j) || tryMove(i, k, j - 1))) {
          better = true;
          break;
        }
      }
    }
  }
}

/** Hängt Striche zusammen, die im selben Punkt enden und beginnen; das spart das Abheben. */
export function chain(strokes: readonly Stroke[]): Stroke[] {
  const out: Stroke[] = [];
  for (const s of strokes) {
    const last = out[out.length - 1];
    if (last && dist(last[last.length - 1]!, s[0]!) <= JOIN) for (let i = 1; i < s.length; i++) last.push(s[i]!);
    else out.push(s.slice());
  }
  return out;
}
