import type { Box } from '../geometry.ts';
import { sample } from '../imaging/image.ts';
import type { Field } from '../imaging/raster.ts';
import type { Point } from '../types.ts';
import { ARROWS, CHECKER, DASHED, GRID, LABELS, STRIPE, TARGET_RADIUS, TARGETS } from './mat.ts';

/** Die Umgebung des Gitters von oben, in Gitter-mm: `at` liefert die Helligkeit an einer Stelle. */
export interface View {
  gray: Field;
  /** Gitter-mm der linken oberen Bildecke. */
  origin: Point;
  scale: number;
}
/** Wo die Matte im Gitter liegt: Vierteldrehungen und ganze Rasterschritte. */
export interface Count {
  turn: 0 | 1 | 2 | 3;
  dx: number;
  dy: number;
}
export interface Evidence extends Count {
  /** Wie deutlich jedes Merkmal des Aufdrucks an seinem Platz zu sehen ist, 0 bis 1. */
  labels: number;
  checker: number;
  arrows: number;
  dashes: number;
  targets: number;
  total: number;
}

/** Gitter-mm → Matten-mm: Drehung um die Mitte der Arbeitsfläche, dann ganze Rasterschritte. */
export const toCount = (c: Count, [x, y]: Point): Point => {
  let [u, v] = [x - 150, y - 150];
  for (let i = 0; i < c.turn; i++) [u, v] = [v, -u];
  return [u + 150 + c.dx * GRID.pitch, v + 150 + c.dy * GRID.pitch];
};
const fromCount = (c: Count, [x, y]: Point): Point => {
  let [u, v] = [x - 150 - c.dx * GRID.pitch, y - 150 - c.dy * GRID.pitch];
  for (let i = 0; i < c.turn; i++) [u, v] = [-v, u];
  return [u + 150, v + 150];
};

type Probe = (p: Point) => number;
const probe = (v: View, c: Count, shift: Point = [0, 0]): Probe => (p) => {
  const [x, y] = fromCount(c, [p[0] + shift[0], p[1] + shift[1]]);
  return sample(v.gray, (x - v.origin[0]) * v.scale, (y - v.origin[1]) * v.scale);
};

function correlation(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  const [ma, mb] = [a, b].map((v) => v.reduce((s, x) => s + x, 0) / n) as [number, number];
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [p, q] = [a[i]! - ma, b[i]! - mb];
    ab += p * q;
    aa += p * p;
    bb += q * q;
  }
  // Unter zwei Graustufen Streuung ist da nichts als eine glatte Fläche.
  return aa / n < 6e-5 || !bb ? 0 : ab / Math.sqrt(aa * bb);
}

const spots = (b: Box, step: number, grow = 0): Point[] => {
  const out: Point[] = [];
  for (let y = b.minY - grow + step / 2; y < b.maxY + grow; y += step) for (let x = b.minX - grow + step / 2; x < b.maxX + grow; x += step) out.push([x, y]);
  return out;
};
const inside = (b: Box, [x, y]: Point, by = 0): boolean => x > b.minX + by && x < b.maxX - by && y > b.minY + by && y < b.maxY - by;

const NAMES = LABELS.map(({ name }) => {
  const at = spots(name, 0.6, 1.5);
  return { at, filled: at.map((p) => +inside(name, p)), framed: at.map((p) => +(inside(name, p) && !inside(name, p, 0.8))) };
});
const STRIPES = LABELS.flatMap(({ stripes }) => stripes.map((b) => {
  const at = spots(b, 1);
  return { at, waves: [Math.cos, Math.sin].map((f) => at.map(([x, y]) => f((2 * Math.PI * (x + y)) / STRIPE))) };
}));
const TARGET = spots({ minX: -TARGET_RADIUS, minY: -TARGET_RADIUS, maxX: TARGET_RADIUS, maxY: TARGET_RADIUS }, 1).filter((p) => Math.hypot(...p) < TARGET_RADIUS - 0.5);
const CHECKS = spots(CHECKER, 0.5);
const CHECKED = CHECKS.map(([x, y]) => (Math.floor((x - CHECKER.minX) / CHECKER.cell) + Math.floor((y - CHECKER.minY) / CHECKER.cell)) % 2);
const ARROW = ARROWS.map((b) => {
  const mid = (b.minX + b.maxX) / 2;
  const at = spots(b, 0.8, 1.6);
  return { at, ink: at.map(([x, y]) => +(y > b.minY && y < b.maxY && Math.abs(x - mid) < Math.min(y - b.minY, y < b.minY + 3 ? 9 : (b.maxX - b.minX) / 2 - 0.4))) };
});

const nameAt = (v: Probe, i: number): number => {
  const { at, filled, framed } = NAMES[i]!;
  const seen = at.map(v);
  return Math.max(correlation(seen, filled), correlation(seen, framed));
};
const targetAt = (v: Probe, [cx, cy]: Point): number => {
  // Hinten links sind das rechte obere und das linke untere Viertel hell, daneben jeweils gespiegelt.
  const sign = (cx < 150) === (cy < 150) ? -1 : 1;
  return correlation(TARGET.map(([x, y]) => v([cx + x, cy + y])), TARGET.map(([x, y]) => sign * Math.sign(x * y)));
};
const clip = (v: number): number => Math.max(0, Math.min(1, (v - 0.35) / 0.4));

/** Helle dünne Linie auf den Gitterlinien zwischen zwei Kreuzen, je Zelle: Abstand zur Umgebung, gemessen an deren Unruhe. */
export function lineTable(v: View, cols: number, rows: number): (i: number, j: number, vertical: boolean) => number | null {
  const table = new Map<string, number | null>();
  const measure = (i: number, j: number, vertical: boolean): number | null => {
    const lane = (off: number): number => {
      let s = 0;
      for (let t = 3; t <= 12; t += 0.5) {
        const [x, y] = vertical ? [i * GRID.pitch + off, j * GRID.pitch + t] : [i * GRID.pitch + t, j * GRID.pitch + off];
        s += sample(v.gray, (x - v.origin[0]) * v.scale, (y - v.origin[1]) * v.scale) / 19;
      }
      return s;
    };
    const near = [-2.5, -2, -1.5, 1.5, 2, 2.5].map(lane);
    const mean = near.reduce((a, b) => a + b, 0) / near.length;
    const noise = Math.sqrt(near.reduce((a, b) => a + (b - mean) ** 2, 0) / near.length) + 0.004;
    return Math.max(-1, Math.min(1, (Math.max(lane(-0.4), lane(0), lane(0.4)) - mean) / noise / 4));
  };
  return (i, j, vertical) => {
    if (i < 0 || j < 0 || i + +!vertical >= cols || j + +vertical >= rows) return null;
    const key = `${i},${j},${vertical}`;
    if (!table.has(key)) table.set(key, measure(i, j, vertical));
    return table.get(key)!;
  };
}

/** Vergleicht den Aufdruck mit einer Zählung des Gitters. `clear` sagt, wo Kreuze zu sehen sind; nur dort zählen fehlende Striche. */
export function weigh(v: View, c: Count, line: ReturnType<typeof lineTable>, clear: (i: number, j: number) => boolean): Evidence {
  const look = probe(v, c);
  const names = NAMES.map((_, i) => clip(nameAt(look, i)));
  const stripes = STRIPES.map(({ at, waves }) => {
    const seen = at.map(look);
    return clip(Math.hypot(...waves.map((w) => correlation(seen, w))));
  });
  const labels = names.map((n, i) => (n + stripes[2 * i]! + stripes[2 * i + 1]!) / 3).sort((a, b) => b - a);
  let checker = 0;
  for (const sx of [-0.8, -0.4, 0, 0.4, 0.8]) for (const sy of [-0.8, -0.4, 0, 0.4, 0.8]) checker = Math.max(checker, Math.abs(correlation(CHECKS.map(probe(v, c, [sx, sy])), CHECKED)));
  const arrows = ARROW.reduce((s, a) => s + clip(correlation(a.at.map(look), a.ink)), 0) / ARROW.length;
  const sum = { on: 0, off: 0, many: 0, few: 0 };
  for (let j = 0; j <= GRID.count; j++)
    for (let i = 0; i < GRID.count; i++)
      for (const across of [true, false]) {
        const [a, b] = (across ? [[i, j], [i + 1, j]] : [[j, i], [j, i + 1]]).map((n) => fromCount(c, [n[0]! * GRID.pitch, n[1]! * GRID.pitch]).map((q) => Math.round(q / GRID.pitch))) as [Point, Point];
        if (!clear(...a) || !clear(...b)) continue;
        const value = line(Math.min(a[0], b[0]), Math.min(a[1], b[1]), a[0] === b[0]);
        if (value === null) continue;
        if (across && DASHED.includes(j)) {
          sum.on += value;
          sum.many++;
        } else {
          sum.off += value;
          sum.few++;
        }
      }
  const dashes = sum.many >= 5 && sum.few >= 5 ? Math.max(0, Math.min(1, (sum.on / sum.many - sum.off / sum.few) * 1.4)) : 0;
  const targets = TARGETS.map((t) => clip(targetAt(look, t))).sort((a, b) => b - a);
  const e = { labels: (labels[0]! + labels[1]!) / 2, checker: Math.max(0, Math.min(1, (checker - 0.3) / 0.3)), arrows, dashes, targets: (targets[0]! + targets[1]!) / 2 };
  return { ...c, ...e, total: e.labels * 2 + e.checker + e.arrows + e.dashes * 1.5 + e.targets };
}

/**
 * Passt der Maßstab des Aufdrucks zu 15 mm Raster? Sucht Schriftzüge und Passmarken in der Nähe ihres Platzes; eine Matte mit
 * 15,24 mm Raster zeigt sie zur Mitte hin versetzt. Liefert die mittlere Abweichung in mm und die relative Dehnung.
 */
export function fitOf(v: View, c: Count): { found: number; off: number; stretch: number } {
  const hits: { at: Point; shift: Point }[] = [];
  const search = (at: Point, value: (look: Probe) => number): void => {
    let best = 0.5;
    let shift: Point | null = null;
    for (let sy = -3; sy <= 3; sy += 0.5)
      for (let sx = -3; sx <= 3; sx += 0.5) {
        const q = value(probe(v, c, [sx, sy]));
        if (q > best) [best, shift] = [q, [sx, sy]];
      }
    if (shift) hits.push({ at, shift });
  };
  LABELS.forEach(({ name }, i) => search([(name.minX + name.maxX) / 2, (name.minY + name.maxY) / 2], (look) => nameAt(look, i)));
  for (const t of TARGETS) search(t, (look) => targetAt(look, t));
  if (!hits.length) return { found: 0, off: Infinity, stretch: Infinity };
  const [mx, my] = [0, 1].map((d) => hits.reduce((s, h) => s + h.shift[d as 0 | 1], 0) / hits.length) as Point;
  const [cx, cy] = [0, 1].map((d) => hits.reduce((s, h) => s + h.at[d as 0 | 1], 0) / hits.length) as Point;
  const rr = hits.reduce((s, h) => s + (h.at[0] - cx) ** 2 + (h.at[1] - cy) ** 2, 0);
  const stretch = rr > 5000 ? hits.reduce((s, h) => s + (h.shift[0] - mx) * (h.at[0] - cx) + (h.shift[1] - my) * (h.at[1] - cy), 0) / rr : 0;
  const sizes = hits.map((h) => Math.hypot(...h.shift)).sort((a, b) => a - b);
  return { found: hits.length, off: sizes[sizes.length >> 1]!, stretch };
}
