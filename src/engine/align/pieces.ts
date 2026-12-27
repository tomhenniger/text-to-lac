import { dist, lerp } from '../geometry.ts';
import type { Stroke } from '../types.ts';
import type { PenStroke, Piece } from './types.ts';

/** Schneidet einen Abschnitt nach Weglänge heraus. */
export function slicePiece(s: Stroke, { from, to }: Pick<Piece, 'from' | 'to'>): Stroke {
  const out: Stroke = [];
  let at = 0;
  for (let i = 1; i < s.length; i++) {
    const [a, b] = [s[i - 1]!, s[i]!];
    const d = dist(a, b);
    const end = at + d;
    if (d > 0 && end > from && at < to) {
      if (!out.length) out.push(lerp(a, b, Math.max(0, (from - at) / d)));
      out.push(lerp(a, b, Math.min(1, (to - at) / d)));
    }
    at = end;
  }
  return out;
}

/** Striche eines Buchstabens in Schreibreihenfolge, in mm auf dem Blatt. */
export const strokesOf = (pieces: readonly Piece[], strokes: readonly PenStroke[]): Stroke[] =>
  [...pieces]
    .sort((a, b) => a.stroke - b.stroke || a.from - b.from)
    .map((p) => slicePiece(strokes[p.stroke]!.points, p))
    .filter((s) => s.length > 1);
