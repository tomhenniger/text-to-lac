import { describe, expect, it } from 'vitest';
import { blankRgba, type Rgba } from '../../src/engine/imaging/raster.ts';
import { scanPage } from '../../src/engine/scan/index.ts';
import { legacySheet } from '../../src/engine/template/legacy.ts';
import { ID_BITS } from '../../src/engine/template/page-id.ts';
import { createSheets, type Sheet, sheetArt, sheetFromBits, type SheetRequest } from '../../src/engine/template/sheet.ts';
import { encodePageId } from '../../src/engine/template/page-id.ts';
import type { Stroke } from '../../src/engine/types.ts';
import { rngAt } from '../../src/engine/rng.ts';
import { bbox } from '../../src/engine/geometry.ts';
import { loadLegacy } from '../support/legacy.ts';
import { compare } from '../support/metric.ts';
import { type Camera, handwrite, legacyArt, photograph, SCANNER } from '../support/synth.ts';

const v1 = loadLegacy('fonts.js', 'vorlage_layout.js');
const FONT = v1.SL_FONTS.EMSFelix!;
const request: SheetRequest = { extent: 'basic', lang: 'de', format: 'A4', positions: false };
const PHONE: Camera = { ...SCANNER, pxPerMm: 9, rotation: 2, tiltX: 0.05, tiltY: 0.08, blurPx: 0.8, noise: 3, light: [1, 0.85, 0.7, 0.85], paper: [236, 232, 222] };

/** Schreibt Zeichen für Zeichen in ein Kästchen, auf dessen Breite gequetscht. */
function write(text: string, cap: number, room: number, seed: number): Stroke[] {
  let x = 0;
  const out: Stroke[] = [];
  [...text].forEach((ch, i) => {
    const g = handwrite(FONT, ch, cap, rngAt(seed, i));
    if (g) out.push(...g.strokes.map((s) => s.map(([a, b]): [number, number] => [a + x, b])));
    x += g?.advance ?? cap * 0.5;
  });
  const b = bbox(out);
  if (!b) return out;
  const k = Math.min(1, room / (b.maxX - b.minX));
  return out.map((s) => s.map(([a, y]) => [(a - b.minX) * k, y * k]));
}

function filled(sheet: Sheet, cam: Partial<Camera>, skip: (i: number) => boolean = () => false): { image: Rgba; truth: (Stroke[] | null)[] } {
  const truth = sheet.cells.map((c, i) => {
    if (skip(i)) return null;
    const strokes = write(c.key, 5, c.w - c.inkX - 2.5, i);
    return strokes.length ? strokes.map((s) => s.map(([x, y]): [number, number] => [x + c.inkX + 1.2, y + c.baseY])) : null;
  });
  const strokes = truth.flatMap((t, i) => (t ?? []).map((s) => s.map(([x, y]): [number, number] => [x + sheet.cells[i]!.x, y + sheet.cells[i]!.y])));
  return { truth, image: photograph(sheetArt(sheet, 1), [{ strokes, ink: { rgb: [40, 45, 90], width: 0.45 } }], { ...PHONE, ...cam }, 5, v1.SL_FONTS.HersheySans1) };
}

describe('Seitenkennung', () => {
  it('beschreibt jede Seite vollständig', () => {
    for (const extent of ['basic', 'detailed'] as const)
      for (const format of ['A4', 'Letter'] as const)
        for (const lang of ['de', 'en'] as const) {
          const sheets = createSheets({ extent, format, lang, positions: true });
          for (const s of sheets) expect(sheetFromBits(encodePageId(s.id!))).toEqual(s);
          if (extent === 'basic') expect(sheets).toHaveLength(1);
        }
  });
  it('erkennt Lesefehler an der Prüfsumme', () => {
    const bits = encodePageId(createSheets(request)[0]!.id!);
    expect(bits).toHaveLength(ID_BITS);
    for (let i = 0; i < bits.length; i++) expect(sheetFromBits(bits.map((b, k) => (k === i ? !b : b)))).toBeNull();
  });
  it('lässt schon Erfasstes weg', () => {
    const all = createSheets({ ...request, extent: 'detailed' });
    const rest = createSheets({ ...request, extent: 'detailed', have: new Map([['a', 2], ['b', 4]]) });
    const count = (s: Sheet[], key: string): number => s.flatMap((x) => x.cells).filter((c) => c.key === key).length;
    expect([count(all, 'a'), count(rest, 'a'), count(rest, 'b')]).toEqual([4, 2, 0]);
  });
});

describe('v1-Vorlage', () => {
  it('entspricht vorlage_layout.json', () => {
    const cells = [0, 1, 2].flatMap((p) => legacySheet(p).cells.map((c) => ({ page: p, char: c.key, variant: c.variant, x: c.x, y: c.y, w: c.w, h: c.h, x0: c.inkX, cap_y: c.capY, xh_y: c.xHeightY, base_y: c.baseY, desc_y: c.descY })));
    expect(cells).toEqual(JSON.parse(JSON.stringify(v1.VORLAGE_LAYOUT.cells)));
  });
  it.each([1, 2])('wird weiter gelesen, Seite %i', (page) => {
    const r = scanPage(photograph(legacyArt(v1.VORLAGE_LAYOUT, page), [], { ...PHONE, pxPerMm: 7 }, 1));
    expect([r.sheet.template, r.sheet.page]).toEqual(['v1', page]);
    expect(r.cells.every((c) => c.issues[0] === 'empty')).toBe(true);
  });
});

describe('Einlesen der eigenen Vorlage', () => {
  it.each([0, 90, 180, 270])('findet alle Zeichen bei %i° Drehung', (rotation) => {
    const sheet = createSheets(request)[0]!;
    const { image, truth } = filled(sheet, { rotation: rotation + 1.5 }, (i) => i % 9 === 8);
    const r = scanPage(image);
    expect(r.sheet).toEqual(sheet);
    const errors = r.cells.flatMap((c, i) => {
      expect(c.glyph === null, c.cell.key).toBe(truth[i] === null);
      return truth[i] ? [compare(truth[i]!, c.strokes, false).mean] : [];
    });
    expect(errors.reduce((a, b) => a + b, 0) / errors.length).toBeLessThan(0.05);
  });

  it('liest Sätze, Verbindungen und Wörter der detaillierten Vorlage (Letter)', () => {
    const sheets = createSheets({ ...request, extent: 'detailed', format: 'Letter' });
    const sheet = sheets.find((s) => s.cells.some((c) => c.kind === 'sentence'))!;
    const { image, truth } = filled(sheet, {});
    const r = scanPage(image);
    expect(r.sheet).toEqual(sheet);
    const sentences = r.cells.filter((c) => c.cell.kind === 'sentence');
    expect(sentences).toHaveLength(3);
    for (const s of sentences) {
      expect(s.glyph).toBeNull();
      expect(compare(truth[r.cells.indexOf(s)]!, s.strokes, false).mean).toBeLessThan(0.05);
    }
  });

  it('sagt, was nicht stimmt', () => {
    const image = filled(createSheets(request)[0]!, { pxPerMm: 6, rotation: 0, tiltX: 0, tiltY: 0, bend: 0 }).image;
    const cover = (x: number, y: number): Rgba => {
      const img = { ...image, data: image.data.slice() };
      for (let j = Math.floor(y * img.h); j < (y + 0.12) * img.h; j++) img.data.fill(220, (j * img.w + Math.floor(x * img.w)) * 4, (j * img.w + Math.floor((x + 0.16) * img.w)) * 4);
      return img;
    };
    expect(() => scanPage(cover(0.84, 0.88))).toThrow('Ecke unten rechts fehlt');
    expect(() => scanPage(cover(0, 0.88))).toThrow('Ecke unten links fehlt');
    expect(() => scanPage(cover(0.84, 0))).toThrow('Ecke oben rechts fehlt');
    expect(() => scanPage(blankRgba(1200, 1600))).toThrow('Eckquadrate');
    expect(() => scanPage(blankRgba(1200, 1600, [10, 10, 10]))).toThrow('zu dunkel');
    expect(() => scanPage(blankRgba(400, 600))).toThrow('zu klein');
    expect(() => scanPage(filled(createSheets(request)[0]!, { pxPerMm: 6, blurPx: 6 }).image)).toThrow('unscharf');
  });
});
