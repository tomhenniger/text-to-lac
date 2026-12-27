/** Auswertung des Prüfblatts mit bekannter Wahrheit: node tools/pruefstand/pruefblatt.ts [abstimmen|prüfen] [Teil/Teile] */
import { START_FONTS } from '../../src/engine/align/types.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { applyReview, type ChangeKind, reviewLines } from '../../src/engine/proof/review.ts';
import { createProofSheet } from '../../src/engine/proof/sheet.ts';
import { complete, handLines, hasUji, ownFont, SAME, type Truth, ujiMinimum, varied } from '../../tests/support/proof.ts';

const set = process.argv[2] ?? 'abstimmen';
const [part, parts] = (process.argv[3] ?? '1/1').split('/').map(Number) as [number, number];
const FONTS = set === 'prüfen' ? ['EMSNixish', 'EMSOsmotron', 'HersheySans1', 'uji:tst_UJI_W12-01', 'uji:tst_UPV_W33-01'] : ['EMSReadability', 'EMSTech', 'EMSElfin', 'EMSFelix', 'uji:trn_UJI_W01-01', 'uji:trn_UPV_W12-01'];
const TRUTHS: [string, Partial<Truth>][] = [
  ['gleich', {}],
  ['geneigt', { slantDeg: 7 }],
  ['steiler, eng', { slantDeg: -5, wide: 0.92, spacing: -20 }],
  ['groß, breit', { tall: 1.15, wide: 1.1, spacing: 25, words: 1.3 }],
  ['alles', { tall: 0.88, wide: 1.08, slantDeg: 5, spacing: -15, words: 0.8, rise: 8 }],
];
const starts = await Promise.all(START_FONTS.map((id) => loadBuiltinFont(id)!));
const n = (v: number, d = 1): string => v.toFixed(d).padStart(7);
let at = 0;
for (const id of FONTS)
  for (const [name, truth] of TRUTHS)
    for (const hand of ['dieselbe', 'andere'] as const) {
      if (at++ % parts !== part - 1 || (id.startsWith('uji:') && !hasUji)) continue;
      const lang = at % 2 ? 'de' : 'en';
      const font = id.startsWith('uji:') ? ujiMinimum(id.slice(4)) : await ownFont(id);
      const face = await complete(font, id);
      const { plan } = createProofSheet({ face, lang, format: at % 3 ? 'A4' : 'Letter', seed: at, pen: { color: '#000000', width: 0.3, kind: 'fine' }, date: '2026-12-27' });
      const written = handLines(plan, hand === 'andere' ? varied(face, 0.6, 1, at) : face, truth, at);
      const start = starts.filter((f) => f.id !== id);
      const t0 = performance.now();
      const first = reviewLines(plan, face, written, start);
      const ms = performance.now() - t0;
      const pick = { changes: first.changes.filter((c) => c.suggested).map((c) => c.kind), glyphs: first.glyphs.filter((g) => g.sure).map((g) => g.char) };
      const applied = await complete(applyReview(font, first, pick, '2026-12-27T00:00:00.000Z'), id);
      const second = reviewLines(plan, applied, written, start);
      const t = { ...SAME, ...truth };
      const want: Partial<Record<ChangeKind, number>> = { size: first.changes[1] && first.changes[1].from * t.tall, width: t.wide, spacing: face.style.letterSpacing + t.spacing, words: face.style.wordSpacing * t.words, rise: t.rise };
      console.log(`\n${id} ${lang} ${name}, ${hand} Hand: ${first.lines.map((l) => l.status).join(' ')} ${first.letters} Buchstaben ${ms.toFixed(0)} ms`);
      for (const c of first.changes) {
        const after = second.changes.find((x) => x.kind === c.kind)!;
        const d = ['width', 'size', 'words'].includes(c.kind) ? 3 : 1;
        console.log(`  ${c.kind.padEnd(8)} heute${n(c.from, d)} wahr${c.kind === 'slant' ? ` ${n(c.from + t.slantDeg)}~` : want[c.kind] === undefined ? '       -' : n(want[c.kind]!, d)} gemessen${n(c.to, d)} ±${n((c.high - c.low) / 2, d)} ${c.suggested ? 'VORSCHLAG' : c.sure ? 'sicher' : '         '} | danach${n(after.from, d)} →${n(after.to, d)} ${after.suggested ? 'NOCH' : ''}`);
      }
      const list = (r: typeof first): string => r.glyphs.map((g) => `${g.char}${g.kind === 'add' ? '+' : ''}${g.sure ? '!' : ''}${g.difference}`).join(' ');
      console.log(`  Zeichen: ${list(first)} | danach: ${list(second)}`);
    }
