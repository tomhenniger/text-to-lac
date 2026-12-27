import { writeFileSync } from 'node:fs';
import { loadLegacy } from '../tests/support/legacy.ts';

/** Einmalige Umwandlung der 18 Ein-Linien-Schriften aus v1: Versalhöhe 700 statt 500, ganze Einheiten. */
const { SL_FONTS } = loadLegacy('fonts.js');
const dir = new URL('../src/engine/font/builtin/', import.meta.url);
for (const [id, f] of Object.entries(SL_FONTS)) {
  const k = 700 / f.capheight;
  const r = (v: number): number => Math.round(v * k);
  // In zwei Hershey-Schriften schweben Punkt, Komma, Doppelpunkt und Strichpunkt über der Grundlinie.
  const dot = Math.min(...f.glyphs['.']!.strokes.flat().map((p) => r(p[1])));
  const drop = dot > 100 ? dot : 0;
  const glyphs = Object.entries(f.glyphs).map(([key, g]) => [key, r(g.adv), ...g.strokes.map((s) => s.flatMap(([x, y]) => [r(x), r(y) - ('.,:;'.includes(key) ? drop : 0)]))]);
  writeFileSync(new URL(`${id}.json`, dir), JSON.stringify({ name: { de: f.name, en: f.name_en }, xHeight: r(f.xheight), ascent: r(f.ascent), descent: r(f.descent), glyphs }));
}
