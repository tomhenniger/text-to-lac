import { median } from '../font/style.ts';
import { applyH, homography } from '../imaging/homography.ts';
import type { Field } from '../imaging/raster.ts';
import type { Point } from '../types.ts';

/** Ein Gitter aus Kreuzen im Bild; die Zählung beginnt an beliebiger Stelle. */
export interface Lattice {
  nodes: { at: Point; i: number; j: number }[];
  /** Spalten und Zeilen, die das Gitter umspannt; die Zählung beginnt bei 0. */
  cols: number;
  rows: number;
}

interface Mark {
  x: number;
  y: number;
  /** Wie deutlich sich die Arme von ihrer Umgebung abheben. */
  v: number;
}

const ARM = [2, 3, 4, 5];
const SIDE = 3;
const TILE = 36;
const PER_TILE = 2;

/**
 * Kreuze und T-Stücke: helle, dünne Arme in mindestens drei von vier Richtungen. Verglichen wird nur mit der nächsten
 * Umgebung, je Kachel zählen die deutlichsten; so gilt unter einer Spiegelung dasselbe Maß wie auf schwarzer Matte.
 */
function findMarks(f: Field, angle: number): Mark[] {
  const { w, h, data } = f;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const at = (x: number, y: number): number => Math.round(x * c - y * s) + Math.round(x * s + y * c) * w;
  const arms = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).map(([dx, dy]) => {
    const row = (side: number): number[] => ARM.map((k) => at(dx * k - dy * side, dy * k + dx * side));
    return [row(0), row(-SIDE), row(SIDE)] as const;
  });
  const corners = [[SIDE, SIDE], [-SIDE, SIDE], [SIDE, -SIDE], [-SIDE, -SIDE]].map(([x, y]) => at(x!, y!));
  const out: Mark[] = [];
  const M = Math.ceil(Math.hypot(ARM.at(-1)!, SIDE)) + 1;
  const reach = 4;
  const score = (p: number): number => {
    let [a, b] = [Infinity, Infinity];
    for (const [on, left, right] of arms) {
      let [m, l, r] = [0, 0, 0];
      for (let k = 0; k < ARM.length; k++) {
        m += data[p + on[k]!]!;
        l += data[p + left[k]!]!;
        r += data[p + right[k]!]!;
      }
      const v = (m - Math.max(l, r)) / ARM.length;
      if (v < a) [a, b] = [v, a];
      else if (v < b) b = v;
      // Zwei Arme fehlen: kein Kreuz und kein T.
      if (b <= 0.008) return 0;
    }
    return b;
  };
  for (let ty = M; ty < h - M; ty += TILE)
    for (let tx = M; tx < w - M; tx += TILE) {
      const found: Mark[] = [];
      for (let y = ty; y < Math.min(h - M, ty + TILE); y++)
        for (let x = tx; x < Math.min(w - M, tx + TILE); x++) {
          const p = y * w + x;
          const v = data[p]!;
          let around = 0;
          for (const o of corners) around += data[p + o]!;
          if (v * 4 < around + 0.03) continue;
          const m = score(p);
          if (!m) continue;
          const near = found.find((q) => Math.abs(q.x - x) <= reach && Math.abs(q.y - y) <= reach);
          if (near) {
            if (m > near.v) [near.x, near.y, near.v] = [x, y, m];
          } else found.push({ x, y, v: m });
        }
      found.sort((a, b) => b.v - a.v);
      // Ein Kreuz überragt alles in seiner Kachel; Stoff und Holzmaserung bringen viele gleich starke Treffer.
      const usual = found[5]?.v ?? 0.008;
      out.push(...found.slice(0, PER_TILE).filter((m) => m.v > usual * 2.4));
    }
  return out;
}

const CELL = 32;
class Index {
  private readonly cells = new Map<number, Mark[]>();
  constructor(marks: readonly Mark[]) {
    for (const m of marks) {
      const k = this.key(m.x, m.y);
      const list = this.cells.get(k);
      if (list) list.push(m);
      else this.cells.set(k, [m]);
    }
  }
  private key(x: number, y: number): number {
    return Math.floor(y / CELL) * 65536 + Math.floor(x / CELL);
  }
  within(x: number, y: number, r: number): Mark[] {
    const out: Mark[] = [];
    for (let v = y - r; v < y + r + CELL; v += CELL)
      for (let u = x - r; u < x + r + CELL; u += CELL) for (const m of this.cells.get(this.key(u, v)) ?? []) if (Math.hypot(m.x - x, m.y - y) <= r) out.push(m);
    return out;
  }
  nearest(x: number, y: number, r: number): Mark | null {
    let best: Mark | null = null;
    let d = r;
    for (const m of this.within(x, y, r)) {
      const e = Math.hypot(m.x - x, m.y - y);
      if (e <= d) [best, d] = [m, e];
    }
    return best;
  }
}

/** Weiteste und engste Zelle in Pixeln des Suchbilds: Die Platte füllt ein Viertel bis die ganze Bildbreite. */
const PITCH = [17, 130] as const;
const COUNT = 21;

/** Gitter aus Kreuzen im Bild, das größte zuerst. `f` ist auf rund 2000 Pixel Kantenlänge verkleinert. */
export function findLattices(f: Field): Lattice[] {
  const out: Lattice[] = [];
  // Fast immer liegt eine Plattenkante grob an der Bildkante; schräge Lagen erst, wenn das nichts bringt.
  for (const deg of [0, 14, -14, 28, -28, 43]) {
    const marks = findMarks(f, (deg * Math.PI) / 180);
    out.push(...grow(marks, (deg * Math.PI) / 180));
if (out.some((l) => l.nodes.length >= 40)) break;
  }
  return out.sort((a, b) => b.nodes.length - a.nodes.length).slice(0, 4);
}

function grow(marks: Mark[], angle: number): Lattice[] {
  const index = new Index(marks);
  const used = new Set<Mark>();
  const out: Lattice[] = [];
  let tries = 0;
  for (const p of [...marks].sort((a, b) => b.v - a.v)) {
    if (used.has(p)) continue;
    const start = seed(index, p, angle);
    if (!start) continue;
    const found = extend(index, start);
    if (++tries > 60) break;
    if (!found) continue;
    out.push(found);
    if (found.nodes.length >= 100) break;
    for (const n of found.nodes) for (const m of index.within(...n.at, 3)) used.add(m);
  }
  return out;
}

type Nodes = Map<number, { mark: Mark; i: number; j: number }>;
const id = (i: number, j: number): number => (j + 500) * 1000 + i + 500;

/** Vier mal vier Kreuze um `p`, von denen die meisten da sind. */
function seed(index: Index, p: Mark, angle: number): Nodes | null {
  const right = index
    .within(p.x, p.y, PITCH[1])
    .map((q) => ({ q, d: Math.hypot(q.x - p.x, q.y - p.y), a: Math.atan2(q.y - p.y, q.x - p.x) - angle }))
    .filter((n) => n.d >= PITCH[0] && Math.abs(n.a) < 0.27)
    .sort((a, b) => a.d - b.d);
  for (const { q, d } of right.slice(0, 8)) {
    const u: Point = [q.x - p.x, q.y - p.y];
    const down = index.within(p.x - u[1], p.y + u[0], d * 0.25);
    for (const r of down) {
      const v: Point = [r.x - p.x, r.y - p.y];
      const nodes: Nodes = new Map();
      for (let j = -1; j <= 2; j++)
        for (let i = -1; i <= 2; i++) {
          const m = index.nearest(p.x + u[0] * i + v[0] * j, p.y + u[1] * i + v[1] * j, d * 0.11);
          if (m) nodes.set(id(i, j), { mark: m, i, j });
        }
      if (nodes.size >= 10) return nodes;
    }
  }
  return null;
}

/** Lässt das Gitter Zelle für Zelle wachsen und rechnet nach jeder Runde die Perspektive neu. */
function extend(index: Index, start: Nodes): Lattice | null {
  let nodes = start;
  for (let round = 0; round < 40; round++) {
    const list = [...nodes.values()];
    const h = homography(list.map((n): Point => [n.i, n.j]), list.map((n): Point => [n.mark.x + 0.5, n.mark.y + 0.5]));
    if (!h) return null;
    // Die Linse biegt das Gitter: Was in der Nachbarschaft übrig bleibt, gilt auch für die nächste Zelle.
    const off = new Map<number, Point>();
    for (const [k, n] of nodes) {
      const [x, y] = applyH(h, [n.i, n.j]);
      off.set(k, [n.mark.x + 0.5 - x, n.mark.y + 0.5 - y]);
    }
    const seen = new Set<number>();
    const grown: Nodes = new Map();
    for (const n of list)
      for (let dj = -2; dj <= 2; dj++)
        for (let di = -2; di <= 2; di++) {
          const [i, j] = [n.i + di, n.j + dj];
          const k = id(i, j);
          if (seen.has(k)) continue;
          seen.add(k);
          const around: Point[] = [];
          for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (a || b) { const o = off.get(id(i + a, j + b)); if (o) around.push(o); }
          if (around.length < 2) continue;
          const [ox, oy] = [0, 1].map((c) => median(around.map((o) => o[c]!))) as Point;
          const [x, y] = applyH(h, [i, j]);
          const [a, b] = [applyH(h, [i + 1, j]), applyH(h, [i, j + 1])];
          const m = index.nearest(x + ox - 0.5, y + oy - 0.5, Math.min(Math.hypot(a[0] - x, a[1] - y), Math.hypot(b[0] - x, b[1] - y)) * 0.1);
          if (m) grown.set(k, { mark: m, i, j });
        }
    if (grown.size < 10) return null;
    const done = round > 3 && grown.size <= nodes.size;
    nodes = grown;
    if (done) break;
  }
  trim(nodes);
  const list = [...nodes.values()];
  if (coarse(index, nodes)) return null;
  const [li, lj] = [list.map((n) => n.i), list.map((n) => n.j)];
  const [i0, j0] = [Math.min(...li), Math.min(...lj)];
  const [cols, rows] = [Math.max(...li) - i0 + 1, Math.max(...lj) - j0 + 1];
  // Kreuze in nur wenigen Reihen legen die Perspektive nicht fest.
  if (list.length < 16 || cols < 3 || rows < 3 || cols * rows < 24) return null;
  return { cols, rows, nodes: list.map((n) => ({ at: [n.mark.x + 0.5, n.mark.y + 0.5], i: n.i - i0, j: n.j - j0 })) };
}

/** Jedes zweite Kreuz bildet auch ein Gitter, schräg oder doppelt so weit. Dann liegen in den Zellen dazwischen weitere Kreuze. */
function coarse(index: Index, nodes: Nodes): boolean {
  let cells = 0;
  let filled = 0;
  for (const { mark, i, j } of nodes.values()) {
    const [a, b, c] = [nodes.get(id(i + 1, j)), nodes.get(id(i, j + 1)), nodes.get(id(i + 1, j + 1))];
    if (!a || !b || !c) continue;
    cells++;
    const r = Math.hypot(a.mark.x - mark.x, a.mark.y - mark.y) * 0.08;
    const between = (p: Mark, q: Mark): boolean => index.nearest((p.x + q.x) / 2, (p.y + q.y) / 2, r) !== null;
    if (between(mark, c.mark) || between(mark, a.mark) || between(mark, b.mark)) filled++;
  }
  return filled > cells * 0.4;
}

/** Einzelne Treffer jenseits des Rands gehören nicht dazu. */
function trim(nodes: Nodes): void {
  for (const d of ['i', 'j'] as const)
    for (;;) {
      const list = [...nodes.values()];
      const [lo, hi] = [Math.min(...list.map((n) => n[d])), Math.max(...list.map((n) => n[d]))];
      const ends = [lo, hi].map((v) => list.filter((n) => n[d] === v)).sort((a, b) => a.length - b.length);
      // Mehr als 21 Reihen hat die Matte nicht; darüber hinaus fällt die schwächere äußere weg.
      if (!list.length || (hi - lo < COUNT && ends[0]!.length > 1)) break;
      for (const n of ends[0]!) nodes.delete(id(n.i, n.j));
    }
}
