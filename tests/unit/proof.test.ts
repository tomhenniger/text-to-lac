import { beforeAll, describe, expect, it } from 'vitest';
import { START_FONTS } from '../../src/engine/align/types.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import type { FontFace } from '../../src/engine/font/face.ts';
import { bbox, resample } from '../../src/engine/geometry.ts';
import { findViolations } from '../../src/engine/output/guard.ts';
import { drawLayer, placeLayers } from '../../src/engine/plot/document.ts';
import { decodeProof, encodeProof } from '../../src/engine/proof/code.ts';
import { pickGuesses, sameInk } from '../../src/engine/proof/guess.ts';
import { type ChangeKind, type ProofReview, reviewLines } from '../../src/engine/proof/review.ts';
import { scanProof } from '../../src/engine/proof/scan.ts';
import { createProofSheet, type ProofRequest, type ProofSheet } from '../../src/engine/proof/sheet.ts';
import type { Glyph, Point } from '../../src/engine/types.ts';
import { complete, handLines, ownFont, proofPhoto, proofStrokes, varied } from '../support/proof.ts';

const PEN = { color: '#000000', width: 0.3, kind: 'fine' } as const;
const request = (face: FontFace, over: Partial<ProofRequest> = {}): ProofRequest => ({ face, lang: 'de', format: 'A4', seed: 7, pen: PEN, date: '2026-12-27', ...over });
let starts: FontFace[];
const startFor = (id: string): FontFace[] => starts.filter((f) => f.id !== id);
beforeAll(async () => {
  starts = await Promise.all(START_FONTS.map((id) => loadBuiltinFont(id)!));
});

/** Prüfschriften, an denen keine Schwelle eingestellt ist. */
const change = (r: ProofReview, kind: ChangeKind): ProofReview['changes'][number] => r.changes.find((c) => c.kind === kind)!;

describe('Blatt', () => {
  it.each([
    ['de', 'A4', 297, 210],
    ['en', 'A4', 297, 210],
    ['de', 'Letter', 279.4, 215.9],
    ['en', 'Letter', 279.4, 215.9],
  ] as const)('%s %s: liegt im Zeichenbereich, kennt alle Zeichen, wiederholt sich genau', async (lang, format, w, h) => {
    const face = await complete(await ownFont('EMSNixish', { minimum: true }), 'EMSNixish');
    const s = createProofSheet(request(face, { lang, format }));
    expect(s.missing).toEqual([]);
    expect(s.readable).toBe(true);
    expect([s.plan.w, s.plan.h]).toEqual([w, h]);
    const b = bbox(proofStrokes(s))!;
    expect(Math.min(b.minX, b.minY, w - b.maxX, h - b.maxY)).toBeGreaterThan(5.9);
    // A2L: 300 × 255 mm ab y = 45.
    expect(b.minY + s.doc.paper.matY).toBeGreaterThanOrEqual(45);
    expect(b.maxY + s.doc.paper.matY).toBeLessThanOrEqual(300);
    expect(createProofSheet(request(face, { lang, format }))).toEqual(s);
    expect(createProofSheet(request(face, { lang, format, seed: 8 })).plan.stamp).not.toBe(s.plan.stamp);
  });

  it('enthält im ersten deutschen Satz jeden Buchstaben samt Umlauten und ß, im ersten englischen a bis z', async () => {
    const face = await complete(await ownFont('EMSNixish'));
    const first = (lang: 'de' | 'en'): string => createProofSheet(request(face, { lang })).plan.lines[0]!.text.toLowerCase();
    expect([...'abcdefghijklmnopqrstuvwxyzäöüß'].filter((c) => !first('de').includes(c))).toEqual([]);
    expect([...'abcdefghijklmnopqrstuvwxyz'].filter((c) => !first('en').includes(c))).toEqual([]);
  });

  it.each([
    ['groß', { sx: 1.6, sy: 1.6 }],
    ['eng', { sx: 0.55, slant: 0.3 }],
    ['weit', { sx: 1.8 }],
    ['Minimum', { minimum: true }],
  ])('%s: Wörter, Linien und Beschriftung berühren sich nicht', async (_, shape) => {
    for (const lang of ['de', 'en'] as const) {
      const s = createProofSheet(request(await complete(await ownFont('EMSOsmotron', shape), 'EMSOsmotron'), { lang, format: lang === 'de' ? 'A4' : 'Letter' }));
      const [, captions, dashes, own] = s.doc.layers.map((l) => (l.type === 'path' ? l.paths.flatMap((p) => (p.kind === 'line' ? [p.points] : [])) : []));
      const near = new Set([...captions!, ...dashes!].flatMap((q) => resample(q, 0.2)).map(([x, y]) => `${Math.round(x / 0.4)},${Math.round(y / 0.4)}`));
      const hits = own!.flatMap((q) => resample(q, 0.2)).filter(([x, y]) => near.has(`${Math.round(x / 0.4)},${Math.round(y / 0.4)}`));
      expect(hits).toEqual([]);
      expect(s.plan.size).toBeGreaterThan(1.5);
    }
  });

  it('merkt sich Format, Sprache und Fingerabdruck in der Kennung', () => {
    const code = { format: 'Letter', lang: 'en', stamp: 0xabcdef } as const;
    const bits = encodeProof(code);
    expect(decodeProof(bits)).toEqual(code);
    for (const i of [0, 9, 30, 47]) expect(decodeProof(bits.map((b, k) => (k === i ? !b : b)))).toBeNull();
  });

  it('nennt zu helle Stifte', async () => {
    const face = await complete(await ownFont('EMSNixish'));
    expect(createProofSheet(request(face, { pen: { ...PEN, color: '#ffd84a' } })).readable).toBe(false);
  });
});

describe('Foto', () => {
  const sheetFor = async (id: string, over: Partial<ProofRequest>): Promise<{ face: FontFace; sheet: ProofSheet }> => {
    const face = await complete(await ownFont(id), id);
    return { face, sheet: createProofSheet(request(face, over)) };
  };
  it.each([
    ['EMSNixish', 'de', 'A4', { bend: 1 }, [28, 36, 96]],
    ['EMSOsmotron', 'en', 'Letter', { bend: 3, rotation: 178 }, [25, 25, 25]],
  ] as const)('%s %s %s: trennt Druck und Hand und gewinnt die Werte zurück', async (id, lang, format, cam, rgb) => {
    const { face, sheet } = await sheetFor(id, { lang, format });
    const written = handLines(sheet.plan, face, { slantDeg: 6, wide: 1.08, tall: 1.1 }, 4);
    const { plan: old } = createProofSheet(request(face, { lang, format, seed: 99 }));
    const { plan, lines } = scanProof(proofPhoto(sheet, written, cam, 4, { rgb: [...rgb], width: 0.45 }), [old, sheet.plan]);
    expect(plan.stamp).toBe(sheet.plan.stamp);
    const r = reviewLines(plan, face, lines, startFor(id));
    expect(r.lines.map((l) => l.status)).toEqual(['scored', 'scored', 'scored']);
    expect(Math.abs(change(r, 'slant').to - change(r, 'slant').from - 6)).toBeLessThan(2);
    expect(Math.abs(change(r, 'width').to - 1.08)).toBeLessThan(0.04);
    expect(Math.abs(change(r, 'size').to / change(r, 'size').from - 1.1)).toBeLessThan(0.04);
  }, 30_000);

  it('liest ein leeres Blatt als leer, auch ohne Handschrift bleibt kein Rest vom Druck', async () => {
    const { face, sheet } = await sheetFor('EMSNixish', {});
    const { plan, lines } = scanProof(proofPhoto(sheet, []), [sheet.plan]);
    expect(reviewLines(plan, face, lines, starts).lines.map((l) => l.status)).toEqual(['empty', 'empty', 'empty']);
  });

  it('sagt, wenn das Blatt nicht gespeichert ist', async () => {
    const { sheet } = await sheetFor('EMSNixish', { lang: 'en' });
    expect(() => scanProof(proofPhoto(sheet, []), [{ ...sheet.plan, stamp: 1 }])).toThrow(expect.objectContaining({ code: 'proof-unknown' }));
  });
});

describe('Ratespiel', () => {
  it.each(['de', 'en'] as const)('%s: zeigt je Runde dasselbe Wort echt und erzeugt, ohne dieselbe Tinte', async (lang) => {
    const id = 'EMSNixish';
    const font = await ownFont(id);
    const face = await complete(font, id);
    const { plan } = createProofSheet(request(face, { lang }));
    const review = reviewLines(plan, face, handLines(plan, varied(face, 1, 1, 8), {}, 8), startFor(id));
    // Schlimmster Fall: Alles eben Geschriebene steckt schon in der Schrift.
    const unit = (w: ProofReview['words'][number]): number => w.size / face.metrics.cap;
    const glyphs = new Map(face.glyphs);
    for (const [n, w] of review.words.entries())
      [...w.text].forEach((c, i) => {
        const old = face.glyphs.get(c)![0]!;
        const shift = bbox(old.strokes)!.minX - bbox(w.letters[i]!)!.minX / unit(w);
        const g: Glyph = { ...old, id: `neu-${n}-${i}`, strokes: w.letters[i]!.map((s) => s.map(([x, y]): Point => [Math.round((x + 0.1 * y) / unit(w) + shift), Math.round(-y / unit(w))])) };
        glyphs.set(c, [...glyphs.get(c)!, g]);
      });
    const rich: FontFace = { ...face, glyphs };
    const rounds = pickGuesses(review.words, rich, 5);
    expect(rounds).toHaveLength(6);
    expect(pickGuesses(review.words, rich, 5)).toEqual(rounds);
    expect(new Set(rounds.map((r) => r.text)).size).toBe(6);
    expect(new Set(rounds.map((r) => r.real)).size).toBe(2);
    for (const r of rounds) {
      // Manche Wörter stehen zweimal da.
      const w = review.words.find((x) => x.letters.flat().every((q, i) => q === r.cards[r.real][i]))!;
      expect(w.text).toBe(r.text);
      const [a, b] = r.cards.map((c) => bbox(c)!);
      expect((a!.maxX - a!.minX) / (b!.maxX - b!.minX)).toBeGreaterThan(0.7);
      expect((a!.maxX - a!.minX) / (b!.maxX - b!.minX)).toBeLessThan(1.4);
      const own = glyphs.get([...r.text][1]!)!.find((g) => g.id === `neu-${review.words.indexOf(w)}-1`)!;
      expect(sameInk(w.letters[1]!, own.strokes, face.metrics.xHeight)).toBe(true);
    }
  });
});

it('lässt sich wie jedes Dokument drucken', async () => {
  const s = createProofSheet(request(await complete(await ownFont('EMSNixish'))));
  const src = { font: () => undefined, image: () => undefined, asset: () => undefined };
  const groups = placeLayers(s.doc, new Map(s.doc.layers.map((l) => [l.id, drawLayer(l, s.doc.paper, src)])));
  expect(groups.flatMap((g) => g.strokes).length).toBeGreaterThan(500);
  expect(findViolations(groups)).toEqual([]);
});
