import { autoAdvance } from '../../src/engine/font/build.ts';
import { type FontFace, LSB } from '../../src/engine/font/face.ts';
import { bbox, mapStrokes } from '../../src/engine/geometry.ts';
import { rngAt } from '../../src/engine/rng.ts';
import type { Glyph } from '../../src/engine/types.ts';
import { handwrite } from './synth.ts';

/** Ein „von Hand geschriebenes“ Zeichen: Schriftglyphe mit Neigung, Streuung und Schwung, in Font-Einheiten. */
export function handGlyph(font: FontFace, key: string, slant: number, seed: number): Glyph | null {
  const g = font.glyphs.get(key)?.[0];
  if (!g) return null;
  const w = handwrite({ glyphs: { [key]: { adv: g.advance, strokes: g.strokes } }, capheight: 700 } as never, key, 6, rngAt(9, seed), slant);
  if (!w) return null;
  const strokes = mapStrokes(w.strokes, ([x, y]) => [x * 100, -y * 100]);
  const dx = LSB - bbox(strokes)!.minX;
  const moved = mapStrokes(strokes, ([x, y]) => [x + dx, y]);
  return { id: `${key}-${seed}`, advance: autoAdvance(moved), strokes: moved, source: 'paper', position: 'any' };
}
