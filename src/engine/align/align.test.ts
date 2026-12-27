import { beforeAll, describe, expect, it } from 'vitest';
import { fontScript, toHandFont } from '../../../tests/support/textprobe/scripts.ts';
import { judge, score } from '../../../tests/support/textprobe/metric.ts';
import { HAND, type Page, writePage } from '../../../tests/support/textprobe/writer.ts';
import { bbox } from '../geometry.ts';
import { type FontFace, faceOf } from '../font/face.ts';
import type { HandFont } from '../types.ts';
import { Aligner } from './align.ts';
import { harvest } from './harvest.ts';
import { strokesOf } from './pieces.ts';
import { coverage, PROBE_TEXTS, SHORT_TEXTS, words, WORTHWHILE } from './texts.ts';
import { check } from '../../store/check.ts';
import { handFont } from '../../store/schema.ts';
import type { AlignInput, AlignResult, PenStroke } from './types.ts';

const hand = (name: string): HandFont => toHandFont([fontScript(name)], name);
const font = (...names: string[]): FontFace[] => names.map((n) => faceOf(hand(n)));
function solve(input: AlignInput): { a: Aligner; result: AlignResult; steps: number[] } {
  const a = new Aligner(input);
  const steps = [...a.run()].map((p) => p.done);
  return { a, result: a.result(), steps };
}

describe('Probetexte', () => {
  it.each(['de', 'en'] as const)('%s deckt alle Zeichen, Mengen und Lagen ab', (lang) => {
    const c = coverage(PROBE_TEXTS[lang], lang);
    expect(c.missing).toEqual([]);
    expect(c.rare).toEqual([]);
    expect(c.positions).toEqual([]);
    expect(c.letters).toBeGreaterThan(900);
    expect(c.letters).toBeLessThan(1200);
  });
  it.each(['de', 'en'] as const)('Kurztext %s: drei bis vier Zeilen mit jedem Kleinbuchstaben', (lang) => {
    const c = coverage(SHORT_TEXTS[lang], lang);
    expect(c.missing.filter((x) => /[\p{Ll}.,!?]/u.test(x))).toEqual([]);
    expect(SHORT_TEXTS[lang].length).toBeLessThan(210);
    expect(c.letters).toBeGreaterThanOrEqual(WORTHWHILE.joined);
  });
  it('sagt bei eigenen Texten, was fehlt', () => {
    const c = coverage('Der Hund bellt.', 'de');
    expect(c.missing).toContain('ß');
    expect(c.missing).not.toContain('H');
    expect(c.rare).toContain('b');
    expect(c.positions.find((p) => p.char === 'd')?.missing).toEqual(['initial', 'medial']);
    expect(coverage('__proto__ constructor', 'en').counts.length).toBeGreaterThan(5);
  });
});

describe('Zuordnung', () => {
  const style = { ...HAND, trouble: 0.02, dotDrift: 0.3, skewDeg: 0.8, slantDeg: 6 };
  let print: Page;
  let joined: Page;
  let p: ReturnType<typeof solve>;
  let c: ReturnType<typeof solve>;
  beforeAll(() => {
    print = writePage(PROBE_TEXTS.de, fontScript('EMSNixish'), style, 21);
    joined = writePage(PROBE_TEXTS.en, fontScript('HersheySans1'), { ...style, connect: 0.85 }, 22, { scan: true });
    p = solve({ text: print.text, strokes: print.strokes, start: font('HersheySans1', 'EMSTech') });
    c = solve({ text: joined.text, strokes: joined.strokes, start: font('EMSReadability') });
  });

  it('Druckschrift: mindestens 98 % der übernommenen Buchstaben stimmen', () => {
    const s = score(print, p.result);
    expect(s.sureRight / s.sure).toBeGreaterThanOrEqual(0.98);
    expect(s.sure / s.written).toBeGreaterThan(0.85);
  });
  it('verbunden, wie aus dem Scan: mindestens 98 % der übernommenen Buchstaben stimmen', () => {
    const s = score(joined, c.result);
    expect(s.sureRight / s.sure).toBeGreaterThanOrEqual(0.98);
    expect(s.sure / s.written).toBeGreaterThan(0.25);
  });
  it.each(['de', 'en'] as const)('drei Zeilen %s reichen mit erfasstem Minimum', (lang) => {
    const page = writePage(SHORT_TEXTS[lang], fontScript('EMSNixish'), { ...style, trouble: 0 }, 31, { scan: true });
    const minimum = hand('EMSNixish');
    minimum.glyphs = minimum.glyphs.filter((g) => /^[a-zß.,!?]$/u.test(g.key));
    const { result } = solve({ text: page.text, strokes: page.strokes, start: [faceOf(minimum), ...font('EMSReadability', 'HersheySans1')] });
    const s = score(page, result);
    expect(s.sureRight / s.sure).toBeGreaterThanOrEqual(0.98);
    expect(s.sure / s.written).toBeGreaterThan(0.85);
  });
  it('findet Zeilen und x-Höhe, meldet stetigen Fortschritt, verteilt keine Tinte doppelt', () => {
    expect(p.result.lines.length).toBe(print.baselines.length);
    expect(Math.abs(p.result.xHeight / print.xHeight - 1)).toBeLessThan(0.12);
    expect(p.steps.at(-1)).toBe(1);
    expect(p.steps.every((v, i) => !i || v >= p.steps[i - 1]!)).toBe(true);
    const seen = new Set<string>();
    for (const piece of p.result.words.flatMap((w) => w.letters.flatMap((l) => l.pieces))) {
      const key = `${piece.stroke}:${piece.from}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });
  it('gibt bei gleicher Eingabe dasselbe Ergebnis', () => {
    const text = 'Der Hund lief quer durch den Garten.';
    const page = writePage(text, fontScript('EMSTech'), { ...HAND, trouble: 0 }, 3);
    const input = { text, strokes: page.strokes, start: font('EMSReadability') };
    expect(solve(input).result).toEqual(solve(input).result);
  });

  it('übergibt sichere Treffer an die Schrift, begrenzt und ohne die Grundschrift zu ändern', () => {
    const base = hand('HersheySans1');
    const before = structuredClone(base);
    const h = harvest(p.result, print.strokes, base, { lang: 'de', source: 'screen', id: 'tp', now: '2026-12-27T00:00:00.000Z' });
    expect(base).toEqual(before);
    const e = h.font.glyphs.find((g) => g.key === 'e')!;
    const fresh = e.variants.filter((v) => v.source === 'screen');
    expect(new Set(fresh.map((v) => v.position))).toEqual(new Set(['initial', 'medial', 'final']));
    expect(fresh.length).toBeLessThanOrEqual(9);
    for (const g of h.font.glyphs)
      for (const v of g.variants.filter((x) => x.source === 'screen')) {
        const b = bbox(v.strokes)!;
        expect(Number.isFinite(b.minX + b.maxY + v.advance)).toBe(true);
        expect(b.maxY).toBeLessThan(1300);
      }
    const height = bbox(fresh[0]!.strokes)!;
    expect(height.maxY).toBeGreaterThan(380);
    expect(height.maxY).toBeLessThan(620);
    expect(h.font.style.measured).toBe(true);
    expect(h.font.style.slantDeg).toBeGreaterThan(2);
    expect(h.font.style.slantDeg).toBeLessThan(12);
    expect(h.font.style.connect).toBeLessThan(0.05);
    expect(h.font.pairs!.length).toBeGreaterThan(50);
    expect(check(handFont, h.font)).toEqual(h.font);
    // Noch einmal übernehmen misst dieselben Paare, statt sie anzuhängen.
    const again = harvest(p.result, print.strokes, h.font, { lang: 'de', source: 'screen', id: 'tp', now: '2026-12-27T00:00:00.000Z' });
    expect(again.font.pairs!.length).toBe(h.font.pairs!.length);
  });
  it.each([['Druck', 'EMSNixish', 0], ['verbunden', 'HersheySans1', 1]] as const)('Grenzen folgen der Neigung und trennen die Buchstaben (%s)', (_, name, connect) => {
    const slantDeg = 22;
    const page = writePage('Die alte Dame liest abends gern dicke Romane und trinkt dabei Tee.', fontScript(name), { ...style, slantDeg, connect, trouble: 0 }, 4);
    const { result } = solve({ text: page.text, strokes: page.strokes, start: font('EMSReadability') });
    let edges = 0;
    let clean = 0;
    for (const { letters } of result.words) {
      expect(letters.at(-1)!.edge).toBeNull();
      letters.forEach(({ edge, pieces }, i) => {
        if (!edge) return;
        const [[tx, ty], [bx, by]] = edge;
        expect((Math.atan2(tx - bx, by - ty) * 180) / Math.PI).toBeCloseTo(result.slantDeg, 0);
        const right = (p: PenStroke['points'][number]): number => p[0] - (bx + ((tx - bx) * (by - p[1])) / (by - ty));
        const share = (l: typeof pieces, side: number): number => {
          const all = strokesOf(l, page.strokes).flat();
          return all.filter((q) => right(q) * side > -0.25).length / all.length;
        };
        edges++;
        if (share(pieces, -1) > 0.8 && share(letters[i + 1]!.pieces, 1) > 0.8) clean++;
      });
    }
    expect(result.slantDeg).toBeGreaterThan(14);
    expect(edges).toBeGreaterThan(30);
    expect(clean / edges).toBeGreaterThan(0.9);
  });
  it('nimmt Verbindungen als eigene Glyphen auf', () => {
    const h = harvest(c.result, joined.strokes, hand('EMSReadability'), { lang: 'en', source: 'paper', id: 'tp', now: '2026-12-27T00:00:00.000Z' });
    expect(h.added.some((a) => a.key.length > 1)).toBe(true);
    expect(h.font.style.connect).toBeGreaterThan(0.25);
  });
});

describe('Eingriffe aus der Prüfansicht', () => {
  const text = 'Die alte Dame liest abends gern dicke Romane und trinkt dabei Tee.';
  const page = writePage(text, fontScript('EMSReadability'), { ...HAND, connect: 1, trouble: 0 }, 8);
  const start = font('EMSTech');
  const fresh = (): Aligner => solve({ text, strokes: page.strokes, start }).a;

  it('verschiebt eine Grenze und rechnet nur dieses Wort neu', () => {
    const a = fresh();
    const before = a.result();
    const word = words(text).indexOf('Romane');
    const m = strokesOf(before.words[word]!.letters[2]!.pieces, page.strokes);
    const box = bbox(m)!;
    // Grenze zwischen m und a mitten ins m legen.
    const target = m.flat().reduce((s, q) => (Math.abs(q[0] - (box.minX + box.maxX) / 2) < Math.abs(s[0] - (box.minX + box.maxX) / 2) ? q : s));
    const after = a.edit({ type: 'boundary', word, letter: 2, at: target });
    const end = bbox(strokesOf(after.words[word]!.letters[2]!.pieces, page.strokes))!;
    expect(end.maxX).toBeLessThan(box.maxX - 0.3);
    after.words.forEach((w, j) => {
      if (j !== word) expect(w.letters.map((l) => l.status)).toEqual(before.words[j]!.letters.map((l) => l.status));
    });
    const back = a.edit({ type: 'reset', word, letter: 2 });
    expect(back.words[word]!.letters[2]!.pieces.length).toBeGreaterThan(0);
  });
  it('behält Bestätigtes und Verworfenes auch nach neuem Lernen', () => {
    const a = fresh();
    a.edit({ type: 'confirm', word: 1, letter: 0 });
    a.edit({ type: 'reject', word: 1, letter: 2 });
    const kept = a.result().words[1]!.letters[0]!.pieces;
    const r = a.refine();
    expect(r.words[1]!.letters[0]!.status).toBe('confirmed');
    expect(r.words[1]!.letters[0]!.pieces).toEqual(kept);
    expect(r.words[1]!.letters[2]!.status).toBe('rejected');
    const check = judge(page);
    const all = r.words.flatMap((w) => w.letters);
    expect(all.filter((l) => check(l.pieces, l.char).right).length / all.length).toBeGreaterThan(0.85);
  });
  it('übergeht Eingriffe ins Leere', () => {
    const a = fresh();
    expect(() => a.edit({ type: 'confirm', word: 999, letter: 3 })).not.toThrow();
    expect(() => a.edit({ type: 'boundary', word: 0, letter: 99, at: [0, 0] })).not.toThrow();
  });
});

describe('Ungültige Eingaben', () => {
  const start = font('EMSTech');
  const line = { points: [[1, 1], [2, 2]] as [number, number][] };
  it.each([
    ['align-no-text', { text: ' ', strokes: [line, line, line], start }],
    ['align-no-ink', { text: 'Hallo', strokes: [line], start }],
    ['align-too-large', { text: 'x'.repeat(7000), strokes: [line, line, line], start }],
    ['align-bad-number', { text: 'Hallo', strokes: [line, line, { points: [[NaN, 1], [2, 2]] as [number, number][] }], start }],
  ])('%s', (code, input) => {
    expect(() => new Aligner(input)).toThrow(expect.objectContaining({ code }));
  });
  it('kommt mit Zeichen ohne Vorlage und Gekritzel zurecht', () => {
    const page = writePage('Hallo Welt', fontScript('EMSTech'), { ...HAND, trouble: 0 }, 1);
    const r = solve({ text: '„Hallo“ 漢字 Welt’s', strokes: page.strokes, start }).result;
    expect(r.words.length).toBe(3);
    expect(solve({ text: 'abc', strokes: [line, line, line], start: [] }).result.words.length).toBe(1);
  });
});
