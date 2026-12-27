import { bbox, dist, resample, strokeLength } from '../geometry.ts';
import type { Point, Stroke } from '../types.ts';
import { centerOf, type Frame, nearestLine } from './frame.ts';
import { DOT, type Dots, dotsOf } from './shape.ts';
import type { Piece } from './types.ts';

export const STEP = 0.08;

/** Kleinstes Stück Tinte, das ganz zu einem Buchstaben gehört. */
export interface Atom extends Piece {
  line: number;
  dots: Dots;
  u0: number;
  u1: number;
  len: number;
  /** Platz in der Leserichtung. */
  order: number;
  /** Gestrichen: darf in keinen Buchstaben. */
  struck: boolean;
}
export interface Mark {
  pieces: Piece[];
  line: number;
  u: number;
  v: number;
}
export interface Ink {
  atoms: Atom[];
  marks: Mark[];
  /** Je Grenze vor Atom b (0..n): Zahl der Striche, die ohne Absetzen darüber laufen. */
  joints: Uint8Array;
  /** Lücke an der Grenze in x-Höhen, unendlich am Zeilenende. */
  gap: Float64Array;
  /** Summe der Weglängen bis zur Grenze. */
  sum: Float64Array;
}

/** Punkte und kleine Striche über der x-Höhe, die nichts berühren: i-Punkt, Umlaut, Akzent, aber kein t-Balken. */
export function marksAmong(strokes: readonly Stroke[]): boolean[] {
  const small = strokes.map((p) => {
    const b = bbox([p]);
    return !!b && b.minY > 0.85 && b.maxX - b.minX < 0.8 && b.maxY - b.minY < 0.55 && strokeLength(p) < 1.4;
  });
  return strokes.map((p, i) => {
    if (!small[i]) return false;
    const b = bbox([p])!;
    return strokes.every(
      (o, k) => k === i || small[k] || o.every(([x, y]) => x < b.minX - 0.1 || x > b.maxX + 0.1 || y < b.minY - 0.1 || y > b.maxY + 0.1 || p.every((q) => Math.hypot(q[0] - x, q[1] - y) > 0.09)),
    );
  });
}

/**
 * Leserichtung: nach der Mitte in x, aber nie gegen den Zug des Strichs. So gehört der Ausschwung unter einem L
 * zum L, auch wenn er schon unter dem nächsten Buchstaben liegt (monotone Ausgleichsrechnung, gewichtet nach Länge).
 */
function readingOrder(run: Atom[], leftward: boolean): void {
  const blocks: { sum: number; w: number; n: number }[] = [];
  const list = leftward ? [...run].reverse() : run;
  for (const a of list) {
    blocks.push({ sum: ((a.u0 + a.u1) / 2) * a.len, w: a.len, n: 1 });
    for (let k = blocks.length - 1; k > 0 && blocks[k - 1]!.sum / blocks[k - 1]!.w > blocks[k]!.sum / blocks[k]!.w; k--) {
      const b = blocks.pop()!;
      const c = blocks[k - 1]!;
      c.sum += b.sum;
      c.w += b.w;
      c.n += b.n;
    }
  }
  let i = 0;
  for (const b of blocks) for (let k = 0; k < b.n; k++) list[i]!.order = b.sum / b.w + i++ * 1e-6;
}

/** Schnittstellen im Strich: Mitte jedes waagerechten Laufs, dort verlaufen Verbindungen. */
export function cutsOf(p: readonly Point[]): number[] {
  const n = p.length;
  const cuts: number[] = [];
  const min = 0.24;
  let a = 0;
  while (a < n - 1) {
    const dir = Math.sign(p[a + 1]![0] - p[a]![0]);
    let b = a + 1;
    // Lauf in eine Richtung; winzige Gegenbewegung bricht ihn nicht ab.
    let far = b;
    while (b < n && (p[b]![0] - p[far]![0]) * dir > -0.03) {
      if ((p[b]![0] - p[far]![0]) * dir > 0) far = b;
      b++;
    }
    const span = Math.abs(p[far]![0] - p[a]![0]);
    if (dir && span >= min) {
      const parts = Math.max(1, Math.round(span / 0.5));
      for (let k = 0; k < parts; k++) {
        const u = p[a]![0] + dir * span * ((k + 0.5) / parts);
        let i = a;
        while (i < far && (p[i]![0] - u) * dir < 0) i++;
        if (i > 1 && i < n - 2) cuts.push(i);
      }
    }
    a = Math.max(far, a + 1);
  }
  return cuts;
}

/** Gerader Strich quer durch andere Tinte: Durchstreichung. */
function strikes(lines: { p: Stroke; id: number; line: number }[]): Set<number> {
  const out = new Set<number>();
  for (const s of lines) {
    const b = bbox([s.p])!;
    const w = b.maxX - b.minX;
    const len = strokeLength(s.p);
    const mid = (b.minY + b.maxY) / 2;
    if (w < 1.1 || len > w * 1.35 || b.maxY - b.minY > 0.25 * w + 0.15 || mid < 0.02 || mid > 0.98) continue;
    let crossings = 0;
    for (const o of lines) {
      if (o === s || o.line !== s.line) continue;
      for (let i = 1; i < o.p.length; i++) {
        const [x, y] = o.p[i]!;
        if (x < b.minX || x > b.maxX) continue;
        const k = Math.min(s.p.length - 1, Math.max(0, Math.round(((x - s.p[0]![0]) / (s.p.at(-1)![0] - s.p[0]![0])) * (s.p.length - 1))));
        const ref = s.p[k]![1];
        if ((y - ref) * (o.p[i - 1]![1] - ref) < 0) crossings++;
      }
    }
    if (crossings >= Math.max(3, w * 1.6)) out.add(s.id);
  }
  return out;
}

export function buildInk(strokes: readonly Stroke[], frame: Frame): Ink {
  const { xh, slant } = frame;
  const flat: { p: Stroke; id: number; line: number; mm: number }[] = [];
  strokes.forEach((s, id) => {
    if (s.length < 2) return;
    const line = nearestLine(frame.lines, centerOf(s), xh);
    if (line < 0) return;
    const l = frame.lines[line]!;
    const p = resample(
      s.map(([x, y]): Point => {
        const v = (l.y + l.slope * x - y) / xh;
        return [x / xh - v * slant, v];
      }),
      STEP,
    );
    if (p.length > 1) flat.push({ p, id, line, mm: strokeLength(s) });
  });

  const struckBy = strikes(flat);
  const crossed = flat.filter((s) => struckBy.has(s.id)).map((s) => ({ line: s.line, b: bbox([s.p])! }));
  const atoms: Atom[] = [];
  const marks: Mark[] = [];
  const isMark = new Set<number>();
  frame.lines.forEach((_, line) => {
    const here = flat.filter((s) => s.line === line);
    marksAmong(here.map((s) => s.p)).forEach((m, i) => m && isMark.add(here[i]!.id));
  });
  for (const { p, id, line, mm } of flat) {
    const b = bbox([p])!;
    const strike = struckBy.has(id);
    if (isMark.has(id)) {
      const u = (b.minX + b.maxX) / 2;
      const v = (b.minY + b.maxY) / 2;
      const piece = { stroke: id, from: 0, to: mm };
      // Ein Punkt aus einem Scan kann in mehrere Stückchen zerfallen sein.
      const near = marks.find((m) => m.line === line && Math.hypot(m.u - u, m.v - v) < 0.16);
      if (near) near.pieces.push(piece);
      else marks.push({ pieces: [piece], line, u, v });
      continue;
    }
    const at = [0];
    for (let i = 1; i < p.length; i++) at.push(at[i - 1]! + dist(p[i - 1]!, p[i]!));
    // Dieselben Stellen als Weglänge in mm auf dem Blatt; die Neigung streckt Striche ungleich.
    const slope = frame.lines[line]!.slope;
    const page = p.map(([u, v]): Point => [(u + v * slant) * xh, (slope * (u + v * slant) - v) * xh]);
    const run = [0];
    for (let i = 1; i < p.length; i++) run.push(run[i - 1]! + dist(page[i - 1]!, page[i]!));
    const mmAt = (i: number): number => (run[i]! / run[p.length - 1]!) * mm;
    const cuts = new Set(strike ? [] : cutsOf(p));
    const ends = [0, ...[...cuts].sort((x, y) => x - y), p.length - 1];
    const run0 = atoms.length;
    for (let k = 1; k < ends.length; k++) {
      const part = p.slice(ends[k - 1], ends[k]! + 1);
      const q = bbox([part])!;
      const mid = (q.minX + q.maxX) / 2;
      atoms.push({
        stroke: id,
        from: mmAt(ends[k - 1]!),
        to: mmAt(ends[k]!),
        line,
        dots: dotsOf(part),
        u0: q.minX,
        u1: q.maxX,
        len: at[ends[k]!]! - at[ends[k - 1]!]!,
        order: 0,
        struck: strike || crossed.some((c) => c.line === line && mid > c.b.minX - 0.1 && mid < c.b.maxX + 0.1),
      });
    }
    readingOrder(atoms.slice(run0), p.at(-1)![0] < p[0]![0]);
  }
  atoms.sort((a, b) => a.line - b.line || a.order - b.order || a.stroke - b.stroke || a.from - b.from);
  return { atoms, marks: marks.sort((a, b) => a.line - b.line || a.u - b.u), ...boundaries(atoms) };
}

function boundaries(atoms: readonly Atom[]): Pick<Ink, 'joints' | 'gap' | 'sum'> {
  const n = atoms.length;
  const joints = new Uint8Array(n + 1);
  const gap = new Float64Array(n + 1).fill(Infinity);
  const sum = new Float64Array(n + 1);
  const last = new Map<string, number>();
  atoms.forEach((a, i) => {
    sum[i + 1] = sum[i]! + a.len;
    last.set(`${a.stroke}:${a.from}`, i);
  });
  atoms.forEach((a, i) => {
    const next = last.get(`${a.stroke}:${a.to}`);
    if (next === undefined) return;
    for (let b = Math.min(i, next) + 1; b <= Math.max(i, next); b++) joints[b]!++;
  });
  let right = -Infinity;
  for (let b = 1; b < n; b++) {
    if (atoms[b]!.line !== atoms[b - 1]!.line) {
      right = -Infinity;
      continue;
    }
    right = Math.max(right, atoms[b - 1]!.u1);
    let left = Infinity;
    for (let k = b; k < Math.min(n, b + 10) && atoms[k]!.line === atoms[b]!.line; k++) left = Math.min(left, atoms[k]!.u0);
    gap[b] = left - right;
  }
  return { joints, gap, sum };
}

/** Schwerpunkt in v über die Punkte. */
export function meanV(atoms: readonly Atom[]): number {
  let s = 0;
  let w = 0;
  for (const a of atoms)
    for (let i = 0; i < a.dots.length; i += DOT) {
      s += a.dots[i + 1]! * a.dots[i + 3]!;
      w += a.dots[i + 3]!;
    }
  return w ? s / w : 0;
}

/** Teilt Atom k bei der Weglänge `at` (mm im Strich); die linke Hälfte steht danach zuerst. */
export function splitAtom(ink: Ink, k: number, at: number): Ink {
  const a = ink.atoms[k]!;
  const want = ((at - a.from) / (a.to - a.from)) * a.len;
  let i = 0;
  let len = 0;
  while (i < a.dots.length - DOT && len < want) {
    len += a.dots[i + 3]!;
    i += DOT;
  }
  const half = (dots: Dots, from: number, to: number, part: number): Atom => {
    let u0 = Infinity;
    let u1 = -Infinity;
    for (let d = 0; d < dots.length; d += DOT) {
      u0 = Math.min(u0, dots[d]!);
      u1 = Math.max(u1, dots[d]!);
    }
    return { ...a, dots, from, to, u0, u1, len: part };
  };
  const two = [half(a.dots.slice(0, i), a.from, at, len), half(a.dots.slice(i), at, a.to, a.len - len)];
  if (two[0]!.u0 + two[0]!.u1 > two[1]!.u0 + two[1]!.u1) two.reverse();
  const atoms = [...ink.atoms.slice(0, k), ...two, ...ink.atoms.slice(k + 1)];
  return { atoms, marks: ink.marks, ...boundaries(atoms) };
}
