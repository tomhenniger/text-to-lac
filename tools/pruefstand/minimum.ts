import { mkdirSync, writeFileSync } from 'node:fs';
import { newFont, putGlyph } from '../../src/engine/font/build.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { type FontFace, faceOf } from '../../src/engine/font/face.ts';
import { completeFace, HELPER_FONTS } from '../../src/engine/font/supplement.ts';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { blankRgba, drawLine, field, paint, type Rgba } from '../../src/engine/imaging/raster.ts';
import { slotList } from '../../src/engine/template/charset.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import { layoutText } from '../../src/engine/text/layout.ts';
import type { HandFont, Lang } from '../../src/engine/types.ts';
import { handGlyph } from '../../tests/support/hand.ts';

/** Derselbe Text aus voller Schrift und nur aus dem Minimum. Ergänztes ist im dritten Bild rot. */
const HANDS = [['EMSFelix', 4], ['HersheySans1', 14], ['EMSElfin', -4]] as const;
const TEXT: Record<Lang, string> = {
  de: 'Liebe Oma, alles Gute zum Geburtstag am 24.12.!\nKommst du später? Wir nennen es: „Kaffee & Käse“\nÜber Größe Übermut 1234567890 Mississippi; Bett',
  en: "Dear Grandma, happy birthday on 24/12!\nWill you come later? We call it: \"Coffee & Cheese\"\nQuick brown fox 1234567890 Mississippi; that's it",
};

const S = 6;
function show(face: FontFace, text: string, mark: boolean): Rgba {
  const t = layoutText(newTextLayer(text, face, { size: 6, seed: 3 }), face);
  const img = blankRgba(205 * S, 36 * S);
  for (const extra of [false, true]) {
    const f = field(img.w, img.h);
    for (const g of t.glyphs) {
      const added = ['derived', 'borrowed'].includes(face.glyphs.get(g.key)?.[g.variant]?.source ?? '');
      if (added === extra) for (const s of g.strokes) drawLine(f, s.map(([x, y]) => [(x + 3) * S, (y + 3) * S]), 0.45 * S);
    }
    paint(img, f, mark && extra ? [210, 30, 30] : [30, 40, 90]);
  }
  return img;
}

const out = new URL('../../.pruefstand/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const lang of ['de', 'en'] as const) {
  const rows: Rgba[] = [];
  for (const [id, slant] of HANDS) {
    const base = (await loadBuiltinFont(id))!;
    let full: HandFont = newFont('voll', 'voll', 'basic', '2026-12-27');
    let small: HandFont = newFont('klein', 'klein', 'basic', '2026-12-27');
    slotList('basic', lang).forEach((s, i) => {
      const g = handGlyph(base, s.key, slant, i);
      if (!g) return;
      full = putGlyph(full, s.key, g, '');
      if (s.starter) small = putGlyph(small, s.key, g, '');
    });
    // Die Schrift, aus der die Hand nachgebaut ist, darf nicht mithelfen.
    const helpers = await Promise.all(HELPER_FONTS.filter((h) => h !== id).map((h) => loadBuiltinFont(h)!));
    const done = completeFace(faceOf(small), helpers);
    rows.push(show(completeFace(faceOf(full), helpers), TEXT[lang], false), show(done, TEXT[lang], false), show(done, TEXT[lang], true));
  }
  const img = blankRgba(rows[0]!.w, rows.reduce((h, r) => h + r.h + 6, 0), [190, 190, 190]);
  let y = 0;
  for (const r of rows) {
    img.data.set(r.data, y * img.w * 4);
    y += r.h + 6;
  }
  writeFileSync(new URL(`minimum-${lang}.png`, out), await encodePng(img));
}
