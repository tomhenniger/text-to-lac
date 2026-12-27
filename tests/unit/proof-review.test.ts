import { beforeAll, describe, expect, it } from 'vitest';
import { START_FONTS } from '../../src/engine/align/types.ts';
import { words } from '../../src/engine/align/texts.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import type { FontFace } from '../../src/engine/font/face.ts';
import { applyReview, type ChangeKind, type ProofReview, reviewLines } from '../../src/engine/proof/review.ts';
import { createProofSheet, type ProofRequest } from '../../src/engine/proof/sheet.ts';
import type { Glyph, HandFont, Point } from '../../src/engine/types.ts';
import { scanProof } from '../../src/engine/proof/scan.ts';
import { complete, handLines, joinedLines, ownFont, proofPhoto, varied } from '../support/proof.ts';

const PEN = { color: '#000000', width: 0.3, kind: 'fine' } as const;
const request = (face: FontFace, over: Partial<ProofRequest> = {}): ProofRequest => ({ face, lang: 'de', format: 'A4', seed: 7, pen: PEN, date: '2026-12-27', ...over });
const NOW = '2026-12-27T12:00:00.000Z';
let starts: FontFace[];
const startFor = (id: string): FontFace[] => starts.filter((f) => f.id !== id);
beforeAll(async () => {
  starts = await Promise.all(START_FONTS.map((id) => loadBuiltinFont(id)!));
});

/** Prüfschriften, an denen keine Schwelle eingestellt ist. */
const change = (r: ProofReview, kind: ChangeKind): ProofReview['changes'][number] => r.changes.find((c) => c.kind === kind)!;
const suggested = (r: ProofReview): ChangeKind[] => r.changes.filter((c) => c.suggested).map((c) => c.kind);
const adopt = (font: HandFont, r: ProofReview): HandFont => applyReview(font, r, { changes: suggested(r), glyphs: r.glyphs.filter((g) => g.sure).map((g) => g.char) }, NOW);

describe('Auswertung mit bekannter Wahrheit', () => {
  it.each([
    ['EMSNixish', 'de', 'A4'],
    ['EMSOsmotron', 'en', 'Letter'],
  ] as const)('%s %s: dieselbe Hand ergibt keinen Vorschlag', async (id, lang, format) => {
    const face = await complete(await ownFont(id), id);
    const { plan } = createProofSheet(request(face, { lang, format }));
    const r = reviewLines(plan, face, handLines(plan, face, {}, 3), startFor(id));
    expect(r.lines.map((l) => l.status)).toEqual(['scored', 'scored', 'scored']);
    expect(suggested(r)).toEqual([]);
    expect(r.glyphs.filter((g) => g.sure)).toEqual([]);
  });

  it.each([
    ['EMSNixish', 'de', { slantDeg: 7, wide: 1.1, tall: 1.12, words: 1.3 }],
    ['EMSOsmotron', 'en', { slantDeg: -6, wide: 0.9, tall: 0.88, spacing: 40 }],
  ] as const)('%s %s: gewinnt die Werte zurück, Übernehmen gleicht an, ein zweites Mal ändert kaum noch etwas', async (id, lang, truth) => {
    const font = await ownFont(id);
    const face = await complete(font, id);
    const { plan } = createProofSheet(request(face, { lang }));
    // Ein anderer Tag: Jede Form weicht etwas ab.
    const written = handLines(plan, varied(face, 0.4, 1, 5), truth, 5);
    const first = reviewLines(plan, face, written, startFor(id));
    expect(change(first, 'slant').to - change(first, 'slant').from).toBeGreaterThan(truth.slantDeg - 2);
    expect(change(first, 'slant').to - change(first, 'slant').from).toBeLessThan(truth.slantDeg + 2);
    expect(Math.abs(change(first, 'width').to - truth.wide)).toBeLessThan(0.04);
    expect(Math.abs(change(first, 'size').to / change(first, 'size').from - truth.tall)).toBeLessThan(0.04);
    expect(suggested(first)).toEqual(expect.arrayContaining(['slant', 'width', 'size']));

    const applied = adopt(font, first);
    const second = reviewLines(plan, await complete(applied, id), written, startFor(id));
    for (const kind of suggested(first)) {
      const [a, b] = [change(first, kind), change(second, kind)];
      expect(Math.abs(b.to - b.from), kind).toBeLessThan(0.45 * Math.abs(a.to - a.from));
    }
    const third = reviewLines(plan, await complete(adopt(applied, second), id), written, startFor(id));
    expect(suggested(third)).toEqual([]);
  });

  it('schlägt andere Formen vor, setzt sie ein und lässt die übrigen in Ruhe', async () => {
    const font = await ownFont('EMSNixish');
    const face = await complete(font, 'EMSNixish');
    const other = (await loadBuiltinFont('EMSAllure'))!;
    const k = face.metrics.xHeight / other.metrics.xHeight;
    const swap = (c: string): Glyph[] => other.glyphs.get(c)!.map((g) => ({ ...g, advance: g.advance * k, strokes: g.strokes.map((s) => s.map(([x, y]): Point => [x * k, y * k])) }));
    const hand: FontFace = { ...face, glyphs: new Map([...face.glyphs, ...['r', 's'].map((c) => [c, swap(c)] as const)]) };
    const { plan } = createProofSheet(request(face));
    const written = handLines(plan, hand, {}, 4);
    const r = reviewLines(plan, face, written, startFor('EMSNixish'));
    const sure = r.glyphs.filter((g) => g.sure);
    expect(sure.length).toBeGreaterThan(0);
    expect(sure.every((g) => g.kind === 'replace' && 'rs'.includes(g.char))).toBe(true);
    const applied = applyReview(font, r, { changes: [], glyphs: sure.map((g) => g.char) }, NOW);
    const again = reviewLines(plan, await complete(applied, 'EMSNixish'), written, startFor('EMSNixish'));
    expect(again.glyphs.filter((g) => g.sure && sure.some((x) => x.char === g.char))).toEqual([]);
    expect(applied.glyphs.find((g) => g.key === 'n')).toEqual(font.glyphs.find((g) => g.key === 'n'));
  });

  it('ersetzt bei einer Schrift aus dem Minimum Ergänztes durch Eigenes', async () => {
    const font = await ownFont('EMSNixish', { minimum: true });
    const face = await complete(font, 'EMSNixish');
    const whole = await complete(await ownFont('EMSNixish'));
    const { plan } = createProofSheet(request(face));
    const r = reviewLines(plan, face, handLines(plan, whole, {}, 6), startFor('EMSNixish'));
    const added = r.glyphs.filter((g) => g.kind === 'add').map((g) => g.char);
    expect(added.length).toBeGreaterThan(5);
    const keys = new Set(applyReview(font, r, { changes: [], glyphs: added }, NOW).glyphs.map((g) => g.key));
    expect(added.every((c) => keys.has(c))).toBe(true);
  });
});

const OTHER = {
  de: ['Heute scheint draußen die Sonne, wir gehen gleich in den Garten.', 'Liebe Oma, danke für das schöne Paket, es kam gestern an!', 'Die Katze schläft den ganzen Tag auf dem warmen Sofa.'],
  en: ['The weather is lovely today, so we are off to the garden.', 'Dear Grandma, thank you for the lovely parcel, it came today!', 'The cat sleeps on the warm sofa for most of the day.'],
};
describe('Zeilen, die nicht zählen', () => {
  it.each(['de', 'en'] as const)('%s: leer, angefangen und fremd werden erkannt', async (lang) => {
    const face = await complete(await ownFont('EMSNixish'), 'EMSNixish');
    const { plan } = createProofSheet(request(face, { lang }));
    const text = plan.lines.map((l) => l.text);
    const start = startFor('EMSNixish');
    const status = (texts: string[]): string[] => reviewLines(plan, face, handLines(plan, face, { slantDeg: 3 }, 2, texts), start).lines.map((l) => l.status);
    expect(status([text[0]!, '', text[2]!.split(' ').slice(0, 3).join(' ')])).toEqual(['scored', 'empty', 'partial']);
    expect(status([OTHER[lang][0]!, text[1]!, OTHER[lang][2]!])).toEqual(['foreign', 'scored', 'foreign']);
    // Ein ausgelassenes Wort schadet nicht.
    const short = words(text[1]!).filter((_, i) => i !== 2).join(' ');
    expect(status([text[0]!, short, ''])).toEqual(['scored', 'scored', 'empty']);
    const none = reviewLines(plan, face, handLines(plan, face, {}, 2, OTHER[lang]), start);
    expect(none.lines.every((l) => l.status === 'foreign')).toBe(true);
    expect([none.changes, none.glyphs, none.words]).toEqual([[], [], []]);
  });

  it.each([
    ['de', 'EMSNixish', false, ['slant']],
    // Die Zuordnung allein ist hier zu unsicher, erkannt wird die Zeile an ihren Formen. Zu wenige Buchstaben für Werte.
    ['en', 'EMSNixish', true, []],
  ] as const)('%s %s: Foto mit nur einer ganzen Zeile, die anderen angefangen und leer', async (lang, id, joined, values) => {
    const face = await complete(await ownFont(id), id);
    const sheet = createProofSheet(request(face, { lang }));
    const [a, b] = sheet.plan.lines.map((l) => l.text) as [string, string];
    const texts = [a, b.split(' ').slice(0, 3).join(' '), ''];
    const written = (joined ? joinedLines : handLines)(sheet.plan, face, { slantDeg: 5 }, 1, texts);
    const { lines } = scanProof(proofPhoto(sheet, written), [sheet.plan]);
    const r = reviewLines(sheet.plan, face, lines, startFor(id));
    expect(r.lines.map((l) => l.status)).toEqual(['scored', 'partial', 'empty']);
    // Ein Satz reicht für die Neigung, nicht für Weite und Abstände.
    expect(suggested(r)).toEqual(values);
  });
});
