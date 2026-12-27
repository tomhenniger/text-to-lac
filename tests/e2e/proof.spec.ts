import { encodePng } from '../../src/engine/imaging/png.ts';
import { createProofSheet } from '../../src/engine/proof/sheet.ts';
import { complete, handLines, ownFont, proofPhoto } from '../support/proof.ts';
import { expect, openHarness, test } from './fixtures.ts';

test('Prüfblatt: erzeugen, Foto auswerten, übernehmen, raten', async ({ page }) => {
  const font = await ownFont('EMSNixish');
  const request = { lang: 'en', format: 'Letter', seed: 12, pen: { color: '#000000', width: 0.3, kind: 'fine' }, date: '2026-12-27' } as const;
  const face = await complete(font);
  const sheet = createProofSheet({ ...request, pen: { ...request.pen }, face });
  const photo = await encodePng(proofPhoto(sheet, handLines(sheet.plan, face, { slantDeg: 8 }, 2)));
  await openHarness(page);
  const out = await page.evaluate(
    async ([data, font, request]) => {
      const { hs } = window;
      const { sampling } = hs.client;
      const gone = await sampling.run('proofSheet', { ...request, fontId: 'gibt-es-nicht' }).then(() => '', (e: { code: string }) => e.code);
      await hs.db.write({ fonts: [font] });
      const { plan, doc } = await sampling.run('proofSheet', { ...request, fontId: font.id });
      const file = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
      const read = (): Promise<{ review: ReturnType<typeof hs.review.reviewLines> }> => sampling.run('proofReview', { file, plans: [plan], fonts: hs.align.START_FONTS });
      const { review } = await read();
      const picked = review.changes.filter((c) => c.suggested).map((c) => c.kind);
      await hs.db.write({ fonts: [hs.review.applyReview(font, review, { changes: picked, glyphs: [] }, '2026-12-27T12:00:00.000Z')] });
      const again = (await read()).review;
      const own = await hs.fonts.loadFont(font.id);
      return { gone, stamp: plan.stamp, title: doc.name, lines: review.lines.map((l) => l.status), picked, again: again.changes.filter((c) => c.suggested).map((c) => c.kind), rounds: hs.guess.pickGuesses(review.words, own!, 1).length };
    },
    [Buffer.from(photo).toString('base64'), font, { ...request, pen: { ...request.pen } }] as const,
  );
  expect(out).toMatchObject({ gone: 'font-missing', stamp: sheet.plan.stamp, title: 'Test sheet', lines: ['scored', 'scored', 'scored'], again: [] });
  expect(out.picked).toContain('slant');
  expect(out.rounds).toBeGreaterThan(3);
});
