import { type Box, hatchPolygons } from './geometry.ts';
import { NO_OFFSET, type Offset, reachable } from './output/guard.ts';
import type { Paper, Point, ProcessKind, Stroke } from './types.ts';

/** Wo der Stift auf einem Blatt hinkommt und wo nicht, in Blatt-mm. Eine Quelle für Schraffur, Maße, Platz und Vorschläge. */

export type Side = 'back' | 'right' | 'front' | 'left';
type Spot = Pick<Paper, 'matX' | 'matY' | 'rotation'>;
/** Grenze der Maschine: Erreichbar ist nx·x + ny·y <= at. */
export interface Limit {
  side: Side;
  nx: number;
  ny: number;
  at: number;
}
const EPS = 1e-6;

export function limits(paper: Spot, offset: Offset = NO_OFFSET, process: ProcessKind = 'draw'): Limit[] {
  const a = reachable(process, offset);
  const angle = (paper.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)].map((v) => (Math.abs(v) < 1e-9 ? 0 : v)) as [number, number];
  return [
    { side: 'right', nx: c, ny: -s, at: a.maxX - paper.matX },
    { side: 'left', nx: -c, ny: s, at: paper.matX - a.minX },
    { side: 'front', nx: s, ny: c, at: a.maxY - paper.matY },
    { side: 'back', nx: -s, ny: -c, at: paper.matY - a.minY },
  ];
}
const past = (l: Limit, [x, y]: Point): number => l.nx * x + l.ny * y - l.at;

/** Der Teil eines konvexen Vielecks diesseits der Grenze, mit `beyond` der jenseits davon. */
function cut(poly: readonly Point[], l: Limit, beyond = false): Point[] {
  const d = poly.map((p) => (beyond ? -past(l, p) : past(l, p)));
  return poly.flatMap((p, i): Point[] => {
    const j = (i + 1) % poly.length;
    const [a, b, q] = [d[i]!, d[j]!, poly[j]!];
    const own: Point[] = a <= 0 ? [p] : [];
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) own.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
    return own;
  });
}
export const boxPoly = (b: Box): Point[] => [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
export const sheetPoly = ({ w, h }: Pick<Paper, 'w' | 'h'>): Point[] => boxPoly({ minX: 0, minY: 0, maxX: w, maxY: h });
const area = (p: readonly Point[]): number => Math.abs(p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length]![1] - y * p[(i + 1) % p.length]![0], 0)) / 2;
const middle = (p: readonly Point[]): Point => {
  let [x, y, a] = [0, 0, 0];
  p.forEach(([x1, y1], i) => {
    const [x2, y2] = p[(i + 1) % p.length]!;
    const k = x1 * y2 - x2 * y1;
    [x, y, a] = [x + (x1 + x2) * k, y + (y1 + y2) * k, a + 3 * k];
  });
  return [x / a, y / a];
};

export interface DeadZone {
  side: Side;
  /** So weit reicht das Blatt höchstens über den Stiftbereich hinaus, in mm. */
  depth: number;
  /** Überall gleich tief: Das Blatt liegt gerade. */
  even: boolean;
  /** Mitte der Fläche, die Richtung nach draußen und die Drehung der Kante in Grad. */
  at: Point;
  out: Point;
  angle: number;
}
export interface Unreachable {
  /** Schraffur, genau über dem unerreichbaren Teil. */
  hatch: Stroke[];
  /** Grenze des Stiftbereichs, soweit sie über die Fläche läuft. */
  edges: Stroke[];
  zones: DeadZone[];
  /** Anteil der Fläche, 0..1. */
  share: number;
}
const PITCH = 4;
/** Fester Ursprung weit draußen: So treffen sich die Linien benachbarter Flächen. */
const ORIGIN: Stroke = [[-3000, -3000], [-3000, -3000], [-3000, -3000]];

/** Was der Stift auf einer konvexen Fläche nicht erreicht: auf dem Blatt oder, für das Plattenfoto, auf der ganzen Platte. */
export function unreachable(paper: Paper, offset: Offset = NO_OFFSET, poly: readonly Point[] = sheetPoly(paper)): Unreachable {
  const all = limits(paper, offset);
  const over = all.filter((l) => poly.some((p) => past(l, p) > EPS));
  const inside = over.reduce<readonly Point[]>((p, l) => cut(p, l), poly);
  const whole = area(poly);
  return {
    hatch: over.length ? hatchPolygons([ORIGIN, [...poly], ...(inside.length > 2 ? [[...inside]] : [])], PITCH, -45) : [],
    edges: over.flatMap((l) => {
      const on = inside.filter((p) => Math.abs(past(l, p)) < EPS);
      return on.length > 1 ? [[on[0]!, on.at(-1)!]] : [];
    }),
    zones: over
      .map((l): DeadZone => {
        const zone = cut(poly, l, true);
        const depths = poly.map((p) => past(l, p)).sort((a, b) => b - a);
        // Waagerecht zu lesen, an den Seiten von unten nach oben.
        const turn = (Math.atan2(l.nx, -l.ny) * 180) / Math.PI;
        const angle = turn > 89 ? turn - 180 : turn < -91 ? turn + 180 : turn;
        return { side: l.side, depth: depths[0]!, even: depths[0]! - depths[1]! < 0.5, at: middle(zone), out: [l.nx, l.ny], angle };
      })
      .sort((a, b) => b.depth - a.depth),
    share: whole ? 1 - (inside.length > 2 ? area(inside) / whole : 0) : 0,
  };
}

/**
 * Größtes aufrechtes Rechteck, das in `box` liegt und ganz erreichbar ist; ohne Platz ist es umgestülpt. Für jede
 * Breite steht die beste Höhe fest, und die Fläche hat über linker und rechter Kante nur einen Gipfel.
 */
export function reachableBox(box: Box, all: readonly Limit[]): Box {
  const straight = all.every((l) => !l.nx || !l.ny);
  if (straight) {
    const b = { ...box };
    for (const { nx, ny, at } of all) {
      const over = nx * (nx > 0 ? b.maxX : b.minX) + ny * (ny > 0 ? b.maxY : b.minY) - at;
      if (over <= 0) continue;
      if (ny === 0) b[nx > 0 ? 'maxX' : 'minX'] -= over / nx;
      else b[ny > 0 ? 'maxY' : 'minY'] -= over / ny;
    }
    return b;
  }
  const tall = (minX: number, maxX: number): Box => {
    let [minY, maxY] = [box.minY, box.maxY];
    for (const { nx, ny, at } of all) {
      const y = (at - nx * (nx > 0 ? maxX : minX)) / ny;
      if (ny > 0) maxY = Math.min(maxY, y);
      else minY = Math.max(minY, y);
    }
    return { minX, minY, maxX, maxY };
  };
  const size = (b: Box): number => (b.maxY > b.minY ? (b.maxX - b.minX) * (b.maxY - b.minY) : b.maxY - b.minY);
  const peak = (lo: number, hi: number, f: (x: number) => Box): Box => {
    for (let i = 0; i < 48; i++) {
      const [a, b] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
      if (size(f(a)) < size(f(b))) lo = a;
      else hi = b;
    }
    return [f(lo), f(hi)].reduce((a, b) => (size(b) > size(a) ? b : a));
  };
  return peak(box.minX, box.maxX, (x0) => peak(x0, box.maxX, (x1) => tall(x0, x1)));
}

/** Liegt der Rahmen ganz dort, wo der Stift hinkommt? */
export const reaches = (all: readonly Limit[], box: Box): boolean => all.every((l) => boxPoly(box).every((p) => past(l, p) <= 1e-3));
