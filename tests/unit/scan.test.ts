import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blankRgba, type Rgba } from '../../src/engine/imaging/raster.ts';
import { scanPage } from '../../src/engine/scan/index.ts';
import { legacySheet } from '../../src/engine/template/legacy.ts';
import { encodePageId, ID_BITS } from '../../src/engine/template/page-id.ts';
import { createTemplatePdf } from '../../src/engine/template/pdf.ts';
import { createSheets, type Sheet, sheetFromBits } from '../../src/engine/template/sheet.ts';
import { filled, PHONE, request, v1 } from '../support/page.ts';
import { legacyArt, photograph } from '../support/synth.ts';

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

describe('Eigene Vorlage', () => {
  it('liegt aktuell unter /vorlage.pdf (sonst: pnpm vorlage)', () => {
    expect(Buffer.from(createTemplatePdf(request)).equals(readFileSync(new URL('../../public/vorlage.pdf', import.meta.url)))).toBe(true);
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
