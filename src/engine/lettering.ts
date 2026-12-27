import plain from './plain-font.json' with { type: 'json' };
import type { Point, Stroke } from './types.ts';

/**
 * Setzt eine Zeile: y = 0 ist die Oberkante der Versalien, y = height die Grundlinie, x beginnt bei 0.
 * Generatoren bekommen die Beschriftung von außen, so kann sie aus der eigenen Handschrift kommen.
 */
export type Lettering = (text: string, height: number) => { strokes: Stroke[]; width: number };

const glyphs = new Map(
  Object.entries(plain.glyphs as unknown as Record<string, [number, ...number[][]]>).map(([key, [advance, ...lines]]) => [
    key,
    {
      advance,
      strokes: lines.map((l) => Array.from({ length: l.length / 2 }, (_, i): Point => [l[i * 2]!, l[i * 2 + 1]!])),
    },
  ]),
);

/** Schlichte Ein-Linien-Schrift für Maße und Beschriftungen, wenn keine eigene gewählt ist. */
export const plainLettering: Lettering = (text, height) => {
  const k = height / plain.cap;
  const strokes: Stroke[] = [];
  let x = 0;
  for (const c of text) {
    const g = glyphs.get(c) ?? glyphs.get('?')!;
    for (const s of g.strokes) strokes.push(s.map(([px, py]) => [(x + px) * k, height - py * k]));
    x += g.advance;
  }
  return { strokes, width: x * k };
};
