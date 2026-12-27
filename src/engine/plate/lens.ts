import { applyH, type Homography, homography, invertH, solve } from '../imaging/homography.ts';
import type { Point } from '../types.ts';

/** Abbildung zwischen Foto und Platte: erst die Linse gerade biegen, dann perspektivisch auf Matten-mm. */
export interface Lens {
  w: number;
  h: number;
  /** Gerades Bild (relativ zur halben Diagonale, Mitte 0) → Matten-mm. */
  toMat: Homography;
  /** Radiale Verzeichnung. */
  k1: number;
  k2: number;
}

const half = (l: { w: number; h: number }): number => Math.hypot(l.w, l.h) / 2;

export function toMat(l: Lens, [x, y]: Point): Point {
  const s = half(l);
  const u = (x - l.w / 2) / s;
  const v = (y - l.h / 2) / s;
  const r2 = u * u + v * v;
  const k = 1 + l.k1 * r2 + l.k2 * r2 * r2;
  return applyH(l.toMat, [u * k, v * k]);
}

/** Matten-mm → Bildpixel. Die Umkehrung der Homographie steckt im Rückgabewert, damit sie nicht je Pixel neu entsteht. */
export function imager(l: Lens): (p: Point) => Point {
  const back = invertH(l.toMat);
  const s = half(l);
  return (p) => {
    const [x, y] = applyH(back, p);
    let [u, v] = [x, y];
    for (let i = 0; i < 5; i++) {
      const r2 = u * u + v * v;
      const k = 1 + l.k1 * r2 + l.k2 * r2 * r2;
      [u, v] = [x / k, y / k];
    }
    return [u * s + l.w / 2, v * s + l.h / 2];
  };
}

export function lensFrom(image: readonly Point[], mat: readonly Point[], w: number, h: number): Lens | null {
  const s = Math.hypot(w, h) / 2;
  const m = homography(image.map(([x, y]): Point => [(x - w / 2) / s, (y - h / 2) / s]), mat);
  return m && { w, h, toMat: m, k1: 0, k2: 0 };
}

/** Beobachtung: Bildpunkt und wo er auf der Matte liegt; `null` = in dieser Richtung unbekannt (Punkt auf einer Kante). */
export interface Sighting {
  at: Point;
  mat: [number | null, number | null];
  /** Erwarteter Messfehler in mm. */
  sigma: number;
}

export interface Fit {
  lens: Lens;
  /** Streuung der Beobachtungen gegen die Abbildung, relativ zu `sigma`. */
  spread: number;
  /** Voraussichtlicher Lagefehler (1 σ) an einer Stelle der Matte in mm: wächst, wo das Raster verdeckt ist. */
  errorAt(p: Point): number;
}

/** Übliche Größe der Restverzeichnung von Handyfotos; hält die Werte fest, wo zu wenig Raster zu sehen ist. */
const PRIOR = [0.05, 0.04] as const;

const params = (l: Lens): number[] => [...l.toMat.slice(0, 8), l.k1, l.k2];
const build = (l: Lens, p: readonly number[]): Lens => ({ ...l, toMat: [...p.slice(0, 8), 1] as unknown as Homography, k1: p[8]!, k2: p[9]! });

/** Ausgleich nach Gauß-Newton über Homographie und Verzeichnung; Ausreißer verlieren ihr Gewicht. */
export function fitLens(start: Lens, seen: readonly Sighting[], rounds = 8): Fit | null {
  let p = params({ ...start, toMat: start.toMat.map((v) => v / start.toMat[8]) as unknown as Homography });
  const residuals = (q: readonly number[]): number[] => {
    const l = build(start, q);
    return seen.flatMap((s) => {
      const m = toMat(l, s.at);
      return s.mat.flatMap((v, i) => (v === null ? [] : [(m[i]! - v) / s.sigma]));
    });
  };
  let normal: number[][] = [];
  for (let round = 0; round < rounds; round++) {
    const r = residuals(p);
    const columns = p.map((v, i) => {
      const d = Math.max(1e-6, Math.abs(v) * 1e-6);
      return residuals(p.map((x, k) => (k === i ? x + d : x))).map((q, k) => (q - r[k]!) / d);
    });
    const weight = r.map((v) => 1 / (1 + (v / 2.5) ** 2) ** 2);
    normal = columns.map((a) => columns.map((b) => a.reduce((s, v, i) => s + v * b[i]! * weight[i]!, 0)));
    const rhs = columns.map((a) => -a.reduce((s, v, i) => s + v * r[i]! * weight[i]!, 0));
    PRIOR.forEach((sigma, i) => {
      normal[8 + i]![8 + i]! += 1 / sigma ** 2;
      rhs[8 + i]! -= p[8 + i]! / sigma ** 2;
    });
    const step = solve(normal.map((x) => [...x]), rhs);
    if (!step || step.some((v) => !Number.isFinite(v))) return null;
    p = p.map((v, i) => v + step[i]!);
  }
  const lens = build(start, p);
  const sizes = residuals(p).map(Math.abs).sort((a, b) => a - b);
  const spread = (sizes[sizes.length >> 1] ?? 0) * 1.48;
  return {
    lens,
    spread,
    errorAt(q) {
      const at = imager(lens)(q);
      const base = toMat(lens, at);
      const jac = p.map((v, i) => {
        const d = Math.max(1e-6, Math.abs(v) * 1e-6);
        const m = toMat(build(start, p.map((x, k) => (k === i ? x + d : x))), at);
        return [(m[0] - base[0]) / d, (m[1] - base[1]) / d] as const;
      });
      const variance = [0, 1].reduce((sum, axis) => {
        const g = jac.map((c) => c[axis]!);
        const x = solve(normal.map((n) => [...n]), [...g]);
        return sum + (x ? g.reduce((s, v, i) => s + v * x[i]!, 0) : Infinity);
      }, 0);
      return Math.sqrt(variance) * Math.max(1, spread);
    },
  };
}
