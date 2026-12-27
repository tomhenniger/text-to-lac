/** Bilder für die Doku: node tools/pruefstand/pruefblatt-bild.ts <Ordner>. Blatt deutsch und englisch, dazu gelesene eigene Zeilen in Rot. */
import { chromium } from '@playwright/test';
import { scanProof } from '../../src/engine/proof/scan.ts';
import { createProofSheet } from '../../src/engine/proof/sheet.ts';
import { complete, handLines, ownFont, proofPhoto, proofSvg, varied } from '../../tests/support/proof.ts';

const dir = process.argv[2];
if (!dir) throw new Error('Aufruf: pruefblatt-bild.ts <Ordner>');
const pen = { color: '#000000', width: 0.3, kind: 'fine' } as const;
const minimum = await complete(await ownFont('EMSNixish', { minimum: true }), 'EMSNixish');
const face = await complete(await ownFont('EMSNixish'), 'EMSNixish');
const sheet = (f: typeof face, lang: 'de' | 'en') => createProofSheet({ face: f, lang, format: lang === 'de' ? 'A4' : 'Letter', seed: 4711, pen, date: '2026-12-27' });
const de = sheet(face, 'de');
const { lines } = scanProof(proofPhoto(de, handLines(de.plan, varied(face, 0.4, 1, 3), { slantDeg: 7 }, 3)), [de.plan]);
const pictures = { 'pruefblatt-de': proofSvg(sheet(minimum, 'de')), 'pruefblatt-en': proofSvg(sheet(face, 'en')), 'pruefblatt-gelesen': proofSvg(de, [{ strokes: lines.flat(), color: '#d1242f' }]) };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1240 } });
for (const [name, svg] of Object.entries(pictures)) {
  await page.setContent(`<body style="margin:0">${svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="1600"')}`);
  await page.locator('svg').screenshot({ path: `${dir}/${name}.png` });
}
await browser.close();
