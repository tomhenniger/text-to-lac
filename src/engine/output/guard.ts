import { EngineError } from '../errors.ts';
import { type Box, bbox, clipStroke, mapStrokes } from '../geometry.ts';
import { AREA } from '../machine/a2l.ts';
import type { ProcessKind, Stroke } from '../types.ts';

/** Striche auf der Matte, wie sie in die `.lac` gehen. */
export interface PlotGroup {
  layerId: string;
  name: string;
  /** Hex-Farbe des Stifts. */
  color: string;
  penWidth: number;
  process: ProcessKind;
  strokes: Stroke[];
}

export interface Violation {
  group: number;
  layerId: string;
  /** Betroffene Striche der Gruppe. */
  strokes: number[];
  kind: 'outside' | 'not-finite';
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

export function findViolations(groups: readonly PlotGroup[]): Violation[] {
  const out: Violation[] = [];
  groups.forEach((g, group) => {
    const area = AREA[g.process];
    const bad = g.strokes.flatMap((s, i) => (broken(s) ? [i] : []));
    if (bad.length) out.push({ group, layerId: g.layerId, strokes: bad, kind: 'not-finite', area, shift: null });
    const over = g.strokes.flatMap((s, i) => (!broken(s) && outside(s, area) ? [i] : []));
    if (over.length) out.push({ group, layerId: g.layerId, strokes: over, kind: 'outside', area, shift: bad.length ? null : fitShift(g.strokes, area) });
  });
  return out;
}

/** Schneidet alles ab, was die Maschine nicht erreicht. Kaputte Striche fallen weg. */
export function clipToMachine(groups: readonly PlotGroup[]): PlotGroup[] {
  return groups
    .map((g) => ({
      ...g,
      strokes: g.strokes.flatMap((s) => (broken(s) ? [] : outside(s, AREA[g.process]) ? clipStroke(s, AREA[g.process]) : [s])),
    }))
    .filter((g) => g.strokes.length > 0);
}

/** Verschiebt alle Gruppen gemeinsam in den Bereich; null, wenn die Zeichnung zu groß ist. */
export function shiftIntoMachine(groups: readonly PlotGroup[]): PlotGroup[] | null {
  const strictest = groups.some((g) => g.process !== 'cut') ? AREA.draw : AREA.cut;
  const shift = fitShift(
    groups.flatMap((g) => g.strokes),
    strictest,
  );
  if (!shift) return null;
  const [dx, dy] = shift;
  return groups.map((g) => ({ ...g, strokes: mapStrokes(g.strokes, ([x, y]) => [x + dx, y + dy]) }));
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
