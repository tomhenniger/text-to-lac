import { type Box, bbox, inverseTransformer, mapStrokes, sheetToMat } from '../../engine/geometry.ts';
import { MAT } from '../../engine/machine/a2l.ts';
import { findViolations, type Offset, type PlotGroup, reachable, shiftIntoMachine, toolOf, type Violation } from '../../engine/output/guard.ts';
import { type ToolStep, toolSteps } from '../../engine/output/tools.ts';
import { placePaper } from '../../engine/place.ts';
import { fillsPaper } from '../../engine/plot/fill.ts';
import { type Timeline, timeline } from '../../engine/plot/timeline.ts';
import type { Doc, Layer, Paper, Point } from '../../engine/types.ts';

export interface Step extends ToolStep {
  id: string;
  /** Abschnitt auf der Zeitleiste in Sekunden. */
  from: number;
  to: number;
}
/** Was gezeichnet wird, in der gewählten Reihenfolge der Stifte. Striche liegen in mm auf der Matte. */
export interface Plan {
  steps: Step[];
  groups: PlotGroup[];
  line: Timeline;
  strokes: number;
}

/** `order` nennt Stifte aus einem früheren Stand; unbekannte kommen in der Reihenfolge der Ebenen dahinter. */
export function arrange(routed: readonly PlotGroup[], order: readonly string[]): Plan {
  const place = (id: string): number => (order.includes(id) ? order.indexOf(id) : order.length);
  const steps = toolSteps(routed).map((s) => ({ ...s, id: toolOf(s.groups[0]!) })).sort((a, b) => place(a.id) - place(b.id));
  const groups = steps.flatMap((s) => s.groups);
  const line = timeline(groups);
  let n = 0;
  let from = 0;
  return {
    groups,
    line,
    strokes: groups.reduce((k, g) => k + g.strokes.length, 0),
    steps: steps.map((s) => {
      n += s.groups.length;
      const to = line.groupEnds[n - 1]!;
      const step = { ...s, from, to };
      from = to;
      return step;
    }),
  };
}

const corners = (w: number, h: number): Point[] => [[0, 0], [w, 0], [w, h], [0, h]];
export const paperBox = (p: Paper): Box => bbox([corners(p.w, p.h).map(sheetToMat(p))])!;
export const move = (groups: readonly PlotGroup[], f: (p: Point) => Point): PlotGroup[] => groups.map((g) => ({ ...g, strokes: mapStrokes(g.strokes, f) }));
/** Striche in mm auf dem Blatt, für Formate ohne Maschine. */
export const onSheet = (groups: readonly PlotGroup[], paper: Paper): PlotGroup[] => move(groups, inverseTransformer({ x: paper.matX, y: paper.matY, scale: 1, rotation: paper.rotation }));

/** Striche, die neben dem Papier landen würden. */
export function besideSheet(groups: readonly PlotGroup[], paper: Paper): number {
  const slack = 0.5;
  const off = ([x, y]: Point): boolean => x < -slack || y < -slack || x > paper.w + slack || y > paper.h + slack;
  return onSheet(groups, paper).reduce((n, g) => n + g.strokes.filter((s) => s.some(off)).length, 0);
}

export const strokesOutside = (v: readonly Violation[]): number => v.reduce((n, x) => n + x.strokes.length, 0);

export type Fix =
  /** Dasselbe Blatt anders auf die Matte legen, gedreht oder nur versetzt. */
  | { kind: 'turn'; apply: (d: Doc) => Doc }
  | { kind: 'lay'; apply: (d: Doc) => Doc }
  | { kind: 'shift'; dx: number; dy: number; apply: (d: Doc) => Doc }
  | { kind: 'shrink'; by: number; size: number | null; apply: (d: Doc) => Doc };

/** Auswege, wenn etwas übersteht. Es stehen nur solche darin, nach denen wirklich alles im Zeichenbereich und auf dem Blatt liegt. */
export function fixes(doc: Doc, groups: readonly PlotGroup[], offset: Offset): Fix[] {
  const { paper } = doc;
  const area = reachable('draw', offset);
  const out: Fix[] = [];
  const toSheet = inverseTransformer({ x: paper.matX, y: paper.matY, scale: 1, rotation: paper.rotation });
  // Was das Papier füllt, liegt immer im Bereich des Stifts und zieht mit dem Papier um. Verschieben lässt sich nur der Rest.
  const fixed = new Set(doc.layers.filter(fillsPaper).map((l) => l.id));
  const free = groups.filter((g) => !fixed.has(g.layerId));
  const still = groups.filter((g) => fixed.has(g.layerId));
  const each = (d: Doc, change: (l: Layer) => Layer): Doc => ({ ...d, layers: d.layers.map((l) => (fixed.has(l.id) ? l : change(l))) });
  const fits = (next: readonly PlotGroup[]): boolean => !findViolations(next, offset).length;

  for (const by of [0, 90]) {
    const centred = placePaper({ ...paper, rotation: paper.rotation + by }, { h: 'center', v: 'center' });
    const b = paperBox(centred);
    const into = (lo: number, hi: number, a: number, z: number): number => Math.max(0, a - lo) + Math.min(0, z - hi);
    const next: Paper = { ...centred, matX: centred.matX + into(b.minX, b.maxX, area.minX, area.maxX), matY: centred.matY + into(b.minY, b.maxY, area.minY, area.maxY) };
    const to = sheetToMat(next);
    const laid = paperBox(next);
    if (laid.minX < 0 || laid.minY < 0 || laid.maxX > MAT.w || laid.maxY > MAT.h) continue;
    if (!fits(move(free, (p) => to(toSheet(p))))) continue;
    out.push({ kind: by ? 'turn' : 'lay', apply: (d) => ({ ...d, paper: next }) });
    break;
  }

  const shifted = free.length ? shiftIntoMachine(free, offset) : null;
  if (shifted && fits([...still, ...shifted]) && !besideSheet(shifted, paper)) {
    const [a, b] = [free[0]!.strokes[0]![0]!, shifted[0]!.strokes[0]![0]!];
    const [from, to] = [toSheet(a), toSheet(b)];
    const [x, y] = [to[0] - from[0], to[1] - from[1]];
    out.push({ kind: 'shift', dx: b[0] - a[0], dy: b[1] - a[1], apply: (d) => each(d, (l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + x, y: l.transform.y + y } })) });
  }

  // Das ganze Blatt samt Rändern in den Teil verkleinern, den der Stift erreicht.
  const seen = bbox([([[area.minX, area.minY], [area.maxX, area.minY], [area.maxX, area.maxY], [area.minX, area.maxY]] as Point[]).map(toSheet)])!;
  const r = { minX: Math.max(0, seen.minX), minY: Math.max(0, seen.minY), maxX: Math.min(paper.w, seen.maxX), maxY: Math.min(paper.h, seen.maxY) };
  const by = Math.floor(100 * Math.min((r.maxX - r.minX) / paper.w, (r.maxY - r.minY) / paper.h) + 1e-6) / 100;
  if (by >= 0.2 && by < 1 && free.length) {
    const x = r.minX + (r.maxX - r.minX - by * paper.w) / 2;
    const y = r.minY + (r.maxY - r.minY - by * paper.h) / 2;
    const to = sheetToMat(paper);
    const small = move(free, (p) => {
      const [sx, sy] = toSheet(p);
      return to([x + sx * by, y + sy * by]);
    });
    const main = doc.layers.flatMap((l) => (l.type === 'text' && l.visible && l.text ? [{ n: l.text.length, size: l.size * l.transform.scale }] : [])).sort((a, b) => b.n - a.n)[0];
    if (fits([...still, ...small])) out.push({ kind: 'shrink', by, size: main?.size ?? null, apply: (d) => each(d, (l) => ({ ...l, transform: { ...l.transform, x: x + l.transform.x * by, y: y + l.transform.y * by, scale: l.transform.scale * by } })) });
  }
  return out;
}
