import { anchorsToCubics, cubicsToAnchors, flattenCubics, smoothCurves } from './centerline/bezier.ts';
import { joinTouching } from './font/build.ts';
import { bbox, type Box, clipSegment, dist, lerp, resample, strokeLength } from './geometry.ts';
import type { PathItem, Point, Stroke } from './types.ts';

const FLAT = 0.02;

/** Linienzug eines Pfads in Ebenen-mm. */
export const itemStroke = (item: PathItem): Stroke => (item.kind === 'line' ? item.points : flattenCubics(anchorsToCubics(item.anchors, item.closed), FLAT));

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Strich, der dem Punkt am nächsten liegt, höchstens `reach` entfernt. */
export function hitStroke(strokes: readonly Stroke[], p: Point, reach: number): number | null {
  let best: number | null = null;
  let d = reach;
  strokes.forEach((s, i) => {
    for (let k = 1; k < s.length; k++) {
      const v = distToSegment(p, s[k - 1]!, s[k]!);
      if (v <= d) {
        d = v;
        best = i;
      }
    }
  });
  return best;
}

/** Striche, die das Auswahlrechteck berühren. */
export const strokesIn = (strokes: readonly Stroke[], box: Box): number[] => strokes.flatMap((s, i) => (s.some((_, k) => k > 0 && clipSegment(s[k - 1]!, s[k]!, box)) ? [i] : []));

/** Radiert entlang `path`: Was näher als `radius` liegt, fällt weg, Striche zerfallen in die Reste. */
export function erase(strokes: readonly Stroke[], path: Stroke, radius: number): Stroke[] {
  const reach = bbox([path]);
  if (!reach) return [...strokes];
  const hit = (p: Point): boolean => (path.length === 1 ? dist(p, path[0]!) < radius : path.some((_, k) => k > 0 && distToSegment(p, path[k - 1]!, path[k]!) < radius));
  const step = Math.max(0.05, radius / 6);
  return strokes.flatMap((s) => {
    const b = bbox([s]);
    if (!b || b.maxX < reach.minX - radius || b.minX > reach.maxX + radius || b.maxY < reach.minY - radius || b.minY > reach.maxY + radius) return [s];
    const out: Stroke[] = [];
    let cur: Stroke = [];
    let before: Point | null = null;
    const flush = (): void => {
      // Der letzte freie Zwischenpunkt bildet den Rand der Lücke.
      if (before && cur.length && cur[cur.length - 1] !== before) cur.push(before);
      if (strokeLength(cur) > step) out.push(cur);
      cur = [];
      before = null;
    };
    s.forEach((q, k) => {
      const from = s[k - 1] ?? q;
      const n = Math.max(1, Math.ceil(dist(from, q) / step));
      for (let i = k ? 1 : n; i <= n; i++) {
        const p = i === n ? q : lerp(from, q, i / n);
        if (hit(p)) flush();
        else {
          if (i === n || !cur.length) cur.push(p);
          before = p;
        }
      }
    });
    flush();
    return out;
  });
}

/** Glättet einen Strich; Ecken bleiben. `amount` = größte erlaubte Abweichung in mm. */
export function smoothStroke(s: Stroke, amount: number): Stroke {
  if (s.length < 3 || !(amount > 0)) return s;
  const even = resample(s, Math.max(0.1, amount / 2));
  return flattenCubics(smoothCurves(even, { tolerance: amount, cornerReach: Math.max(0.8, amount * 3) }), FLAT);
}

/** Verbindet Striche, deren Enden höchstens `gap` auseinander liegen. */
export const joinStrokes = joinTouching;

/** Macht aus einem Strich einen Bézier-Pfad mit möglichst wenigen Ankern. */
export function toBezier(s: Stroke, color: string | null, tolerance = 0.08): PathItem {
  const { anchors, closed } = cubicsToAnchors(smoothCurves(resample(s, 0.2), { tolerance, cornerReach: 0.8 }));
  return anchors.length > 1 ? { kind: 'bezier', anchors, closed, color } : { kind: 'line', points: s, color };
}

export const toLine = (item: PathItem): PathItem => (item.kind === 'line' ? item : { kind: 'line', points: itemStroke(item), color: item.color });
