import { type Box, bbox, sheetToMat } from './geometry.ts';
import { MAT } from './machine/a2l.ts';
import { NO_OFFSET, type Offset, reachable } from './output/guard.ts';
import { boxPoly, sheetPoly, unreachable } from './reach.ts';
import type { Paper, Point } from './types.ts';

const EPS = 1e-6;
export interface Better {
  /** Verschieben auf der Matte in mm (nach rechts, nach vorn) oder um 90° drehen. */
  kind: 'shift' | 'turn';
  dx: number;
  dy: number;
  paper: Paper;
  /** Danach erreicht der Stift das ganze Blatt. */
  all: boolean;
}
/** Bis hierher trägt die Platte ein Blatt; ringsum ist sie etwas größer als die Matte. */
const SPARE = 20;
const placed = (paper: Paper, poly: readonly Point[] = sheetPoly(paper)): Box => bbox([poly.map(sheetToMat(paper))])!;
/** Kürzeste Verschiebung, mit der `lo..hi` in `from..to` liegt oder, wenn es größer ist, es ganz überdeckt. */
const into = (lo: number, hi: number, from: number, to: number): number => {
  const [a, b] = [from - lo, to - hi];
  return a <= b ? Math.min(Math.max(0, a), b) : Math.max(Math.min(0, a), b);
};

/**
 * Wie das Papier liegen müsste, damit der Stift mehr davon erreicht; mit `ink` (Rahmen der Tinte auf dem Blatt)
 * wenigstens alles Gezeichnete. Lieber verschieben als drehen. `null`: Anders liegt es nicht besser.
 */
export function betterPlace(paper: Paper, offset: Offset = NO_OFFSET, ink: Box | null = null): Better | null {
  const reach = reachable('draw', offset);
  const now = unreachable(paper, offset).share;
  const round = (v: number): number => Math.sign(v) * Math.ceil(Math.abs(v) - 1e-6);
  const moved = (p: Paper, b: Box): Paper => ({ ...p, matX: p.matX + round(into(b.minX, b.maxX, reach.minX, reach.maxX)), matY: p.matY + round(into(b.minY, b.maxY, reach.minY, reach.maxY)) });
  const carried = (p: Paper): boolean => {
    const b = placed(p);
    return b.minX >= -SPARE && b.minY >= -SPARE && b.maxX <= MAT.w + SPARE && b.maxY <= MAT.h + SPARE;
  };
  const inked = (p: Paper): boolean => {
    if (!ink) return true;
    const b = placed(p, boxPoly(ink));
    return b.minX >= reach.minX - EPS && b.minY >= reach.minY - EPS && b.maxX <= reach.maxX + EPS && b.maxY <= reach.maxY + EPS;
  };
  const turned: Paper = { ...paper, rotation: (Math.round(paper.rotation / 90) * 90 + 90) % 360, matX: 0, matY: 0 };
  const b = placed(turned);
  const across = moved({ ...turned, matX: (MAT.w - b.maxX - b.minX) / 2, matY: MAT.h - b.maxY }, { ...b, minX: (MAT.w - b.maxX + b.minX) / 2, maxX: (MAT.w + b.maxX - b.minX) / 2, minY: MAT.h - b.maxY + b.minY, maxY: MAT.h });
  const ways: [Better['kind'], Paper][] = [['shift', moved(paper, placed(paper))], ['turn', across]];
  if (ink) ways.splice(1, 0, ['shift', moved(paper, placed(paper, boxPoly(ink)))]);
  const good = ways.flatMap(([kind, next]) => {
    const { share } = unreachable(next, offset);
    if (!carried(next) || !inked(next) || (!ink && share > now - 0.05)) return [];
    return [{ kind, dx: next.matX - paper.matX, dy: next.matY - paper.matY, paper: next, all: share < 0.002 }];
  });
  return good.find((w) => w.all) ?? good[0] ?? null;
}
