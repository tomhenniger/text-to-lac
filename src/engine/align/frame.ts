import { bbox, clamp, resample, strokeLength } from '../geometry.ts';
import type { Point, Stroke } from '../types.ts';

export interface Line {
  /** Grundlinie: y = y0 + slope · x. */
  y: number;
  slope: number;
}
export interface Frame {
  lines: Line[];
  xh: number;
  /** Tangens der Neigung, positiv nach rechts. */
  slant: number;
}

const median = (v: number[]): number => (v.length ? v.sort((a, b) => a - b)[v.length >> 1]! : 0);

/** Umkehrpunkte in y samt Hub zwischen ihnen; kleine Zittrigkeit unter `eps` zählt nicht. */
function extrema(s: Stroke, eps: number): { tops: Point[]; bottoms: Point[]; lifts: number[] } {
  const tops: Point[] = [];
  const bottoms: Point[] = [];
  const lifts: number[] = [];
  let dir = 0;
  let ref = s[0]!;
  let last: Point | null = null;
  const turn = (p: Point): void => {
    if (last) lifts.push(Math.abs(p[1] - last[1]));
    last = p;
  };
  for (const p of s) {
    const d = p[1] - ref[1];
    if (dir === 0) {
      if (Math.abs(d) > eps) {
        (d > 0 ? tops : bottoms).push(ref);
        turn(ref);
        dir = Math.sign(d);
        ref = p;
      }
    } else if (d * dir >= 0) ref = p;
    else if (-d * dir > eps) {
      (dir > 0 ? bottoms : tops).push(ref);
      turn(ref);
      dir = -dir;
      ref = p;
    }
  }
  if (dir) {
    (dir > 0 ? bottoms : tops).push(ref);
    turn(ref);
  }
  return { tops, bottoms, lifts };
}

/** Häufigster Wert mit Glockenfenster. */
function mode(v: readonly number[], lo: number, hi: number, sigma: number, weight?: (x: number) => number): number {
  let best = lo;
  let top = -1;
  for (let c = lo; c <= hi; c += sigma / 3) {
    let s = 0;
    for (const x of v) if (Math.abs(x - c) < 3 * sigma) s += Math.exp(-((x - c) ** 2) / (2 * sigma * sigma));
    if (weight) s *= weight(c);
    if (s > top) {
      top = s;
      best = c;
    }
  }
  return best;
}

/** Häufigste Richtung der steilen Striche; Aufstriche sind schräger und streuen stärker. */
export function slantOf(strokes: readonly Stroke[], step: number): number {
  const N = 101;
  const hist = new Float64Array(N);
  for (const s of strokes) {
    const p = resample(s, step);
    for (let i = 2; i < p.length; i++) {
      const dy = p[i - 2]![1] - p[i]![1];
      if (Math.abs(dy) < step) continue;
      const deg = (Math.atan((p[i]![0] - p[i - 2]![0]) / dy) * 180) / Math.PI;
      const k = Math.round(deg + 50);
      if (k >= 0 && k < N) hist[k]!++;
    }
  }
  let best = 50;
  let top = -1;
  for (let c = 5; c < N - 5; c++) {
    let v = 0;
    for (let k = -8; k <= 8; k++) v += (hist[c + k] ?? 0) * Math.exp(-(k * k) / 24);
    v *= 1 - Math.abs(c - 55) / 120;
    if (v > top) {
      top = v;
      best = c;
    }
  }
  return Math.tan(((best - 50) * Math.PI) / 180);
}

/** `expected`: Weglänge des ganzen Texts in x-Höhen laut Vorlagen; hält die Schätzung der x-Höhe auf Kurs. */
export function findFrame(strokes: readonly Stroke[], known?: readonly Line[], expected = 0): Frame {

  const all = strokes.map((s) => ({ s, e: extrema(s, 0.35) }));
  const lifts = all.flatMap((a) => a.e.lifts).filter((l) => l > 0.6);
  const big = lifts.sort((a, b) => a - b)[Math.floor(lifts.length * 0.9)] ?? 3;
  const byInk = expected ? strokes.reduce((s, p) => s + strokeLength(p), 0) / expected : 0;
  const byLift = median(lifts.filter((l) => l > big * 0.3)) || 2.5;
  const guess = byInk ? Math.sqrt(byInk * clamp(byLift, byInk * 0.7, byInk * 1.4)) : byLift;

  const pts = strokes.flatMap((s) => resample(s, guess / 6));
  let lines: Line[];
  if (known?.length) lines = known.map((l) => ({ ...l }));
  else {
    // Schräglage des Blatts: das schärfste Zeilenprofil gewinnt.
    const bin = guess / 6;
    const profile = (k: number): Float64Array => {
      const y = pts.map((p) => p[1] - k * p[0]);
      const lo = y.reduce((a, b) => Math.min(a, b), Infinity);
      const hi = y.reduce((a, b) => Math.max(a, b), -Infinity);
      const h = new Float64Array(Math.ceil((hi - lo) / bin) + 12);
      for (const v of y) h[Math.floor((v - lo) / bin) + 6]!++;
      origin = lo - 6 * bin;
      return h;
    };
    let origin = 0;
    let skew = 0;
    let sharp = -1;
    for (let deg = -6; deg <= 6; deg += 0.25) {
      const k = Math.tan((deg * Math.PI) / 180);
      const v = profile(k).reduce((a, b) => a + b * b, 0) * (1 - Math.abs(deg) * 0.004);
      if (v > sharp) {
        sharp = v;
        skew = k;
      }
    }
    const h = profile(skew);
    const soft = h.map((_, i) => {
      let v = 0;
      for (let k = -7; k <= 7; k++) v += (h[i + k] ?? 0) * Math.exp(-(k * k) / 8);
      return v;
    });
    const peaks: number[] = [];
    const max = soft.reduce((a, b) => Math.max(a, b), 0);
    for (const i of [...soft.keys()].sort((a, b) => soft[b]! - soft[a]!)) {
      if (soft[i]! < Math.max(max * 0.04, 8)) break;
      if (soft[i]! >= (soft[i - 1] ?? 0) && soft[i]! >= (soft[i + 1] ?? 0) && peaks.every((p) => Math.abs(p - i) * bin > guess * 1.7)) peaks.push(i);
    }
    lines = peaks.sort((a, b) => a - b).map((i) => ({ y: origin + (i + 0.5) * bin + guess / 2, slope: skew }));
  }

  // Grundlinie je Zeile: dort sitzen die meisten unteren Umkehrpunkte.
  const bottoms = all.flatMap((a) => a.e.bottoms);
  const tops = all.flatMap((a) => a.e.tops);
  const sigma = guess * 0.12;
  lines = lines.map((l) => {
    const near = bottoms.map((p): Point => [p[0], p[1] - l.y - l.slope * p[0]]).filter((p) => Math.abs(p[1]) < guess * 0.75);
    if (near.length < 4) return l;
    const mid = median(near.map((p) => p[0]));
    let best = { v: -1, y: 0, k: 0 };
    for (let k = -0.024; k <= 0.0241; k += 0.004) {
      const v = near.map((p) => p[1] - k * (p[0] - mid));
      const y = mode(v, -guess * 0.7, guess * 0.7, sigma);
      const score = v.reduce((s, x) => s + Math.exp(-((x - y) ** 2) / (2 * sigma * sigma)), 0) * (1 - Math.abs(k) * 4) * (1 - Math.abs(y / guess) * 0.25);
      if (score > best.v) best = { v: score, y, k };
    }
    return { y: l.y + best.y - best.k * mid, slope: l.slope + best.k };
  });
  const above = tops.flatMap((p) => {
    const i = nearestLine(lines, p, guess);
    return i < 0 ? [] : [lines[i]!.y + lines[i]!.slope * p[0] - p[1]];
  });
  const xh = mode(above.filter((v) => v > guess * 0.4 && v < guess * 2), guess * 0.55, guess * 1.6, guess * 0.09, (v) => Math.exp(-(Math.log(v / guess) ** 2) / 0.1)) || guess;
  return { lines, xh, slant: slantOf(strokes, xh / 8) };
}

export function nearestLine(lines: readonly Line[], [x, y]: Point, xh: number): number {
  let best = -1;
  let d = Infinity;
  lines.forEach((l, i) => {
    const v = Math.abs(l.y + l.slope * x - xh / 2 - y);
    if (v < d) {
      d = v;
      best = i;
    }
  });
  return best;
}

export const centerOf = (s: Stroke): Point => {
  const b = bbox([s])!;
  let y = 0;
  for (const p of s) y += p[1];
  return [(b.minX + b.maxX) / 2, y / s.length];
};
