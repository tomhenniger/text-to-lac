import plain from './plain-font.json' with { type: 'json' };
import type { HandFont, Point, Stroke } from './types.ts';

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

/**
 * Beschriftung in einer erfassten Handschrift: längster passender Schlüssel zuerst, Formen reihum. Zeichen, die der
 * Schrift fehlen, kommen aus der schlichten Schrift, denn ein Maß ohne Ziffer wäre falsch.
 */
export function handLettering(font: HandFont): Lettering {
  const variants = new Map(font.glyphs.filter((g) => g.variants.length).map((g) => [g.key, g.variants]));
  const longest = Math.max(1, ...[...variants.keys()].map((k) => k.length));
  return (text, height) => {
    const k = height / font.metrics.cap;
    const strokes: Stroke[] = [];
    const turn = new Map<string, number>();
    let x = 0;
    for (let i = 0; i < text.length; ) {
      if (text[i] === ' ') {
        x += font.spaceWidth * k;
        i++;
        continue;
      }
      let key = '';
      for (let n = Math.min(longest, text.length - i); n > 0 && !key; n--) if (variants.has(text.slice(i, i + n))) key = text.slice(i, i + n);
      if (!key) {
        const c = String.fromCodePoint(text.codePointAt(i)!);
        const r = plainLettering(c, height);
        for (const s of r.strokes) strokes.push(s.map(([px, py]) => [px + x, py]));
        x += r.width;
        i += c.length;
        continue;
      }
      const list = variants.get(key)!;
      const at = turn.get(key) ?? 0;
      turn.set(key, at + 1);
      const g = list[at % list.length]!;
      for (const s of g.strokes) strokes.push(s.map(([px, py]) => [x + px * k, height - py * k]));
      x += g.advance * k;
      i += key.length;
    }
    return { strokes, width: x };
  };
}
