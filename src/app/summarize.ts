import type { PlotGroup, Violation } from '../engine/output/guard.ts';
import { findViolations } from '../engine/output/guard.ts';
import { placeLayers } from '../engine/plot/document.ts';
import { timeline } from '../engine/plot/timeline.ts';
import type { Doc, Drawing } from '../engine/types.ts';
import { printerOffset } from '../store/printers.ts';
import type { Drawn } from './drawings.ts';

export interface PenSummary {
  color: string;
  width: number;
  /** mm auf dem Papier. */
  length: number;
  seconds: number;
}
export interface Summary {
  strokes: number;
  /** Weg mit dem Stift auf dem Papier, in mm. */
  length: number;
  seconds: number;
  /** In der Reihenfolge, in der sie gebraucht werden. */
  pens: PenSummary[];
  violations: Violation[];
  /** Eine Ebene rechnet noch oder ist gescheitert: Die Zahlen sind vorläufig. */
  partial: boolean;
}

export function summarize(doc: Doc, drawn: ReadonlyMap<string, Drawn>): Summary {
  const drawings = new Map<string, Drawing>();
  for (const [id, d] of drawn) if (d.drawing) drawings.set(id, d.drawing);
  const groups = placeLayers(doc, drawings);
  const byPen = new Map<string, PlotGroup[]>();
  for (const g of groups) {
    const key = `${g.color}/${g.penWidth}`;
    byPen.set(key, [...(byPen.get(key) ?? []), g]);
  }
  const pens = [...byPen.values()].map((own): PenSummary => {
    const t = timeline(own);
    return { color: own[0]!.color, width: own[0]!.penWidth, length: t.drawLength, seconds: t.duration };
  });
  const all = timeline(groups);
  return {
    strokes: groups.reduce((n, g) => n + g.strokes.length, 0),
    length: all.drawLength,
    seconds: all.duration,
    pens,
    violations: findViolations(groups, printerOffset()),
    partial: doc.layers.some((l) => l.visible && drawn.get(l.id)?.state !== 'ready'),
  };
}
