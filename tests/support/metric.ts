import { bbox, resample, strokeLength } from '../../src/engine/geometry.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';

function distToSet(p: Point, set: Stroke[]): number {
  let best = Infinity;
  for (const s of set)
    for (let i = 1; i < s.length; i++) {
      const [ax, ay] = s[i - 1]!;
      const [bx, by] = s[i]!;
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2)) : 0;
      const d = Math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t);
      if (d < best) best = d;
    }
  return best;
}

const samples = (set: Stroke[], step: number): Point[] => set.flatMap((s) => resample(s, step));

/** Summe der Richtungsänderungen in Grad je mm: verrät zittrige Linien, die im Abstand nicht auffallen. */
export function turning(set: Stroke[], step = 0.25): number {
  let sum = 0;
  let len = 0;
  for (const s of set) {
    const p = resample(s, step);
    len += strokeLength(s);
    for (let i = 2; i < p.length; i++) {
      const t = Math.atan2(p[i]![1] - p[i - 1]![1], p[i]![0] - p[i - 1]![0]) - Math.atan2(p[i - 1]![1] - p[i - 2]![1], p[i - 1]![0] - p[i - 2]![0]);
      sum += Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
    }
  }
  return len ? (sum * 180) / Math.PI / len : 0;
}

/**
 * Zahl der Striche ohne doppelt gefahrene Stücke. Manche Vorlagen fahren Serifen ohne Absetzen zurück;
 * auf dem Papier liegt dort nur eine Linie, der Rückweg ist aus keinem Bild zu erkennen.
 */
export function visibleStrokes(set: Stroke[], step = 0.05): number {
  const near = 0.12;
  const seen: Point[] = [];
  let count = 0;
  for (const s of set) {
    const p = resample(s, step);
    const own = Math.round(0.4 / step);
    const covered = p.map(([x, y], i) => {
      const hit = (q: Point): boolean => Math.hypot(q[0] - x, q[1] - y) < near;
      if (seen.some(hit)) return true;
      for (let k = 0; k < i - own; k++) if (hit(p[k]!)) return true;
      return false;
    });
    // Kreuzungen und Berührungen decken nur kurz ab und trennen nicht.
    let i = 0;
    while (i < covered.length) {
      let j = i;
      while (j < covered.length && covered[j] === covered[i]) j++;
      if (covered[i] && (j - i) * step < 0.5) covered.fill(false, i, j);
      i = j;
    }
    i = 0;
    let pieces = 0;
    while (i < covered.length) {
      let j = i;
      while (j < covered.length && covered[j] === covered[i]) j++;
      if (!covered[i] && (j - i) * step >= 0.45) pieces++;
      i = j;
    }
    // Punkte sind kürzer als jedes Stück und zählen trotzdem.
    count += strokeLength(s) < 0.45 ? 1 : pieces;
    seen.push(...p);
  }
  return count;
}

export interface Comparison {
  /** Mittlerer Abstand in beide Richtungen: Wahrheit → Ergebnis bestraft Fehlendes, Ergebnis → Wahrheit Erfundenes. */
  mean: number;
  p95: number;
  strokeError: number;
  turnTruth: number;
  turnResult: number;
}

/** `shiftX`: v1 rückt Glyphen links bündig, darum wird für beide Verfahren die beste waagerechte Lage gesucht. */
export function compare(truth: Stroke[], result: Stroke[], shiftX: boolean, step = 0.1): Comparison {
  const T = samples(truth, step);
  const measure = (set: Stroke[]): number[] => [...T.map((p) => distToSet(p, set)), ...samples(set, step).map((p) => distToSet(p, truth))];
  const move = (dx: number): Stroke[] => (dx ? result.map((s) => s.map(([x, y]): Point => [x + dx, y])) : result);
  const mean = (d: number[]): number => d.reduce((a, b) => a + b, 0) / d.length;
  let dx = 0;
  if (shiftX) {
    dx = bbox(truth)!.minX - bbox(result)!.minX;
    for (const h of [0.2, 0.1, 0.05, 0.025]) {
      const c = [-2, -1, 0, 1, 2].map((k) => dx + k * h);
      const m = c.map((v) => mean(measure(move(v))));
      dx = c[m.indexOf(Math.min(...m))]!;
    }
  }
  const d = measure(move(dx)).sort((a, b) => a - b);
  return { mean: mean(d), p95: d[Math.floor(d.length * 0.95)]!, strokeError: Math.abs(result.length - truth.length), turnTruth: turning(truth), turnResult: turning(result) };
}
