import { dist } from '../geometry.ts';
import type { BezierAnchor, Point, Stroke } from '../types.ts';

export type Cubic = [Point, Point, Point, Point];

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
const unit = (a: Point): Point => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};

export function cubicAt([a, b, c, d]: Cubic, t: number): Point {
  const u = 1 - t;
  const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0], k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]];
}

/** Unterteilt adaptiv, bis die Sehne höchstens `tol` abweicht. Der Startpunkt wird nicht ausgegeben. */
export function flattenCubic(c: Cubic, tol: number, out: Stroke, depth = 0): void {
  const [p, q, r, s] = c;
  const ux = 3 * q[0] - 2 * p[0] - s[0];
  const uy = 3 * q[1] - 2 * p[1] - s[1];
  const vx = 3 * r[0] - p[0] - 2 * s[0];
  const vy = 3 * r[1] - p[1] - 2 * s[1];
  if (depth > 16 || Math.max(ux * ux, vx * vx) + Math.max(uy * uy, vy * vy) <= 16 * tol * tol) {
    out.push(s);
    return;
  }
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const pq = mid(p, q);
  const qr = mid(q, r);
  const rs = mid(r, s);
  const a = mid(pq, qr);
  const b = mid(qr, rs);
  const m = mid(a, b);
  flattenCubic([p, pq, a, m], tol, out, depth + 1);
  flattenCubic([m, b, rs, s], tol, out, depth + 1);
}

export function flattenCubics(curves: readonly Cubic[], tol: number): Stroke {
  if (!curves.length) return [];
  const out: Stroke = [curves[0]![0]];
  for (const c of curves) flattenCubic(c, tol, out);
  return out;
}

/** Kurvenanpassung nach Schneider (Graphics Gems I): so wenige Bézier-Stücke, wie `tol` erlaubt. */
export function fitCurve(pts: Stroke, tol: number, startTan?: Point, endTan?: Point): Cubic[] {
  const p = pts.filter((q, i) => i === 0 || dist(q, pts[i - 1]!) > 1e-9);
  if (p.length < 2) return [];
  return fitPiece(p, startTan ?? endTangent(p, tol), endTan ?? endTangent([...p].reverse(), tol), tol, 0);
}

/** Richtung am Anfang über eine kurze Strecke gemittelt, sonst bestimmt ein einzelner Punkt die ganze Kurve. */
function endTangent(p: Stroke, tol: number): Point {
  const reach = tol * 6;
  let i = 1;
  while (i < p.length - 1 && dist(p[0]!, p[i]!) < reach) i++;
  return unit(sub(p[i]!, p[0]!));
}

function fitPiece(p: Stroke, t0: Point, t1: Point, tol: number, depth: number): Cubic[] {
  const first = p[0]!;
  const last = p[p.length - 1]!;
  if (p.length === 2) {
    const d = dist(first, last) / 3;
    return [[first, [first[0] + t0[0] * d, first[1] + t0[1] * d], [last[0] + t1[0] * d, last[1] + t1[1] * d], last]];
  }
  let u = chordLengths(p);
  let best: Cubic | null = null;
  let worst = { error: Infinity, at: p.length >> 1 };
  for (let round = 0; round < 5; round++) {
    const c = solve(p, u, t0, t1);
    const e = maxError(p, u, c);
    if (e.error < worst.error) {
      worst = e;
      best = c;
    }
    if (e.error <= tol) return [c];
    if (e.error > tol * 6) break;
    u = u.map((t, i) => newton(c, p[i]!, t));
  }
  if (depth > 40 || p.length < 4) return best ? [best] : [];
  const k = Math.min(p.length - 2, Math.max(1, worst.at));
  const a = Math.max(0, k - 2);
  const b = Math.min(p.length - 1, k + 2);
  const dir = unit(sub(p[a]!, p[b]!));
  return [...fitPiece(p.slice(0, k + 1), t0, dir, tol, depth + 1), ...fitPiece(p.slice(k), [-dir[0], -dir[1]], t1, tol, depth + 1)];
}

function chordLengths(p: Stroke): number[] {
  const u = [0];
  for (let i = 1; i < p.length; i++) u.push(u[i - 1]! + dist(p[i - 1]!, p[i]!));
  const total = u[u.length - 1]!;
  return u.map((v) => v / total);
}

function solve(p: Stroke, u: number[], t0: Point, t1: Point): Cubic {
  const first = p[0]!;
  const last = p[p.length - 1]!;
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  for (let i = 0; i < p.length; i++) {
    const t = u[i]!;
    const s = 1 - t;
    const b1 = 3 * s * s * t;
    const b2 = 3 * s * t * t;
    const b01 = s * s * s + b1;
    const b23 = b2 + t * t * t;
    const a0: Point = [t0[0] * b1, t0[1] * b1];
    const a1: Point = [t1[0] * b2, t1[1] * b2];
    c00 += dot(a0, a0);
    c01 += dot(a0, a1);
    c11 += dot(a1, a1);
    const rest: Point = [p[i]![0] - first[0] * b01 - last[0] * b23, p[i]![1] - first[1] * b01 - last[1] * b23];
    x0 += dot(a0, rest);
    x1 += dot(a1, rest);
  }
  const det = c00 * c11 - c01 * c01;
  const chord = dist(first, last);
  let l0 = det ? (x0 * c11 - x1 * c01) / det : 0;
  let l1 = det ? (c00 * x1 - c01 * x0) / det : 0;
  const reach = u.length ? pathReach(p) : chord;
  if (!(l0 > 1e-6 * chord) || !(l1 > 1e-6 * chord) || l0 > reach || l1 > reach) l0 = l1 = Math.max(chord, reach * 0.5) / 3;
  return [first, [first[0] + t0[0] * l0, first[1] + t0[1] * l0], [last[0] + t1[0] * l1, last[1] + t1[1] * l1], last];
}

const pathReach = (p: Stroke): number => {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += dist(p[i - 1]!, p[i]!);
  return l;
};

function maxError(p: Stroke, u: number[], c: Cubic): { error: number; at: number } {
  let error = 0;
  let at = p.length >> 1;
  for (let i = 1; i < p.length - 1; i++) {
    const d = dist(p[i]!, cubicAt(c, u[i]!));
    if (d > error) {
      error = d;
      at = i;
    }
  }
  return { error, at };
}

function newton(c: Cubic, p: Point, t: number): number {
  const d1 = [0, 1, 2].map((i): Point => [3 * (c[i + 1]![0] - c[i]![0]), 3 * (c[i + 1]![1] - c[i]![1])]);
  const d2 = [0, 1].map((i): Point => [2 * (d1[i + 1]![0] - d1[i]![0]), 2 * (d1[i + 1]![1] - d1[i]![1])]);
  const u = 1 - t;
  const q = cubicAt(c, t);
  const a: Point = [u * u * d1[0]![0] + 2 * u * t * d1[1]![0] + t * t * d1[2]![0], u * u * d1[0]![1] + 2 * u * t * d1[1]![1] + t * t * d1[2]![1]];
  const b: Point = [u * d2[0]![0] + t * d2[1]![0], u * d2[0]![1] + t * d2[1]![1]];
  const e = sub(q, p);
  const den = dot(a, a) + dot(e, b);
  const next = den ? t - dot(e, a) / den : t;
  return next < 0 ? 0 : next > 1 ? 1 : next;
}

/** Stellen, an denen die Linie abknickt statt sich zu biegen: Richtungswechsel über `reach` beiderseits. */
export function findCorners(p: Stroke, reach: number, minTurnDeg: number, closed = false): number[] {
  const n = p.length;
  const limit = Math.cos((minTurnDeg * Math.PI) / 180);
  const turn = new Float64Array(n).fill(1);
  const walk = (i: number, dir: 1 | -1): Point | null => {
    let l = 0;
    let j = i;
    while (l < reach) {
      let k = j + dir;
      if (k < 0 || k >= n) {
        if (!closed) return null;
        k = dir > 0 ? 1 : n - 2;
      }
      l += dist(p[j]!, p[k]!);
      j = k;
      if (j === i) return null;
    }
    return p[j]!;
  };
  for (let i = closed ? 0 : 1; i < n - 1; i++) {
    const a = walk(i, -1);
    const b = walk(i, 1);
    if (a && b) turn[i] = dot(unit(sub(p[i]!, a)), unit(sub(b, p[i]!)));
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (turn[i]! > limit) continue;
    let peak = true;
    for (let j = i - 1; j >= 0 && dist(p[i]!, p[j]!) < reach && peak; j--) if (turn[j]! < turn[i]!) peak = false;
    for (let j = i + 1; j < n && dist(p[i]!, p[j]!) < reach && peak; j++) if (turn[j]! <= turn[i]!) peak = false;
    if (peak) out.push(i);
  }
  return out;
}

export interface SmoothOptions {
  /** Größte Abweichung der Kurve von den Punkten. */
  tolerance: number;
  /** Strecke, über die eine Ecke erkannt wird. */
  cornerReach: number;
  /** Ab welchem Knick eine Ecke spitz bleibt. */
  cornerDeg?: number;
}

/** Ersetzt eine abgetastete Linie durch glatte Bézier-Stücke; Ecken und geschlossene Formen bleiben erhalten. */
export function smoothCurves(p: Stroke, opt: SmoothOptions): Cubic[] {
  const closed = p.length > 3 && dist(p[0]!, p[p.length - 1]!) < 1e-6;
  let corners = findCorners(p, opt.cornerReach, opt.cornerDeg ?? 55, closed);
  let pts = p;
  if (closed) {
    const start = corners[0];
    if (start) {
      const ring = p.slice(0, -1);
      pts = [...ring.slice(start), ...ring.slice(0, start), ring[start]!];
      corners = corners.slice(1).map((c) => c - start);
    } else if (start === undefined) {
      const t = unit(sub(p[Math.min(2, p.length - 1)]!, p[Math.max(0, p.length - 3)]!));
      return fitCurve(p, opt.tolerance, t, [-t[0], -t[1]]);
    }
  }
  const cuts = [0, ...corners.filter((c) => c > 0 && c < pts.length - 1), pts.length - 1];
  return cuts.slice(1).flatMap((to, i) => fitCurve(pts.slice(cuts[i], to + 1), opt.tolerance));
}

export function cubicsToAnchors(curves: readonly Cubic[]): { anchors: BezierAnchor[]; closed: boolean } {
  if (!curves.length) return { anchors: [], closed: false };
  const anchors: BezierAnchor[] = [{ x: curves[0]![0][0], y: curves[0]![0][1], in: null, out: null }];
  for (const [a, b, c, d] of curves) {
    anchors[anchors.length - 1]!.out = sub(b, a);
    anchors.push({ x: d[0], y: d[1], in: sub(c, d), out: null });
  }
  const last = anchors[anchors.length - 1]!;
  const first = anchors[0]!;
  const closed = anchors.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6;
  if (closed) {
    first.in = last.in;
    anchors.pop();
  }
  return { anchors, closed };
}

export function anchorsToCubics(anchors: readonly BezierAnchor[], closed: boolean): Cubic[] {
  const n = anchors.length;
  if (n < 2) return [];
  return Array.from({ length: closed ? n : n - 1 }, (_, i): Cubic => {
    const a = anchors[i]!;
    const b = anchors[(i + 1) % n]!;
    return [
      [a.x, a.y],
      [a.x + (a.out?.[0] ?? 0), a.y + (a.out?.[1] ?? 0)],
      [b.x + (b.in?.[0] ?? 0), b.y + (b.in?.[1] ?? 0)],
      [b.x, b.y],
    ];
  });
}
