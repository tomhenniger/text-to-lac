import { PROBE_TEXTS } from '../../src/engine/align/texts.ts';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { createSampleSheets, sampleArt, sampleLines } from '../../src/engine/template/sheet.ts';
import type { Point } from '../../src/engine/types.ts';
import { photograph, SCANNER } from '../support/synth.ts';
import { fontScript } from '../support/textprobe/scripts.ts';
import { HAND, writePage } from '../support/textprobe/writer.ts';
import { expect, openHarness, test } from './fixtures.ts';

test('Textprobe: Vorlage, Scan, Zuordnung, Eingriff', async ({ page }) => {
  const text = PROBE_TEXTS.de.split('\n')[0]!;
  const sheet = createSampleSheets('de', 'A4')[0]!;
  const down = sampleLines(sheet)[0]! - 20;
  const written = writePage(text, fontScript('EMSTech'), { ...HAND, pitchMm: 9, trouble: 0 }, 11).strokes.map((s) => s.points.map(([x, y]): Point => [x, y + down]));
  const photo = await encodePng(photograph(sampleArt(sheet, 2), [{ strokes: written, ink: { rgb: [28, 36, 96], width: 0.45 } }], SCANNER, 1));
  await openHarness(page);
  const out = await page.evaluate(
    async ([data, text]) => {
      const { hs } = window;
      const { sampling } = hs.client;
      const pdf = await sampling.run('sampleTemplate', { text, lang: 'de', format: 'A4' });
      const gone = await sampling.run('alignEdit', { type: 'refine' }).then(() => '', (e: { code: string }) => e.code);
      const read = await sampling.run('scanSample', { file: new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]) });
      const steps: number[] = [];
      const first = await sampling.run('align', { text, ...hs.sample.joinSamplePages([read]), fonts: hs.align.START_FONTS }, { onProgress: (d) => steps.push(d) });
      const edited = await sampling.run('alignEdit', { type: 'confirm', word: 1, letter: 0 });
      const refined = await sampling.run('alignEdit', { type: 'refine' });
      const letters = first.words.flatMap((w) => w.letters);
      return {
        pdf: String.fromCharCode(...pdf.slice(0, 5)),
        gone,
        steps: steps.length,
        found: letters.filter((l) => l.pieces.length).length / letters.length,
        sure: letters.filter((l) => l.status === 'sure').length,
        edited: edited.words[1]!.letters[0]!.status,
        refined: refined.words[1]!.letters[0]!.status,
      };
    },
    [Buffer.from(photo).toString('base64'), text] as const,
  );
  expect(out).toMatchObject({ pdf: '%PDF-', gone: 'align-gone', edited: 'confirmed', refined: 'confirmed' });
  expect(out.steps).toBeGreaterThan(3);
  expect(out.found).toBeGreaterThan(0.9);
  expect(out.sure).toBeGreaterThan(20);
});
