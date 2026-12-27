import { loadBuiltinFont } from '../../engine/font/builtin.ts';
import { newFont } from '../../engine/font/build.ts';
import type { Proof } from '../../engine/font/proof.ts';
import type { HandFont, Lang } from '../../engine/types.ts';
import { drawing } from '../../workers/client.ts';
import { slotsOf } from './session.ts';

const cache = new Map<string, Promise<Record<'minimum' | 'basic' | 'detailed' | 'sample', Proof>>>();

/** Derselbe Satz nach jeder Stufe, mit der echten Ergänzung und einer eingebauten Schrift als Beispielhand. */
export function demoStrips(lang: Lang, text: string): Promise<Record<'minimum' | 'basic' | 'detailed' | 'sample', Proof>> {
  const key = lang + text;
  const known = cache.get(key) ?? make(lang, text);
  cache.set(key, known);
  return known;
}

async function make(lang: Lang, text: string): Promise<Record<'minimum' | 'basic' | 'detailed' | 'sample', Proof>> {
  const hand = (await loadBuiltinFont('EMSFelix'))!;
  const own = (keys: ReadonlySet<string> | null, life: number, connect = 0): HandFont => {
    const font = newFont('demo', 'demo', 'basic', '');
    return {
      ...font,
      metrics: hand.metrics,
      spaceWidth: hand.spaceWidth,
      style: { ...font.style, sizeJitter: 0.05 * life, baselineJitter: 26 * life, spacingJitter: 22 * life, baselineDrift: 6 * life, connect },
      glyphs: [...hand.glyphs].filter(([k]) => !keys || keys.has(k)).map(([k, v]) => ({ key: k, variants: v.slice() })),
    };
  };
  const minimum = new Set(slotsOf('minimum', lang, '').map((s) => s.key));
  const run = (font: HandFont, seed: number): Promise<Proof> => drawing.run('proof', { font, text, size: 6, width: null, seed });
  const [a, b, c, d] = await Promise.all([run(own(minimum, 0.2), 4), run(own(null, 0.6), 5), run(own(null, 1.4), 6), run(own(null, 1.4, 0.7), 21)]);
  return { minimum: a, basic: b, detailed: c, sample: d };
}
