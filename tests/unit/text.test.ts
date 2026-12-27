import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captureGlyph, coverage, newFont, openTasks, putGlyph } from '../../src/engine/font/build.ts';
import { BUILTIN_FONTS, loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { DEFAULT_STYLE, faceOf, type FontFace, makeFace, pairKey, V1_METRICS } from '../../src/engine/font/face.ts';
import { loadOutlineFont } from '../../src/engine/font/outline.ts';
import { measureStyle, type StyleSample } from '../../src/engine/font/style.ts';
import { bbox, isClosed } from '../../src/engine/geometry.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import { layoutText } from '../../src/engine/text/layout.ts';
import type { Glyph, GlyphPosition, HandFont, Stroke, TextLayer } from '../../src/engine/types.ts';

const glyph = (id: string, position: GlyphPosition = 'any', advance = 500): Glyph => ({ id, advance, position, source: 'screen', strokes: [[[50, 0], [250, 480], [450, 0]]] });
const face = (entries: Record<string, Glyph[]>): FontFace => makeFace({ id: 't', name: { de: 't', en: 't' }, kind: 'hand', metrics: V1_METRICS, spaceWidth: 280, glyphs: new Map(Object.entries(entries)), style: DEFAULT_STYLE });
const still = { rotation: 0, size: 0, baseline: 0, spacing: 0, drift: 0, wobble: 0, slant: 0 };
const lay = (text: string, f: FontFace, over: Partial<TextLayer> = {}) => layoutText(newTextLayer(text, f, { variation: still, size: 7, ...over }), f);
const abc = Object.fromEntries([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZäöüß.,-'].map((c) => [c, [glyph(c)]]));

describe('Textsatz', () => {
  it('nimmt den längsten Schlüssel, Wörter nur an Wortgrenzen', () => {
    const f = face({ ...abc, sch: [glyph('sch')], ch: [glyph('ch')], und: [glyph('und')] });
    const keys = (s: string): string[] => lay(s, f).glyphs.map((g) => g.key);
    expect(keys('schach')).toEqual(['sch', 'a', 'ch']);
    expect(keys('und Hund, und.')).toEqual(['und', 'H', 'u', 'n', 'd', ',', 'und', '.']);
  });

  it('wiederholt keine Form, solange es eine andere gibt', () => {
    const f = face({ ...abc, e: [glyph('e0'), glyph('e1'), glyph('e2')], n: [glyph('n0'), glyph('n1')] });
    for (let seed = 0; seed < 20; seed++) {
      const g = lay('eee nenne neenee', f, { seed }).glyphs;
      for (const key of ['e', 'n']) {
        const v = g.filter((x) => x.key === key).map((x) => x.variant);
        v.slice(1).forEach((x, i) => expect(x).not.toBe(v[i]));
      }
    }
  });

  it('bevorzugt Formen für Wortanfang, -mitte und -ende', () => {
    const f = face({ ...abc, a: [glyph('a'), glyph('ai', 'initial'), glyph('am', 'medial'), glyph('af', 'final')] });
    expect(lay('axaxa a', f).glyphs.filter((g) => g.key === 'a').map((g) => g.variant)).toEqual([1, 2, 3, 0]);
  });

  it('setzt gemessene Paare enger oder weiter, auch an Verbindungen, nicht über Leerzeichen', () => {
    const plain = face({ ...abc, ch: [glyph('ch')] });
    const paired: FontFace = { ...plain, pairs: new Map([[pairKey('a', 'v'), -70], [pairKey('h', 'e'), 30]]) };
    const at = (s: string, f: FontFace, i: number): number => bbox(lay(s, f).glyphs[i]!.strokes)!.minX;
    expect(at('av', paired, 1) - at('av', plain, 1)).toBeCloseTo(-0.7);
    expect(at('che', paired, 1) - at('che', plain, 1)).toBeCloseTo(0.3);
    expect(at('va a v', paired, 3)).toBeCloseTo(at('va a v', plain, 3));
  });

  it('bricht um, richtet aus und setzt auf Papierlinien', () => {
    const f = face(abc);
    const l = lay('aaaa bbbb cccc', f, { width: 48, align: 'right' });
    expect(l.lines.map((x) => Math.round(x.x + x.width))).toEqual([48, 48]);
    expect(l.lines.map((x) => x.baseline)).toEqual([7, 17.5]);
    expect(lay('aaaaaaaaaaaaaaaaaaaa', f, { width: 30 }).lines).toHaveLength(4);
    const ruled = layoutText(newTextLayer('a\nb', f, { size: 7, onRuling: true, variation: still }), f, { spacing: 9, offset: -5 });
    expect(ruled.lines.map((x) => (x.baseline + 5) % 9)).toEqual([0, 0]);
  });

  it('meldet fehlende Zeichen und ersetzt typografische', () => {
    const l = lay('a – a 漢 a漢', face(abc));
    expect(l.missing).toEqual(['漢']);
    expect(l.glyphs.map((g) => g.key)).toContain('–');
  });

  it('beachtet Verschiebungen von Hand nur, solange dasselbe Zeichen dort steht', () => {
    const f = face({ ...abc, a: [glyph('a0'), glyph('a1'), glyph('a2')] });
    const move = { glyphOverrides: [{ index: 1, char: 'a', dx: 3, dy: -2, variant: 2 }], lineOffsets: [{ line: 0, dx: 1, dy: 1 }] };
    const [plain, moved, other] = [lay('bab', f), lay('bab', f, move), lay('bbb', f, move)];
    const at = (l: typeof plain, i: number) => bbox(l.glyphs[i]!.strokes)!;
    expect(at(moved, 1).minX - at(plain, 1).minX).toBeCloseTo(4);
    expect(at(moved, 1).minY - at(plain, 1).minY).toBeCloseTo(-1);
    expect(moved.glyphs[1]!.variant).toBe(2);
    expect(at(other, 1).minX - at(plain, 1).minX).toBeCloseTo(1);
  });

  it('verbindet Buchstaben im Wort zu einem Strich, nicht über Lücken und Satzzeichen', () => {
    const f = face(abc);
    expect(lay('nun an', f, { connect: 0 }).strokes).toHaveLength(5);
    const l = lay('nun an.', f, { connect: 1 });
    expect(l.strokes).toHaveLength(3);
    expect(l.glyphs).toHaveLength(6);
  });

  it('ist deterministisch und ändert nur die bearbeitete Zeile', async () => {
    const f = await loadBuiltinFont('EMSAllure')!;
    const text = 'Erste Zeile\nZweite Zeile';
    const a = layoutText(newTextLayer(text, f, { connect: 0.5 }), f);
    expect(layoutText(newTextLayer(text, f, { connect: 0.5 }), f)).toEqual(a);
    const b = layoutText(newTextLayer(text.replace('Zweite', 'Dritte'), f, { connect: 0 }), f);
    const first = (l: typeof a): Stroke[] => l.glyphs.filter((g) => g.line === 0).flatMap((g) => g.strokes);
    expect(first(b)).toEqual(first(a));
  });

  it('legt Text auf den Kreis', () => {
    const l = lay('Rundum · '.replace('·', '-'), face(abc), { arrange: 'circle', circle: { radius: 40, inside: false, repeat: true } });
    for (const [x, y] of l.strokes.flat()) expect(Math.abs(Math.hypot(x, y) - 42.4)).toBeLessThan(2.6);
  });
});

describe('Schriften', () => {
  it('bringt alle 18 eingebauten Schriften mit', async () => {
    expect(BUILTIN_FONTS).toHaveLength(18);
    for (const { id, name } of BUILTIN_FONTS) {
      const f = await loadBuiltinFont(id)!;
      expect(f.name).toEqual(name);
      expect(f.glyphs.size).toBe(187);
      const foot = (c: string): number => bbox(f.glyphs.get(c)![0]!.strokes)!.minY;
      expect(Math.abs(foot('.')), id).toBeLessThan(60);
      expect(foot(','), id).toBeLessThan(0);
      expect(foot(';'), id).toBeLessThan(0);
    }
    expect(loadBuiltinFont('__proto__')).toBeNull();
  });

  const ttf = '/System/Library/Fonts/Supplemental/Arial.ttf';
  it.skipIf(!existsSync(ttf))('liest TTF als geschlossene Umrisse', async () => {
    const f = await loadOutlineFont(new Uint8Array(readFileSync(ttf)).buffer, 'x', 'Arial.ttf');
    const o = f.glyphs.get('o')![0]!;
    expect(o.strokes).toHaveLength(2);
    expect(o.strokes.every((s) => isClosed(s))).toBe(true);
    expect(bbox(f.glyphs.get('H')![0]!.strokes)!.maxY).toBeCloseTo(700, 0);
    expect(lay('Größe', f).missing).toEqual([]);
  });
  it.skipIf(!existsSync(ttf))('hat auch bei einer beschädigten Datei endliche Maße', async () => {
    const spoiled = new Uint8Array(readFileSync(ttf));
    // Ohne die Tabelle `hhea` fehlen Ober- und Unterlänge.
    for (let at = 12; at < 12 + 16 * spoiled[5]!; at += 16) if (String.fromCharCode(...spoiled.slice(at, at + 4)) === 'hhea') spoiled[at] = 0;
    const face = await loadOutlineFont(spoiled.buffer, 'x', 'x.ttf');
    expect(Object.values(face.metrics).every(Number.isFinite)).toBe(true);
  });
  it('lehnt kaputte Schriftdateien ab', async () => {
    await expect(loadOutlineFont(new Uint8Array(400).buffer, 'x', 'x.ttf')).rejects.toThrow('lässt sich nicht lesen');
  });

  it('erfasst gezeichnete Striche und zählt mit, was fehlt', () => {
    const g = captureGlyph({ strokes: [[[10, 20], [30, 70], [50, 20]], [[30, 5]]], baseline: 70, cap: 70 }, 'a0')!;
    const b = bbox(g.strokes)!;
    expect(b.minX).toBe(20);
    expect(b.minY).toBeCloseTo(0, 0);
    expect(g.advance).toBe(Math.round(b.maxX) + 35);
    expect(captureGlyph({ strokes: [[[NaN, 1]]], baseline: 0, cap: 1 }, 'x')).toBeNull();
    const empty = newFont('f', 'F', 'basic', '');
    const one = putGlyph(empty, '__proto__', g, '');
    expect(coverage(one).get('__proto__')).toBe(1);
    expect(openTasks(empty, 'basic', 'de', false)).toHaveLength(111);
    expect(openTasks(putGlyph(empty, 'a', g, ''), 'basic', 'de', false)).toHaveLength(110);
  });
});

describe('Stilprofil', () => {
  it('misst Neigung, Abstände, Grundlinie und Verbundenheit aus gesetzten Sätzen', async () => {
    const f = await loadBuiltinFont('EMSFelix')!;
    const hand: HandFont = { ...newFont('h', 'H', 'detailed', ''), spaceWidth: 280, glyphs: [...f.glyphs].map(([key, variants]) => ({ key, variants: [...variants] })) };
    const own = faceOf(hand);
    const write = (over: Partial<TextLayer>): StyleSample[] =>
      ['Der Hund schläft heute im Garten.', 'Morgen fahren wir mit dem Zug.', 'Ich schreibe dir bald einen Brief.'].map((text, i) => {
        const l = layoutText(newTextLayer(text, own, { size: 5, connect: 0, variation: still, seed: i, ...over }), own);
        return { text, strokes: l.strokes.map((s) => s.map(([x, y]): [number, number] => [x * 140, (l.lines[0]!.baseline - y) * 140])) };
      });
    const plain = measureStyle(write({}), hand)!;
    expect(plain.measured).toBe(true);
    expect(Math.abs(plain.slantDeg)).toBeLessThan(1.5);
    expect(plain.baselineDrift).toBeLessThan(6);
    const leaning = measureStyle(write({ slant: 10 }), hand)!;
    expect(leaning.slantDeg - plain.slantDeg).toBeGreaterThan(7);
    expect(leaning.slantDeg - plain.slantDeg).toBeLessThan(13);
    expect(measureStyle(write({ wordSpacing: 2 }), hand)!.wordSpacing - plain.wordSpacing).toBeCloseTo(1, 0);
    expect(measureStyle(write({ letterSpacing: 0.1 }), hand)!.letterSpacing - plain.letterSpacing).toBeGreaterThan(45);
    expect(measureStyle(write({ variation: { ...still, drift: 0.03 } }), hand)!.baselineDrift).toBeGreaterThan(plain.baselineDrift);
    expect(measureStyle(write({ connect: 1 }), hand)!.connect).toBeGreaterThan(plain.connect);
    expect(measureStyle([{ text: 'Ein Satz', strokes: [] }], hand)).toBeNull();
  });
});
