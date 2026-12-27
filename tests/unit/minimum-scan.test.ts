import { describe, expect, it } from 'vitest';
import { mergeScan, newFont } from '../../src/engine/font/build.ts';
import { scanPage } from '../../src/engine/scan/index.ts';
import { slotList } from '../../src/engine/template/charset.ts';
import { createSheets } from '../../src/engine/template/sheet.ts';
import type { HandFont } from '../../src/engine/types.ts';
import { filled } from '../support/page.ts';

const empty = (): HandFont => newFont('f', 'f', 'basic', '');

describe('Halb ausgefüllte Vorlage', () => {
  it.each([['de', 'A4'], ['en', 'Letter']] as const)('nur das Minimum ausgefüllt: keine erfundenen Zeichen (%s, %s)', (lang, format) => {
    const sheet = createSheets({ extent: 'basic', lang, format, positions: false })[0]!;
    const n = slotList('minimum', lang).length;
    // Dazu eine Lücke im Minimum und ein einzelnes Zeichen darunter.
    const skip = (i: number): boolean => i === 7 || (i >= n && i !== n + 20);
    const r = scanPage(filled(sheet, { rotation: 1 }, skip).image);
    expect(r.sheet).toEqual(sheet);
    r.cells.forEach((c, i) => expect(c.glyph === null, `${c.cell.key} ${i}`).toBe(skip(i)));
    const merged = mergeScan(empty(), [r], '');
    expect(merged.added).toBe(n);
    expect(merged.empty).toHaveLength(sheet.cells.length - n);
  });

  it('leeres Blatt: kein Fehler, kein Zeichen', () => {
    const sheet = createSheets({ extent: 'basic', lang: 'de', format: 'A4', positions: false })[0]!;
    expect(mergeScan(empty(), [scanPage(filled(sheet, {}, () => true).image)], '').added).toBe(0);
  });
});
