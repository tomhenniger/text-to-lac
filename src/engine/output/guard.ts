import { EngineError } from '../errors.ts';
import { type Box, bbox, clipStroke, mapStrokes } from '../geometry.ts';
import { AREA } from '../machine/a2l.ts';
import { penId, penKey } from '../pens.ts';
import type { Pen, ProcessKind, Stroke } from '../types.ts';

/** Striche auf der Matte, wie sie in die `.lac` gehen. */
export interface PlotGroup {
  layerId: string;
  name: string;
  /** Hex-Farbe des Stifts. */
  color: string;
  penWidth: number;
  /** Der ganze Stift, für Vorlage und Tempo in der `.lac`. Ohne ihn entsteht die Datei wie in v1. */
  pen?: Pen | undefined;
  process: ProcessKind;
  strokes: Stroke[];
}

/** Werkzeug, das die Gruppe braucht: ein Stift oder das Messer. */
export const toolOf = (g: PlotGroup): string => (g.process === 'cut' ? 'cut' : penId(penOf(g)));
export const penOf = (g: PlotGroup): Pen => g.pen ?? { color: g.color, width: g.penWidth };

/**
 * Ordnet nach Werkzeug, damit wenig gewechselt wird: Stifte in der Reihenfolge, in der sie von unten nach oben zuerst
 * vorkommen, das Messer zuletzt. Je Ebene und Stift bleibt eine Gruppe.
 */
export function sortByPen(groups: readonly PlotGroup[]): PlotGroup[] {
  const tools = new Map<string, Map<string, PlotGroup>>();
  for (const g of groups) {
    const tool = toolOf(g);
    const list = tools.get(tool) ?? new Map<string, PlotGroup>();
    tools.set(tool, list);
    const key = JSON.stringify([g.layerId, g.process, g.color, penKey(penOf(g))]);
    const same = list.get(key);
    list.set(key, same ? { ...same, strokes: [...same.strokes, ...g.strokes] } : g);
  }
  const cut = tools.get('cut');
  tools.delete('cut');
  return [...tools.values(), ...(cut ? [cut] : [])].flatMap((l) => [...l.values()]);
}

/** So viel liegt das Gezeichnete beim Drucken anders als im Entwurf; siehe `calibration.ts`. */
export interface Offset {
  dx: number;
  dy: number;
}
export const NO_OFFSET: Offset = Object.freeze({ dx: 0, dy: 0 });

/** Bereich der Maschine in den Koordinaten des Entwurfs, also um den Versatz zurückgerechnet. */
export const reachable = (process: ProcessKind, { dx, dy }: Offset = NO_OFFSET): Box => {
  const a = AREA[process];
  return { minX: a.minX - dx, minY: a.minY - dy, maxX: a.maxX - dx, maxY: a.maxY - dy };
};
export const applyOffset = (groups: readonly PlotGroup[], { dx, dy }: Offset): PlotGroup[] =>
  dx || dy ? groups.map((g) => ({ ...g, strokes: mapStrokes(g.strokes, ([x, y]) => [x + dx, y + dy]) })) : [...groups];

export interface Violation {
  group: number;
  layerId: string;
  /** Betroffene Striche der Gruppe. */
  strokes: number[];
  kind: 'outside' | 'not-finite';
  /** Erreichbarer Bereich in den Koordinaten des Entwurfs. */
  area: Box;
  /** Verschiebung, mit der die ganze Gruppe in den Bereich passt; null, wenn sie dafür zu groß ist. */
  shift: [dx: number, dy: number] | null;
}

/** Rundung auf 0,0001 mm im Export darf keine Randlinie zum Verstoß machen. */
const TOLERANCE = 1e-3;

const outside = (s: Stroke, a: Box): boolean =>
  s.some(([x, y]) => x < a.minX - TOLERANCE || x > a.maxX + TOLERANCE || y < a.minY - TOLERANCE || y > a.maxY + TOLERANCE);
const broken = (s: Stroke): boolean => s.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]));

function fitShift(strokes: Stroke[], a: Box): [number, number] | null {
  const b = bbox(strokes);
  if (!b || b.maxX - b.minX > a.maxX - a.minX || b.maxY - b.minY > a.maxY - a.minY) return null;
  return [Math.max(0, a.minX - b.minX) + Math.min(0, a.maxX - b.maxX), Math.max(0, a.minY - b.minY) + Math.min(0, a.maxY - b.maxY)];
}

export function findViolations(groups: readonly PlotGroup[], offset: Offset = NO_OFFSET): Violation[] {
  const out: Violation[] = [];
  groups.forEach((g, group) => {
    const area = reachable(g.process, offset);
    const bad = g.strokes.flatMap((s, i) => (broken(s) ? [i] : []));
    if (bad.length) out.push({ group, layerId: g.layerId, strokes: bad, kind: 'not-finite', area, shift: null });
    const over = g.strokes.flatMap((s, i) => (!broken(s) && outside(s, area) ? [i] : []));
    if (over.length) out.push({ group, layerId: g.layerId, strokes: over, kind: 'outside', area, shift: bad.length ? null : fitShift(g.strokes, area) });
  });
  return out;
}

/** Schneidet alles ab, was die Maschine nicht erreicht. Kaputte Striche fallen weg. */
export function clipToMachine(groups: readonly PlotGroup[], offset: Offset = NO_OFFSET): PlotGroup[] {
  return groups
    .map((g) => ({
      ...g,
      strokes: g.strokes.flatMap((s) => (broken(s) ? [] : outside(s, reachable(g.process, offset)) ? clipStroke(s, reachable(g.process, offset)) : [s])),
    }))
    .filter((g) => g.strokes.length > 0);
}

/** Verschiebt alle Gruppen gemeinsam in den Bereich; null, wenn die Zeichnung zu groß ist. */
export function shiftIntoMachine(groups: readonly PlotGroup[], offset: Offset = NO_OFFSET): PlotGroup[] | null {
  const strictest = reachable(groups.some((g) => g.process !== 'cut') ? 'draw' : 'cut', offset);
  const shift = fitShift(
    groups.flatMap((g) => g.strokes),
    strictest,
  );
  if (!shift) return null;
  return applyOffset(groups, { dx: shift[0], dy: shift[1] });
}

export class ExportBlockedError extends EngineError {
  readonly violations: Violation[];
  constructor(violations: Violation[]) {
    super('export-blocked', {
      de: 'Ein Teil der Zeichnung liegt außerhalb des Bereichs, den der Drucker erreicht.',
      en: 'Part of the drawing is outside the area the printer can reach.',
    });
    this.violations = violations;
  }
}
