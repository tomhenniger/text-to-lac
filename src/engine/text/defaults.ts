import type { FontFace } from '../font/face.ts';
import type { StyleProfile, TextLayer, Variation } from '../types.ts';

/** Was das Stilprofil über die Variation beim Schreiben sagt; Längen relativ zur Versalhöhe. */
export function variationFrom(style: StyleProfile, cap: number, outline = false): Variation {
  if (outline) return { rotation: 0, size: 0, baseline: 0, spacing: 0, drift: 0, wobble: 0, slant: 0 };
  return {
    rotation: style.measured ? 1.2 : 2.5,
    size: style.sizeJitter,
    baseline: style.baselineJitter / cap,
    spacing: style.spacingJitter / cap,
    drift: style.baselineDrift / 1000,
    wobble: style.measured ? 0.004 : 0.012,
    slant: style.measured ? 1 : 2,
  };
}

/** Neue Textebene mit den Vorgaben der Schrift. */
export function newTextLayer(text: string, face: FontFace, over: Partial<TextLayer> = {}): TextLayer {
  const { style, metrics } = face;
  return {
    type: 'text',
    text,
    fontId: face.id,
    size: 10,
    width: null,
    align: 'left',
    lineHeight: 1.5,
    letterSpacing: style.letterSpacing / metrics.cap,
    wordSpacing: style.wordSpacing,
    slant: style.slantDeg,
    connect: style.connect,
    variation: variationFrom(style, metrics.cap, face.kind === 'outline'),
    seed: 42,
    onRuling: false,
    arrange: 'lines',
    circle: { radius: 55, inside: false, repeat: true },
    lineOffsets: [],
    glyphOverrides: [],
    ...over,
  };
}
