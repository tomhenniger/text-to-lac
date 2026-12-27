import { describe, expect, it } from 'vitest';
import { scanPage } from '../../src/engine/scan/index.ts';
import { createSheets } from '../../src/engine/template/sheet.ts';
import { compare } from '../support/metric.ts';
import { filled, request } from '../support/page.ts';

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

  it.each([3.5, -2.5])('liest stark gewölbtes Papier (%f mm)', (bend) => {
    const sheet = createSheets(request)[0]!;
    const { image, truth } = filled(sheet, { bend });
    const r = scanPage(image);
    expect(r.sheet).toEqual(sheet);
    const found = r.cells.filter((c, i) => c.glyph && truth[i]);
    expect(found.length).toBe(truth.filter(Boolean).length);
    const errors = found.map((c) => compare(truth[r.cells.indexOf(c)]!, c.strokes, false).mean);
    expect(errors.reduce((a, b) => a + b, 0) / errors.length).toBeLessThan(0.1);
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
});
