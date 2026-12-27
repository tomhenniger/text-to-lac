import type { Point } from '../types.ts';

export type Homography = readonly [number, number, number, number, number, number, number, number, number];

export function applyH(m: Homography, [x, y]: Point): Point {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

export function invertH(m: Homography): Homography {
  const [a, b, c, d, e, f, g, h, i] = m;
  const r = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
  const s = r[8]! || 1;
  return r.map((v) => v / s) as unknown as Homography;
}

/** Löst A·x = b nach Gauß mit Pivotsuche; null bei singulärer Matrix. Zerstört die Eingabe. */
export function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (Math.abs(A[p]![c]!) < 1e-12) return null;
    [A[c], A[p]] = [A[p]!, A[c]!];
    [b[c], b[p]] = [b[p]!, b[c]!];
    for (let r = c + 1; r < n; r++) {
      const f = A[r]![c]! / A[c]![c]!;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r]![k]! -= f * A[c]![k]!;
      b[r]! -= f * b[c]!;
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    for (let k = r + 1; k < n; k++) b[r]! -= A[r]![k]! * b[k]!;
    b[r]! /= A[r]![r]!;
  }
  return b;
}

/** Kleinste Quadrate über die Normalgleichungen. */
export function leastSquares(rows: readonly (readonly number[])[], rhs: readonly number[], weights?: readonly number[]): number[] | null {
  const n = rows[0]?.length ?? 0;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  rows.forEach((row, i) => {
    const w = weights?.[i] ?? 1;
    for (let r = 0; r < n; r++) {
      const v = row[r]! * w;
      b[r]! += v * rhs[i]!;
      for (let c = 0; c < n; c++) A[r]![c]! += v * row[c]!;
    }
  });
  return solve(A, b);
}

/** Abbildung from → to aus mindestens vier Punktpaaren; null bei entarteter Lage. */
export function homography(from: readonly Point[], to: readonly Point[]): Homography | null {
  const norm = (pts: readonly Point[]): [number, number, number] => {
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const d = pts.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / pts.length;
    return [cx, cy, d || 1];
  };
  const [fx, fy, fs] = norm(from);
  const [tx, ty, ts] = norm(to);
  const rows: number[][] = [];
  const rhs: number[] = [];
  from.forEach((p, i) => {
    const x = (p[0] - fx) / fs;
    const y = (p[1] - fy) / fs;
    const u = (to[i]![0] - tx) / ts;
    const v = (to[i]![1] - ty) / ts;
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]);
    rhs.push(u, v);
  });
  const h = leastSquares(rows, rhs);
  if (!h) return null;
  const [a, b, c, d, e, f, g, k] = h as [number, number, number, number, number, number, number, number];
  // Normierung zurückrechnen: T⁻¹ · H · N
  const row1 = [ts * a + tx * g, ts * b + tx * k, ts * c + tx];
  const row2 = [ts * d + ty * g, ts * e + ty * k, ts * f + ty];
  const row3 = [g, k, 1];
  const back = (r: number[]): number[] => [r[0]! / fs, r[1]! / fs, r[2]! - (r[0]! * fx + r[1]! * fy) / fs];
  const m = [...back(row1), ...back(row2), ...back(row3)];
  return m[8] ? (m.map((v) => v / m[8]!) as unknown as Homography) : null;
}
