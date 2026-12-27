import { itemStroke } from '../../engine/edit.ts';
import type { BezierAnchor, PathItem, Point } from '../../engine/types.ts';

/** Rechnen mit Bézier-Ankern, ohne Bedienung. */

export type Bezier = Extract<PathItem, { kind: 'bezier' }>;
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const long = (p: Point): number => Math.hypot(...p);
const pos = (a: BezierAnchor): Point => [a.x, a.y];

const segments = (b: Bezier): number => (b.closed ? b.anchors.length : b.anchors.length - 1);
const segment = (b: Bezier, i: number): [Point, Point, Point, Point] => {
  const [p, q] = [b.anchors[i]!, b.anchors[(i + 1) % b.anchors.length]!];
  return [pos(p), add(pos(p), p.out ?? [0, 0]), add(pos(q), q.in ?? [0, 0]), pos(q)];
};
const split = (s: [Point, Point, Point, Point], t: number): Point[] => {
  const [a, b, c] = [mix(s[0], s[1], t), mix(s[1], s[2], t), mix(s[2], s[3], t)];
  const [d, e] = [mix(a, b, t), mix(b, c, t)];
  return [a, d, mix(d, e, t), e, c];
};

/** Nächste Stelle auf dem Pfad. */
export function nearest(b: Bezier, p: Point): { segment: number; t: number; distance: number } {
  let best = { segment: 0, t: 0, distance: Infinity };
  const N = 24;
  for (let i = 0; i < segments(b); i++) {
    const s = segment(b, i);
    let [t, d] = [0, Infinity];
    for (let k = 0; k <= N; k++) {
      const q = split(s, k / N)[2]!;
      const v = long(sub(q, p));
      if (v < d) [t, d] = [k / N, v];
    }
    for (let step = 1 / N; step > 1e-4; step /= 2)
      for (const u of [t - step, t + step]) {
        if (u < 0 || u > 1) continue;
        const v = long(sub(split(s, u)[2]!, p));
        if (v < d) [t, d] = [u, v];
      }
    if (d < best.distance) best = { segment: i, t, distance: d };
  }
  return best;
}

/** Fügt einen Anker ein, ohne die Form zu ändern. */
export function insertAnchor(b: Bezier, i: number, t: number): Bezier {
  const next = (i + 1) % b.anchors.length;
  const [out, in1, at, out1, in2] = split(segment(b, i), t) as [Point, Point, Point, Point, Point];
  const anchors = b.anchors.map((a, k): BezierAnchor => ({ ...a, ...(k === i && a.out && { out: sub(out, pos(a)) }), ...(k === next && a.in && { in: sub(in2, pos(a)) }) }));
  const straight = !b.anchors[i]!.out && !b.anchors[next]!.in;
  anchors.splice(i + 1, 0, { x: at[0], y: at[1], in: straight ? null : sub(in1, at), out: straight ? null : sub(out1, at) });
  return { ...b, anchors };
}
/** Nimmt Anker weg; unter zwei bleibt vom Pfad nichts übrig. */
export function removeAnchors(b: Bezier, which: readonly number[]): Bezier | null {
  const anchors = b.anchors.filter((_, i) => !which.includes(i));
  return anchors.length < 2 ? null : { ...b, anchors, closed: b.closed && anchors.length > 2 };
}
export const moveAnchors = (b: Bezier, which: readonly number[], [dx, dy]: Point): Bezier => ({ ...b, anchors: b.anchors.map((a, i) => (which.includes(i) ? { ...a, x: a.x + dx, y: a.y + dy } : a)) });

/** Beide Griffe liegen auf einer Geraden durch den Anker. */
export function isSmooth({ in: i, out: o }: BezierAnchor): boolean {
  if (!i || !o) return false;
  const [a, b] = [long(i), long(o)];
  return a > 1e-6 && b > 1e-6 && (i[0] * o[0] + i[1] * o[1]) / (a * b) < -0.995;
}
/** Setzt einen Griff. An glatten Ankern dreht sich der andere mit, außer bei `free`. */
export function setHandle(b: Bezier, i: number, side: 'in' | 'out', to: Point, free: boolean): Bezier {
  return {
    ...b,
    anchors: b.anchors.map((a, k) => {
      if (k !== i) return a;
      const other = side === 'in' ? 'out' : 'in';
      const old = a[other];
      const l = long(to);
      const turned: Point | null = !free && old && isSmooth(a) && l > 1e-6 ? [(-to[0] / l) * long(old), (-to[1] / l) * long(old)] : old;
      return { ...a, [side]: l < 1e-6 ? null : to, [other]: turned };
    }),
  };
}
/** Macht aus einer Ecke einen glatten Anker und umgekehrt. */
export function toggleSmooth(b: Bezier, which: readonly number[], smooth?: boolean): Bezier {
  const n = b.anchors.length;
  return {
    ...b,
    anchors: b.anchors.map((a, i) => {
      if (!which.includes(i)) return a;
      if (!(smooth ?? !isSmooth(a))) return { ...a, in: null, out: null };
      const before = b.closed || i > 0 ? b.anchors[(i + n - 1) % n]! : a;
      const after = b.closed || i < n - 1 ? b.anchors[(i + 1) % n]! : a;
      const along = sub(pos(after), pos(before));
      const l = long(along) || 1;
      const unit: Point = [along[0] / l, along[1] / l];
      const reach = (o: BezierAnchor): number => long(sub(pos(o), pos(a))) / 3;
      const [r, s] = [reach(before), reach(after)];
      return { ...a, in: r ? [-unit[0] * r, -unit[1] * r] : null, out: s ? [unit[0] * s, unit[1] * s] : null };
    }),
  };
}
export const curveOf = (b: Bezier): Point[] => itemStroke(b);
