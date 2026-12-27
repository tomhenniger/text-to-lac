import { beforeAll, describe, expect, it } from 'vitest';
import { Aligner } from '../../src/engine/align/align.ts';
import { PROBE_TEXTS } from '../../src/engine/align/texts.ts';
import { scanPage } from '../../src/engine/scan/index.ts';
import { joinSamplePages, scanSamplePage } from '../../src/engine/scan/sample.ts';
import { decodePageId, encodePageId } from '../../src/engine/template/page-id.ts';
import { createSamplePdf } from '../../src/engine/template/pdf.ts';
import { createSampleSheets, createSheets, sampleArt, sampleLines, sampleTextArt, sheetArt, sheetFromBits } from '../../src/engine/template/sheet.ts';
import { faceOf } from '../../src/engine/font/face.ts';
import { photograph, SCANNER } from '../support/synth.ts';
import { score } from '../support/textprobe/metric.ts';
import { FLATBED, onPaper, PHONE } from '../support/textprobe/paper.ts';
import { fontScript, toHandFont } from '../support/textprobe/scripts.ts';
import { HAND, writePage } from '../support/textprobe/writer.ts';

const TEXT = PROBE_TEXTS.de.split('\n')[0]!;
const start = ['EMSReadability', 'HersheySans1'].map((n) => faceOf(toHandFont([fontScript(n)], n)));

describe('Linierte Vorlage der Textprobe', () => {
  it.each(['A4', 'Letter'] as const)('steht vollständig in der Seitenkennung (%s)', (format) => {
    const sheets = createSampleSheets('en', format);
    expect(sheets.map((s) => s.page)).toEqual([0, 1]);
    for (const s of sheets) expect(sheetFromBits(encodePageId(s.id!))).toEqual(s);
    expect(decodePageId(encodePageId(sheets[1]!.id!))).toMatchObject({ extent: 'sample', page: 1, format, lang: 'en' });
    const lines = sampleLines(sheets[0]!);
    expect(lines.length).toBeGreaterThan(22);
    expect(Math.max(...lines)).toBeLessThan(sheets[0]!.h - 25);
  });
  it('druckt den ganzen Text auf das Beiblatt', () => {
    for (const lang of ['de', 'en'] as const)
      for (const format of ['A4', 'Letter'] as const) {
        for (const [text, count] of [[PROBE_TEXTS[lang], 1], [Array(4).fill(PROBE_TEXTS[lang]).join('\n'), 3]] as const) {
          const pages = sampleTextArt(text, lang, format);
          expect(pages).toHaveLength(count);
          expect(pages.flatMap((p) => p.texts.slice(1).map((t) => t.text)).join(' ')).toBe(text.replaceAll('\n', ' '));
          expect(Math.max(...pages.flatMap((p) => p.texts.map((t) => t.y)))).toBeLessThan(pages[0]!.h - 14);
        }
      }
    const pdf = new TextDecoder('latin1').decode(createSamplePdf({ text: PROBE_TEXTS.de, lang: 'de', format: 'A4' }));
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(3);
  });
});

describe('Textprobe vom Papier', () => {
  const page = writePage(TEXT, fontScript('EMSTech'), { ...HAND, pitchMm: 9, trouble: 0 }, 11);
  let read: ReturnType<typeof onPaper>[] = [];
  beforeAll(() => {
    read = [FLATBED, PHONE].map((cam) => onPaper(page, 'de', cam, 4));
  }, 90_000);
  it.each([0, 1])('findet die Tinte und ordnet sie zu (%i: 0 Scanner, 1 gewölbtes Foto)', (i) => {
    const r = read[i]!;
    expect(r.kept).toBeGreaterThan(0.96);
    const a = new Aligner({ text: TEXT, strokes: r.page.strokes, start, ...(r.baselines ? { baselines: r.baselines } : {}) });
    expect([...a.run()].at(-1)?.phase).toBe('done');
    const s = score(r.page, a.result());
    expect(s.foundRight / s.written).toBeGreaterThan(0.85);
    expect(s.sureRight / Math.max(1, s.sure)).toBeGreaterThan(0.97);
  }, 60_000);
  it('liest stark gewölbtes Papier', () => {
    expect(onPaper(page, 'de', { ...PHONE, bend: 3.5 }, 4).kept).toBeGreaterThan(0.95);
  }, 60_000);
  it('hängt Seiten in Druckreihenfolge untereinander', () => {
    const sheets = createSampleSheets('de', 'A4');
    const stroke = [[20, 40], [30, 40]] as [number, number][];
    const joined = joinSamplePages([{ sheet: sheets[1]!, strokes: [stroke], baselines: [36] }, { sheet: sheets[0]!, strokes: [stroke], baselines: [36] }]);
    expect(joined.baselines.map((b) => b.y)).toEqual([36, 333]);
    expect(joined.strokes[1]!.points[0]).toEqual([20, 337]);
  });
  it('erklärt vertauschte und leere Seiten', () => {
    const cam = { ...SCANNER, pxPerMm: 6 };
    const lined = photograph(sampleArt(createSampleSheets('de', 'A4')[0]!, 2), [], cam, 1);
    expect(() => scanPage(lined)).toThrow(expect.objectContaining({ code: 'scan-is-sample' }));
    expect(() => scanSamplePage(lined)).toThrow(expect.objectContaining({ code: 'scan-sample-empty' }));
    const boxes = photograph(sheetArt(createSheets({ extent: 'basic', lang: 'de', format: 'A4', positions: false })[0]!, 1), [], cam, 1);
    expect(() => scanSamplePage(boxes)).toThrow(expect.objectContaining({ code: 'scan-not-sample' }));
  }, 60_000);
});
