import type { Point } from '../types.ts';

/**
 * Formvergleich ohne Strichreihenfolge und -richtung: Weglänge je Rasterzelle und Strichrichtung,
 * waagerecht um die Mitte des Buchstabens, senkrecht fest zur Grundlinie. Einheit ist die x-Höhe.
 */
const CELL = 0.3;
const COLS = 9;
const ROWS = 11;
const Y0 = -1.05;
const DIRS = 4;
export const DIM = COLS * ROWS * DIRS;

/** Punkte dicht hintereinander: u, v, Richtung (0..4) und Weglänge. */
export type Dots = Float32Array;
export const DOT = 4;

export function dotsOf(p: readonly Point[]): Dots {
  const out = new Float32Array(Math.max(0, p.length - 1) * DOT);
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1]!;
    const [bx, by] = p[i]!;
    let a = Math.atan2(by - ay, bx - ax);
    if (a < 0) a += Math.PI;
    out.set([(ax + bx) / 2, (ay + by) / 2, ((a / Math.PI) * DIRS) % DIRS, Math.hypot(bx - ax, by - ay)], (i - 1) * DOT);
  }
  return out;
}

export function splat(out: Float32Array, d: Dots, mid: number): void {
  for (let i = 0; i < d.length; i += DOT) {
    const x = Math.min(COLS - 1.001, Math.max(0, (d[i]! - mid) / CELL + (COLS - 1) / 2));
    const y = Math.min(ROWS - 1.001, Math.max(0, (d[i + 1]! - Y0) / CELL));
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const fx = x - cx;
    const fy = y - cy;
    const a = d[i + 2]!;
    const ca = Math.floor(a);
    const fa = a - ca;
    const len = d[i + 3]!;
    for (let k = 0; k < 2; k++) {
      const dir = (ca + k) % DIRS;
      const w = len * (k ? fa : 1 - fa);
      const at = (cy * COLS + cx) * DIRS + dir;
      out[at]! += w * (1 - fx) * (1 - fy);
      out[at + DIRS]! += w * fx * (1 - fy);
      out[at + COLS * DIRS]! += w * (1 - fx) * fy;
      out[at + (COLS + 1) * DIRS]! += w * fx * fy;
    }
  }
}

/** Nur die belegten Zellen, Wurzel der Weglänge: Das Skalarprodukt misst dann die gemeinsame Weglänge. */
export interface Sparse {
  at: Uint16Array;
  root: Float32Array;
}

export function sparse(dense: Float32Array): Sparse {
  let n = 0;
  for (let i = 0; i < DIM; i++) if (dense[i]! > 1e-5) n++;
  const at = new Uint16Array(n);
  const root = new Float32Array(n);
  n = 0;
  for (let i = 0; i < DIM; i++)
    if (dense[i]! > 1e-5) {
      at[n] = i;
      root[n++] = Math.sqrt(dense[i]!);
    }
  return { at, root };
}

export interface Template {
  root: Float32Array;
  len: number;
  width: number;
  /** Aufschlag je Weglänge für unsichere Vorlagen. */
  handicap: number;
}

export function overlap(f: Sparse, root: Float32Array): number {
  const { at, root: v } = f;
  let s = 0;
  for (let i = 0; i < at.length; i++) s += v[i]! * root[at[i]!]!;
  return s;
}

/** 0 = deckungsgleich, 1 = nichts gemeinsam. */
export function apart(a: Template, b: Template): number {
  let s = 0;
  for (let i = 0; i < DIM; i++) s += a.root[i]! * b.root[i]!;
  return 1 - (2 * s) / (a.len + b.len);
}

/** Vorlage aus Weglängen je Zelle. */
export function template(dense: Float32Array, width: number, handicap = 0): Template {
  let len = 0;
  const root = dense.map((v) => {
    len += v;
    return Math.sqrt(v);
  });
  return { root, len, width, handicap };
}
