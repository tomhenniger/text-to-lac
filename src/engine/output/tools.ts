import { strokeLength } from '../geometry.ts';
import { penLabel, type PenPreset, penTitle, presetFor } from '../pens.ts';
import type { Label, Pen } from '../types.ts';
import { penOf, type PlotGroup, sortByPen, toolOf } from './guard.ts';

/** Ein Stift (oder das Messer) in der Reihenfolge, in der er gebraucht wird. */
export interface ToolStep {
  /** null = Messer. */
  pen: Pen | null;
  label: Label;
  /** Ohne Sprache, für Dateinamen. */
  title: string;
  /** Vorlage in der Suite; `exact` ist falsch, wenn nur die nächstliegende passt. */
  preset: PenPreset | null;
  exact: boolean;
  /** Ein früherer Stift hat dieselbe Vorlage und Farbe. Die Suite hält beide für einen und fragt nicht nach dem Wechsel. */
  sameInSuite: boolean;
  /** Länge der Striche in mm. */
  length: number;
  groups: PlotGroup[];
}

/** Welche Stifte in welcher Reihenfolge gebraucht werden. `groups` jedes Schritts ergibt für sich eine Datei je Stift. */
export function toolSteps(groups: readonly PlotGroup[]): ToolStep[] {
  const steps = new Map<string, PlotGroup[]>();
  for (const g of sortByPen(groups)) {
    const list = steps.get(toolOf(g));
    if (list) list.push(g);
    else steps.set(toolOf(g), [g]);
  }
  const seen = new Set<string>();
  return [...steps].map(([tool, list]) => {
    const length = list.reduce((sum, g) => sum + g.strokes.reduce((k, s) => k + strokeLength(s), 0), 0);
    if (tool === 'cut') return { pen: null, label: { de: 'Messer', en: 'Blade' }, title: 'cut', preset: null, exact: true, sameInSuite: false, length, groups: list };
    const pen = penOf(list[0]!);
    const preset = presetFor(pen);
    const suite = `${preset.id}/${pen.color.toLowerCase()}`;
    const sameInSuite = seen.has(suite);
    seen.add(suite);
    return { pen, label: penLabel(pen), title: penTitle(pen), preset, exact: preset.width === pen.width, sameInSuite, length, groups: list };
  });
}
