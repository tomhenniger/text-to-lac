/** Ein Fall des Prüfblatt-Prüfstands als JSON; ab −1 abwärts die Abstimmmenge. */
import { START_FONTS } from '../../src/engine/align/types.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { resample } from '../../src/engine/geometry.ts';
import { applyReview, type ChangeKind, type LineStatus, type ProofReview, reviewLines } from '../../src/engine/proof/review.ts';
import { scanProof } from '../../src/engine/proof/scan.ts';
import { createProofSheet } from '../../src/engine/proof/sheet.ts';
import type { Lang, Stroke } from '../../src/engine/types.ts';
import { complete, handLines, hasUji, joinedLines, ownFont, proofPhoto, SAME, type Truth, ujiMinimum, varied } from '../../tests/support/proof.ts';
import type { Camera, Ink } from '../../tests/support/synth.ts';

const FONTS = {
  prüfen: ['EMSNixish', 'EMSOsmotron', 'HersheySans1', 'uji:tst_UJI_W12-01', 'uji:tst_UPV_W33-01'],
  abstimmen: ['EMSReadability', 'EMSTech', 'EMSElfin', 'EMSFelix', 'uji:trn_UJI_W01-01'],
};
const TRUTHS: Partial<Truth>[] = [
  {},
  { slantDeg: 7 },
  { slantDeg: -5, wide: 0.92, spacing: -20 },
  { tall: 1.15, wide: 1.1, spacing: 25, words: 1.3 },
  { tall: 0.88, wide: 1.08, slantDeg: 5, spacing: -15, words: 0.8, rise: 8 },
];
export const CAMS: [string, Partial<Camera>][] = [['flach', { bend: 0 }], ['1 mm gewölbt, Schatten', {}], ['4 mm gewölbt', { bend: 4 }], ['hochkant gehalten', { rotation: 91 }], ['dunkel, verwackelt', { light: [0.7, 0.5, 0.45, 0.6], noise: 5, blurPx: 1.2 }]];
const INKS: Ink[] = [{ rgb: [28, 36, 96], width: 0.45 }, { rgb: [25, 25, 25], width: 0.35 }, { rgb: [120, 120, 125], width: 0.4 }];
const OTHER: Record<Lang, string[]> = {
  de: ['Heute scheint draußen die Sonne, wir gehen gleich in den Garten.', 'Bitte denk an Milch, Eier und frisches Brot für morgen.', 'Liebe Oma, danke für das schöne Paket, es kam gestern an!', 'Die Katze schläft den ganzen Tag auf dem warmen Sofa.'],
  en: ['The weather is lovely today, so we are off to the garden.', 'Please remember milk, eggs and some fresh bread for tomorrow.', 'Dear Grandma, thank you for the lovely parcel, it came today!', 'The cat sleeps on the warm sofa for most of the day.'],
};
export const KINDS = ['ganz', 'ein Wort fehlt', 'halb', 'anderer Text', 'anderer Text 2', 'Sätze vertauscht'] as const;

export interface Value {
  kind: ChangeKind;
  now: number;
  truth: number;
  got: number;
  margin: number;
  suggested: boolean;
  /** Unterschied nach dem Übernehmen und ob dann noch einmal etwas vorgeschlagen wird. */
  after: number;
  again: boolean;
}
export type ProofOutcome =
  | { mode: 'werte'; hand: string; values: Value[]; replace: number; replaceAgain: number }
  | { mode: 'foto'; cam: string; seen: number; real: number; offMm: number; ms: number; status: LineStatus[]; values: Value[] }
  | { mode: 'zeilen'; status: Record<(typeof KINDS)[number], LineStatus[]> }
  | { mode: 'gemischt'; cam: string; pairs: [want: LineStatus, got: LineStatus][]; slantOff: number[]; wrong: number };

export const VALUE_CASES = 50;
export const PHOTO_CASES = 75;
export const LINE_CASES = 20;
/** Fotos, auf denen Zeilen leer, angefangen oder fremd sind; je Fall drei Blätter mit nur einer ganzen Zeile und ein leeres. */
export const MIXED_CASES = 50;
/** Dieselben Fälle noch einmal mit verbundener Schrift: 8 von 10 Buchstabenpaaren ohne Absetzen. */
const ROUND = VALUE_CASES + PHOTO_CASES + LINE_CASES + MIXED_CASES;
export const JOINED = ROUND;

async function main(i: number): Promise<ProofOutcome | null> {
  const fonts = FONTS[i < 0 ? 'abstimmen' : 'prüfen'];
  const index = i < 0 ? -1 - i : i;
  const joined = index >= ROUND;
  const at = index % ROUND;
  const starts = await Promise.all(START_FONTS.map((id) => loadBuiltinFont(id)!));
  const setup = async (k: number, lang: Lang) => {
    const id = fonts[k % 5]!;
    if (id.startsWith('uji:') && !hasUji) return null;
    const font = id.startsWith('uji:') ? ujiMinimum(id.slice(4)) : await ownFont(id);
    const face = await complete(font, id);
    const sheet = createProofSheet({ face, lang, format: k % 3 ? 'A4' : 'Letter', seed: at + 1, pen: { color: '#000000', width: 0.3, kind: 'fine' }, date: '2026-12-27' });
    return { id, font, face, sheet, plan: sheet.plan, start: starts.filter((f) => f.id !== id) };
  };
  type Setup = NonNullable<Awaited<ReturnType<typeof setup>>>;
  const compare = async ({ id, font, face, plan, start }: Setup, written: readonly (readonly Stroke[])[], over: Partial<Truth>): Promise<{ first: ProofReview; second: ProofReview; values: Value[] }> => {
    const first = reviewLines(plan, face, written, start);
    const pick = { changes: first.changes.filter((c) => c.suggested).map((c) => c.kind), glyphs: first.glyphs.filter((g) => g.sure).map((g) => g.char) };
    const second = reviewLines(plan, await complete(applyReview(font, first, pick, '2026-12-27T00:00:00.000Z'), id), written, start);
    const t = { ...SAME, ...over };
    // Die Neigung wird an der Form verschoben, nicht am Winkel.
    const lean = (deg: number): number => (Math.atan(t.wide * (Math.tan((deg * Math.PI) / 180) - Math.tan((face.style.slantDeg * Math.PI) / 180)) + Math.tan(((face.style.slantDeg + t.slantDeg) * Math.PI) / 180)) * 180) / Math.PI;
    const values = first.changes.map((c): Value => {
      const after = second.changes.find((x) => x.kind === c.kind);
      const truth = { slant: lean(c.from), size: c.from * t.tall, width: t.wide, spacing: face.style.letterSpacing + t.spacing, words: face.style.wordSpacing * t.words, rise: t.rise }[c.kind];
      return { kind: c.kind, now: c.from, truth, got: c.to, margin: (c.high - c.low) / 2, suggested: c.suggested, after: after ? Math.abs(after.to - after.from) : NaN, again: after?.suggested ?? false };
    });
    return { first, second, values };
  };

  if (at < VALUE_CASES) {
    const s = await setup(at, at % 2 ? 'en' : 'de');
    if (!s) return null;
    const own = at % 10 < 5;
    const truth = TRUTHS[Math.floor(at / 10)]!;
    const { first, second, values } = await compare(s, joined ? joinedLines(s.plan, s.face, truth, at, undefined, own ? 0 : 0.6) : handLines(s.plan, own ? s.face : varied(s.face, 0.6, 1, at), truth, at), truth);
    const count = (r: ProofReview): number => r.glyphs.filter((g) => g.sure && g.kind === 'replace').length;
    return { mode: 'werte', hand: own ? 'dieselbe' : 'andere', values, replace: count(first), replaceAgain: count(second) };
  }
  if (at < VALUE_CASES + PHOTO_CASES) {
    const k = at - VALUE_CASES;
    const s = await setup(k, k % 2 ? 'en' : 'de');
    if (!s) return null;
    const [cam, camera] = CAMS[Math.floor(k / 15)]!;
    const truth = { slantDeg: 6, wide: 1.08, tall: 1.1 };
    const written = joined ? joinedLines(s.plan, s.face, truth, at) : handLines(s.plan, varied(s.face, 0.4, 1, at), truth, at);
    const img = proofPhoto(s.sheet, written, camera, at, INKS[Math.floor(k / 5) % 3]!);
    const t0 = performance.now();
    const { lines } = scanProof(img, [s.plan]);
    const ms = performance.now() - t0;
    const near = (from: readonly Stroke[], to: readonly Stroke[]): number[] => {
      const all = to.flatMap((q) => resample(q, 0.1));
      return from.flatMap((q) => resample(q, 0.1)).map(([x, y]) => all.reduce((e, p) => Math.min(e, Math.hypot(p[0] - x, p[1] - y)), 9));
    };
    // Was über den Blattrand hinausgeht, ist nicht auf dem Foto.
    const visible = written.map((l) => l.map((q) => q.filter(([x]) => x < s.plan.w - 3.5)).filter((q) => q.length > 1));
    const there = visible.flatMap((l, n) => near(l, lines[n]!));
    const back = lines.flatMap((l, n) => near(l, visible[n]!));
    const hits = there.filter((d) => d < 0.3);
    const { first, values } = await compare(s, lines, truth);
    return { mode: 'foto', cam, seen: hits.length / there.length, real: back.filter((d) => d < 0.3).length / back.length, offMm: hits.reduce((a, b) => a + b, 0) / hits.length, ms, status: first.lines.map((l) => l.status), values };
  }
  if (at >= VALUE_CASES + PHOTO_CASES + LINE_CASES) {
    const k = at - VALUE_CASES - PHOTO_CASES - LINE_CASES;
    const lang: Lang = k % 2 ? 'en' : 'de';
    const s = await setup(Math.floor(k / 2) % 5, lang);
    if (!s) return null;
    const [cam, camera] = CAMS[Math.floor(k / 10)]!;
    const [a, b, c] = s.plan.lines.map((l) => l.text) as [string, string, string];
    const some = (t: string): string => t.split(' ').slice(0, 3).join(' ');
    const sheets: [string[], LineStatus[]][] = [
      [[a, some(b), ''], ['scored', 'partial', 'empty']],
      [['', b, some(c)], ['empty', 'scored', 'partial']],
      [[a, '', OTHER[lang][3]!], ['scored', 'empty', 'foreign']],
      [['', '', ''], ['empty', 'empty', 'empty']],
    ];
    const out = { mode: 'gemischt' as const, cam, pairs: [] as [LineStatus, LineStatus][], slantOff: [] as number[], wrong: 0 };
    sheets.forEach(([texts, want], n) => {
      const seed = at * 4 + n;
      const written = joined ? joinedLines(s.plan, s.face, { slantDeg: 5 }, seed, texts) : handLines(s.plan, varied(s.face, 0.4, 1, seed), { slantDeg: 5 }, seed, texts);
      const r = reviewLines(s.plan, s.face, scanProof(proofPhoto(s.sheet, written, camera, seed, INKS[n % 3]!), [s.plan]).lines, s.start);
      want.forEach((w, i) => out.pairs.push([w, r.lines[i]!.status]));
      const slant = r.changes.find((x) => x.kind === 'slant');
      if (slant) out.slantOff.push(Math.abs(slant.to - slant.from - 5));
      out.wrong += r.changes.filter((x) => x.suggested && x.kind !== 'slant').length;
    });
    return out;
  }
  const k = at - VALUE_CASES - PHOTO_CASES;
  const lang: Lang = k % 2 ? 'en' : 'de';
  const s = await setup(Math.floor(k / 4), lang);
  if (!s) return null;
  const own = k % 4 < 2;
  const slope = { slantDeg: 3, wide: 1.05 };
  const write = (t: string[]): Stroke[][] => (joined ? joinedLines(s.plan, s.face, slope, at, t, own ? 0 : 1) : handLines(s.plan, own ? s.face : varied(s.face, 1, 1, at), slope, at, t));
  const text = s.plan.lines.map((l) => l.text);
  const each = (f: (w: string[]) => string[]): string[] => text.map((t) => f(t.split(' ')).join(' '));
  const texts: Record<(typeof KINDS)[number], string[]> = {
    ganz: text,
    'ein Wort fehlt': each((w) => w.filter((_, n) => n !== 2)),
    halb: each((w) => w.slice(0, Math.ceil(w.length / 2))),
    'anderer Text': OTHER[lang],
    'anderer Text 2': OTHER[lang].slice(1),
    'Sätze vertauscht': [text[1]!, text[2]!, text[0]!],
  };
  const status = Object.fromEntries(KINDS.map((kind) => [kind, reviewLines(s.plan, s.face, write(texts[kind]), s.start).lines.map((l) => l.status)])) as Record<(typeof KINDS)[number], LineStatus[]>;
  return { mode: 'zeilen', status };
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(await main(Number(process.argv[2]))));
