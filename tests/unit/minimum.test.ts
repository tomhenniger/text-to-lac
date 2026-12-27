import { beforeAll, describe, expect, it } from 'vitest';
import { coverage, newFont, openTasks, putGlyph, textTasks } from '../../src/engine/font/build.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { type FontFace, faceOf } from '../../src/engine/font/face.ts';
import { nextStep } from '../../src/engine/font/next.ts';
import { completeFace, HELPER_FONTS, supplements } from '../../src/engine/font/supplement.ts';
import { bbox, resample } from '../../src/engine/geometry.ts';
import { scanPage } from '../../src/engine/scan/index.ts';
import { slotList } from '../../src/engine/template/charset.ts';
import { createSheets, type PaperFormat, sheetArt } from '../../src/engine/template/sheet.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import { layoutText } from '../../src/engine/text/layout.ts';
import type { HandFont, Lang, Point, Stroke } from '../../src/engine/types.ts';
import { handGlyph } from '../support/hand.ts';
import { filled } from '../support/page.ts';

const LANGS: [Lang, PaperFormat][] = [['de', 'A4'], ['en', 'Letter'], ['de', 'Letter'], ['en', 'A4']];
const HAND = 'EMSFelix';
let model: FontFace;
let helpers: FontFace[];
beforeAll(async () => {
  model = (await loadBuiltinFont(HAND))!;
  // Die Schrift, aus der die Hand nachgebaut ist, darf nicht mithelfen.
  helpers = await Promise.all(HELPER_FONTS.filter((h) => h !== HAND).map((h) => loadBuiltinFont(h)!));
});
const write = (font: HandFont, keys: Iterable<string>, slant = 8): HandFont => [...keys].reduce((f, key, i) => putGlyph(f, key, handGlyph(model, key, slant, i + f.glyphs.length * 50)!, ''), font);
const empty = (): HandFont => newFont('f', 'f', 'basic', '');
const minimum = (lang: Lang): string[] => slotList('minimum', lang).map((s) => s.key);

describe('Zeichensätze als Leiter', () => {
  it('Minimum: 31 Kästchen deutsch, 30 englisch, am Anfang von Einfach', () => {
    expect(minimum('de').join('')).toBe('abcdefghijklmnopqrstuvwxyzß.,!?');
    expect(minimum('en').join('')).toBe('abcdefghijklmnopqrstuvwxyz.,!?');
    for (const lang of ['de', 'en'] as const) expect(slotList('basic', lang).slice(0, minimum(lang).length)).toEqual(slotList('minimum', lang));
  });

  it.each(LANGS)('Einfach ist eine Seite mit Trennlinie (%s, %s)', (lang, format) => {
    const sheets = createSheets({ extent: 'basic', lang, format, positions: false });
    expect(sheets).toHaveLength(1);
    const s = sheets[0]!;
    const split = minimum(lang).length;
    expect(Math.max(...s.cells.slice(0, split).map((c) => c.y + c.h))).toBeCloseTo(s.divider!, 6);
    expect(Math.min(...s.cells.slice(split).map((c) => c.y))).toBeCloseTo(s.divider! + 6, 6);
    expect(Math.max(...s.cells.map((c) => c.y + c.h))).toBeLessThan(s.h - 14);
    const texts = sheetArt(s, 1).texts.map((t) => t.text).join(' ');
    expect(texts).toContain(lang === 'de' ? 'Bis hier reicht es' : 'This is enough to start');
  });

  it('ohne offenes Minimum gibt es keine Trennlinie', () => {
    const s = createSheets({ extent: 'basic', lang: 'de', format: 'A4', positions: false, have: coverage(write(empty(), minimum('de'))) });
    expect(s[0]!.divider).toBeNull();
    expect(s[0]!.cells[0]!.key).toBe('ä');
  });

  it('„Nur was ich brauche“ erfasst genau die fehlenden Zeichen, auch auf Papier', () => {
    const text = 'Alles Gute, Oma!';
    expect(textTasks(empty(), text).map((t) => t.key).join('')).toBe('AlesGut,Oma!');
    expect(textTasks(write(empty(), 'Ales'), text).map((t) => t.key).join('')).toBe('Gut,Oma!');
    const sheets = createSheets({ extent: 'text', lang: 'de', format: 'A4', positions: false, text });
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.cells.map((c) => c.key).sort()).toEqual([...'AlesGut,Oma!'].sort());
    const { image } = filled(sheets[0]!, {});
    expect(scanPage(image).sheet).toEqual(sheets[0]);
  });
});

describe('Ergänzen', () => {
  const face = (font: HandFont): FontFace => completeFace(faceOf(font), helpers);
  const box = (f: FontFace, key: string) => bbox(f.glyphs.get(key)![0]!.strokes)!;

  it.each(['de', 'en'] as const)('das Minimum schreibt jeden üblichen Text (%s)', (lang) => {
    const f = face(write(empty(), minimum(lang)));
    const text = slotList('basic', lang).map((s) => s.key).join('') + 'äöüÄÖÜßéà„“”‚’…';
    expect(layoutText(newTextLayer(text, f), f).missing).toEqual([]);
    const from = new Map(supplements(f).map((s) => [s.key, s.source]));
    for (const c of 'äöüÜÖ:;COSUVWXZé"') expect(from.get(c), c).toBe('derived');
    for (const c of 'ABK17&') expect(from.get(c), c).toBe('borrowed');
    for (const c of minimum(lang)) expect(from.has(c), c).toBe(false);
  });

  it('passt in Größe und Neigung und verschwindet, sobald man selbst schreibt', () => {
    const small = write(empty(), minimum('de'), 12);
    const f = face(small);
    const x = box(f, 'x').maxY;
    const tall = box(f, 'l').maxY;
    for (const c of 'OSUVWXZABEKM') {
      expect(box(f, c).maxY, c).toBeGreaterThan(x * 1.15);
      expect(box(f, c).maxY, c).toBeLessThan(tall * 1.12);
    }
    expect(box(f, 'ä').maxY).toBeGreaterThan(x * 1.15);
    const [a, b] = f.glyphs.get('I')![0]!.strokes.flat().sort((p, q) => p[1] - q[1]).filter((_, i, l) => i === 0 || i === l.length - 1) as [Point, Point];
    expect(b[0]).toBeGreaterThan(a[0]);
    const own = face(write(small, 'Aä'));
    expect(supplements(own).some((s) => s.key === 'A' || s.key === 'ä')).toBe(false);
    expect(own.glyphs.get('A')![0]!.source).toBe('paper');
    // Ä entsteht jetzt aus dem eigenen A.
    expect(supplements(own).find((s) => s.key === 'Ä')!.source).toBe('derived');
  });

  it('eine leere Schrift bleibt leer', () => expect(face(empty()).glyphs.size).toBe(0));
});

describe('Nur eine Form je Buchstabe', () => {
  /** Mittlerer Abstand zweier Formen ohne Lage und Größe, in Versalhöhen. */
  const differ = (a: Stroke[], b: Stroke[]): number => {
    const norm = (s: Stroke[]): Point[] => {
      const pts = s.flatMap((q) => resample(q, 0.2));
      const [mx, my] = [0, 1].map((d) => pts.reduce((t, p) => t + p[d]!, 0) / pts.length) as Point;
      const k = Math.sqrt(pts.reduce((t, p) => t + (p[0] - mx) ** 2 + (p[1] - my) ** 2, 0) / pts.length);
      return pts.map(([x, y]) => [(x - mx) / k, (y - my) / k]);
    };
    const [p, q] = [norm(a), norm(b)];
    return p.reduce((t, v) => t + Math.min(...q.map((w) => Math.hypot(v[0] - w[0], v[1] - w[1]))), 0) / p.length;
  };

  it('gleiche Buchstaben nebeneinander sind keine Kopien', () => {
    const f = completeFace(faceOf(write(empty(), minimum('de'))), helpers);
    for (let seed = 0; seed < 12; seed++) {
      const t = newTextLayer('nennen kaffeesatz mississippi mutter', f, { seed });
      // Nur die Verformung zählt, nicht Drehung oder Neigung je Zeichen.
      const g = layoutText({ ...t, variation: { ...t.variation, rotation: 0, slant: 0, size: 0 } }, f).glyphs;
      for (const key of 'nesfimt') {
        const same = g.filter((x) => x.key === key);
        same.slice(1).forEach((x, i) => expect(differ(same[i]!.strokes, x.strokes), `${key} ${seed}`).toBeGreaterThan(0.02));
      }
    }
  });

  it('Verformung aus heißt Kopie, und nichts zittert', () => {
    const f = faceOf(write(empty(), minimum('de')));
    const at = (wobble: number) => layoutText(newTextLayer('nn', f, { size: 7, variation: { rotation: 0, size: 0, baseline: 0, spacing: 0, drift: 0, slant: 0, wobble } }), f).glyphs;
    const [a, b] = at(0);
    expect(differ(a!.strokes, b!.strokes)).toBeLessThan(1e-9);
    const turning = (s: Stroke[]): number => s.reduce((t, q) => t + q.slice(2).reduce((u, p, i) => u + Math.abs(Math.sin(Math.atan2(p[1] - q[i + 1]![1], p[0] - q[i + 1]![0]) - Math.atan2(q[i + 1]![1] - q[i]![1], q[i + 1]![0] - q[i]![0]))), 0), 0);
    for (const g of at(0.012)) expect(turning(g.strokes)).toBeLessThan(turning(a!.strokes) * 1.15);
  });
});

describe('Nächster Schritt', () => {
  const run = (lang: Lang): string[] => {
    let f = empty();
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      const s = nextStep(f, lang);
      if (!s) return seen;
      expect(s.seconds).toBeGreaterThan(0);
      expect(s.label.de && s.label.en && s.duration.de && s.duration.en).toBeTruthy();
      if (seen.at(-1) !== s.kind) seen.push(s.kind);
      for (const t of s.tasks)
        if (t.kind === 'sentence') f = { ...f, style: { ...f.style, measured: true } };
        else f = putGlyph(f, t.key, { id: `${t.key}${t.variant}`, advance: 1, strokes: [[[0, 0], [1, 1]]], source: 'screen', position: 'any' }, '');
    }
    throw new Error('kommt nie ans Ende');
  };
  it.each(['de', 'en'] as const)('führt vom Minimum bis ans Ende (%s)', (lang) => {
    const kinds = run(lang);
    expect(kinds[0]).toBe('minimum');
    expect(kinds).toEqual(expect.arrayContaining(['forms', 'glyphs', 'sentences', 'joins']));
  });
  it('nach dem Minimum zuerst die zweite Form des e', () => {
    const f = write(empty(), minimum('de'));
    expect(nextStep(f, 'de')).toMatchObject({ kind: 'forms', label: { de: 'Noch 5 Buchstaben, dann sieht nicht mehr jedes e gleich aus.' } });
    expect(nextStep(f, 'de', 'Alles Gute')).toMatchObject({ kind: 'text', seconds: 6 });
    expect(openTasks(f, 'minimum', 'de', false)).toEqual([]);
  });
});
