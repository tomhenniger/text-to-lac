import type { FontMetrics, Glyph, HandFont, Label, StyleProfile } from '../types.ts';

/** Eine Schrift, wie der Textsatz sie braucht: eigene Handschrift, eingebaute oder TTF. */
export interface FontFace {
  id: string;
  name: Label;
  kind: 'hand' | 'builtin' | 'outline';
  metrics: FontMetrics;
  spaceWidth: number;
  /** Map statt Objekt: Schlüssel stammen aus Dateien und dürfen `__proto__` heißen. */
  glyphs: ReadonlyMap<string, readonly Glyph[]>;
  /** Länge des längsten Schlüssels in Zeichen. */
  longestKey: number;
  style: StyleProfile;
  /** Zusatzabstand je Paar in Font-Einheiten; Schlüssel aus `pairKey`. */
  pairs?: ReadonlyMap<string, number>;
  size?: number;
}

/** Bei Schlüsseln aus mehreren Zeichen zählen die beiden, die sich berühren. */
export const pairKey = (left: string, right: string): string => `${[...left].at(-1)}\n${[...right][0]}`;

export const V1_METRICS: FontMetrics = { upem: 1000, cap: 700, xHeight: 480, ascent: 750, descent: -250 };

/** Freiraum links und rechts der Tinte einer erfassten Glyphe, wie in v1. */
export const LSB = 20;
export const RSB = 35;

/** Vorgaben ohne Messung, entsprechen den Reglern von v1 bei 10 mm Schriftgröße. */
export const DEFAULT_STYLE: StyleProfile = {
  measured: false,
  slantDeg: 0,
  sizeJitter: 0.04,
  baselineJitter: 25,
  baselineDrift: 4,
  letterSpacing: 0,
  spacingJitter: 18,
  wordSpacing: 1,
  connect: 0,
};

export function makeFace(f: Omit<FontFace, 'longestKey'>): FontFace {
  let longestKey = 1;
  for (const k of f.glyphs.keys()) longestKey = Math.max(longestKey, [...k].length);
  return { ...f, longestKey };
}

export const faceOf = (font: HandFont): FontFace =>
  makeFace({
    id: font.id,
    name: { de: font.name, en: font.name },
    kind: 'hand',
    metrics: font.metrics,
    spaceWidth: font.spaceWidth,
    glyphs: new Map(font.glyphs.filter((g) => g.variants.length).map((g) => [g.key.normalize('NFC'), g.variants])),
    style: font.style,
    ...(font.pairs && { pairs: new Map(font.pairs.map((p) => [pairKey(p.left, p.right), p.gap])) }),
    ...(font.size !== undefined && { size: font.size }),
  });
