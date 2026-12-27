import { mapStrokes } from '../geometry.ts';
import { newTextLayer } from '../text/defaults.ts';
import { layoutText } from '../text/layout.ts';
import type { HandFont, Stroke } from '../types.ts';
import { type FontFace, faceOf } from './face.ts';
import { completeFace } from './supplement.ts';

/** Woher eine Form stammt: selbst geschrieben, aus eigenen Zeichen gebaut oder aus einer eingebauten Schrift geliehen. */
export type Origin = 'own' | 'derived' | 'borrowed';

export interface TrialRequest {
  font: HandFont;
  text: string;
  /** Versalhöhe und Zeilenbreite in mm. */
  size: number;
  width: number | null;
  lineHeight?: number;
  seed?: number;
}
export interface Trial {
  w: number;
  h: number;
  groups: { origin: Origin; strokes: Stroke[] }[];
  /** Was die Schrift ergänzt, in Font-Einheiten, y nach oben. */
  filled: { key: string; origin: 'derived' | 'borrowed'; strokes: Stroke[]; advance: number }[];
}

const originOf = (source: string | undefined): Origin => (source === 'derived' || source === 'borrowed' ? source : 'own');

/** Probetext in einer unfertigen Handschrift; Ergänztes ist getrennt, damit die Oberfläche es blass zeigen kann. */
export function trialOf({ font, text, size, width, lineHeight = 2, seed = 42 }: TrialRequest, helpers: readonly FontFace[]): Trial {
  const face = completeFace(faceOf(font), helpers);
  const layout = layoutText(newTextLayer(text, face, { size, width, lineHeight, seed }), face);
  const groups: Record<Origin, Stroke[]> = { own: [], derived: [], borrowed: [] };
  for (const g of layout.glyphs) groups[originOf(face.glyphs.get(g.key)?.[g.variant]?.source)].push(...g.strokes);
  // Ist alles eigen, zeigen die fertigen Wege auch die Verbindungen zwischen den Buchstaben.
  if (!groups.derived.length && !groups.borrowed.length) groups.own = layout.strokes;
  return {
    w: layout.w,
    h: layout.h,
    groups: (['borrowed', 'derived', 'own'] as const).map((origin) => ({ origin, strokes: mapStrokes(groups[origin], ([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]) })),
    filled: [...face.glyphs].flatMap(([key, [g]]) => (g && (g.source === 'derived' || g.source === 'borrowed') ? [{ key, origin: g.source, strokes: g.strokes, advance: g.advance }] : [])),
  };
}
