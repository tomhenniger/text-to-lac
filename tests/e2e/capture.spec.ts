import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { createSheets } from '../../src/engine/template/sheet.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { newFont, putGlyph } from '../../src/engine/font/build.ts';
import { MM } from '../../src/features/capture/lines.ts';
import { SHORT_TEXTS } from '../../src/engine/align/texts.ts';
import { screenLines } from '../support/screen-sample.ts';
import { createProofSheet } from '../../src/engine/proof/sheet.ts';
import { complete, handLines, ownFont, proofPhoto } from '../support/proof.ts';
import { filled, request } from '../support/page.ts';
import { APP, expect, test } from './fixtures.ts';
import { still } from './helpers.ts';
import { tabThrough } from './keyboard.ts';
import { handOf, writeAt, writeCells } from './pen.ts';

const MINIMUM = [...'abcdefghijklmnopqrstuvwxyzß.,!?'];
type Settings = Partial<{ mode: 'simple' | 'pro'; theme: 'hell' | 'dunkel'; lang: 'de' | 'en'; writingLang: 'de' | 'en' }>;

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const open = async (page: Page, query: string, settings: Settings = {}): Promise<void> => {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify(settings));
  await page.goto(`${APP}/app/${query}`);
  await expect(page.locator('.ui-screen[data-state="in"] h1')).toBeVisible();
};
const axe = async (page: Page): Promise<void> => {
  const theme = await page.locator('html').getAttribute('data-theme');
  // Beide Themen je Ansicht; das Thema hängt nur an diesem Attribut.
  for (const now of theme === 'dunkel' ? ['hell', 'dunkel'] : ['dunkel', 'hell']) {
    await page.locator('html').evaluate((el, v) => el.setAttribute('data-theme', v), now);
    await still(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${now}, ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
  await tabThrough(page);
};

test('Beispiele folgen der Schriftsprache, nicht der Sprache der Oberfläche', async ({ page }) => {
  await open(page, '?ansicht=erfassen', { lang: 'en', writingLang: 'de' });
  const ladder = page.getByRole('radiogroup', { name: 'Amount' });
  await expect(ladder).toContainText('a to z, ß and four');
  await expect(ladder).toContainText('plus ch, sch, ei, short words');
  await expect(page.getByRole('img', { name: /^Hanna mag Kaffee: how the pen writes/ })).toHaveCount(4);
  const own = page.getByRole('textbox', { name: 'Your text' });
  await expect(own).toHaveValue('Alles Gute, Oma!');
  await page.getByRole('button', { name: /^Language of your texts/ }).click();
  await page.getByRole('menuitemradio', { name: 'English' }).click();
  await expect(ladder).toContainText('plus th, ing, ea, short words');
  await expect(page.getByRole('img', { name: /^Hannah likes tea: how the pen writes/ })).toHaveCount(4);
  await expect(own).toHaveValue('Happy birthday, Gran!');
});

test('Am Bildschirm schreiben: speichert von selbst, Widerrufen, neu laden, weiter', async ({ page }) => {
  await open(page, '?ansicht=erfassen');
  await page.getByRole('radio', { name: 'Bildschirm' }).click();
  await page.getByRole('button', { name: 'Losschreiben' }).click();
  await expect(page.getByText('0 von 31')).toBeVisible();
  await writeCells(page, ['a', 'b', 'c']);
  await expect(page.getByText('3 von 31')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('2 von 31')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.getByText('3 von 31')).toBeVisible();
  await expect(page).toHaveURL(/font=/);
  // Mitten im Schreiben weg: Der Stand steckt in der Schrift.
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByText('3 von 31')).toBeVisible();
  await writeCells(page, MINIMUM.slice(3));
  await expect(page.getByText('31 von 31')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Weiterschreiben' })).toBeVisible();
  await page.getByRole('button', { name: 'Fertig, ansehen' }).click();
  await expect(page).toHaveURL(/schritt=pruefen/);
});

test('Schreiben fühlt sich sofort an: gezeichnet wird im selben Ereignis', async ({ page }, info) => {
  await open(page, '?ansicht=erfassen&schritt=schreiben');
  const box = (await page.getByRole('list', { name: 'Übungsblatt' }).boundingBox())!;
  await page.evaluate(() => {
    const w = window as unknown as { late: { handled: number; frame: number }[]; inked: number };
    Object.assign(w, { late: [], inked: 0 });
    const canvas = document.querySelector<HTMLCanvasElement>('.cap-sheet canvas')!;
    const proto = CanvasRenderingContext2D.prototype;
    const { lineTo } = proto;
    proto.lineTo = function (this: CanvasRenderingContext2D, x: number, y: number) {
      if (this.canvas === canvas) w.inked++;
      lineTo.call(this, x, y);
    };
    let begun = 0;
    addEventListener('pointermove', () => void (begun = performance.now()), true);
    addEventListener('pointermove', (e) => {
      if (!e.buttons) return;
      const handled = performance.now() - begun;
      requestAnimationFrame(() => w.late.push({ handled, frame: performance.now() - e.timeStamp }));
    });
  });
  await page.mouse.move(box.x + 30, box.y + 80);
  await page.mouse.down();
  for (let i = 0; i < 240; i++) {
    await page.mouse.move(box.x + 30 + (i % 60), box.y + 80 + Math.sin(i / 5) * 20);
    if (i % 4 === 0) await page.waitForTimeout(4);
  }
  await page.mouse.up();
  const { late, inked } = await page.evaluate(() => {
    const { late, inked } = window as unknown as { late: { handled: number; frame: number }[]; inked: number };
    return { late, inked };
  });
  const at = (k: 'handled' | 'frame', q: number): number => late.map((l) => l[k]).sort((a, b) => a - b)[Math.floor(q * (late.length - 1))]!;
  const text = `${info.project.name}: ${late.length} Ereignisse, Zeichnen dauert ${at('handled', 0.5).toFixed(1)} ms (95 % ${at('handled', 0.95).toFixed(1)}), auf dem Bild nach ${at('frame', 0.5).toFixed(1)} ms (95 % ${at('frame', 0.95).toFixed(1)})`;
  info.annotations.push({ type: 'Verzögerung', description: text });
  console.log(text);
  expect(inked).toBeGreaterThan(150);
  // Das Zeichnen selbst darf nichts kosten; bis zum Bild vergeht höchstens eins, das der Browser ohnehin abwartet.
  expect(at('handled', 0.95)).toBeLessThan(4);
  expect(at('frame', 0.5)).toBeLessThan(34);
});

for (const theme of ['hell', 'dunkel'] as const)
  for (const lang of ['de', 'en'] as const)
    test(`Auswahl und Übungsblatt ohne ernste Befunde von axe, ${theme}, ${lang}`, async ({ page }) => {
      await open(page, '?ansicht=erfassen', { theme, lang, writingLang: lang });
      await axe(page);
      await open(page, '?ansicht=erfassen&schritt=schreiben');
      await writeCells(page, ['a']);
      await axe(page);
    });

const sheets = createSheets({ ...request, extent: 'detailed' });
const photoOf = async (page: number, cover?: [number, number]): Promise<Buffer> => {
  const { image } = filled(sheets[page]!, { pxPerMm: 8 });
  // Eine Ecke wird vom Daumen verdeckt.
  if (cover) for (let y = 0; y < image.h * 0.12; y++) for (let x = 0; x < image.w * 0.16; x++) image.data.set([176, 140, 120, 255], 4 * ((cover[1] ? image.h - 1 - y : y) * image.w + (cover[0] ? image.w - 1 - x : x)));
  return Buffer.from(await encodePng(image));
};

test('Papier: Fotos bleiben im Browser, fehlende Ecke erklärt, dann prüfen, sichern und verwalten', async ({ page }, info) => {
  test.setTimeout(120_000);
  const foreign: string[] = [];
  page.on('request', (r) => {
    const { protocol, origin } = new URL(r.url());
    if (protocol.startsWith('http') && (origin !== new URL(APP).origin || r.method() !== 'GET')) foreign.push(`${r.method()} ${r.url()}`);
  });
  await open(page, '?ansicht=erfassen&schritt=papier');
  await axe(page);
  const pick = async (button: string, files: { name: string; mimeType: string; buffer: Buffer }[]): Promise<void> => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: button }).click();
    await (await chooser).setFiles(files);
  };
  const png = (name: string, buffer: Buffer) => ({ name, mimeType: 'image/png', buffer });
  await pick('auswählen', [png('eins.png', await photoOf(0)), png('zwei.png', await photoOf(1, [1, 0]))]);
  await expect(page.getByRole('status').filter({ hasText: '1 von 2 Blättern fertig' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Die Ecke oben rechts ist nicht mit auf dem Foto' })).toBeVisible({ timeout: 60_000 });
  await axe(page);
  await pick('Neues Foto wählen', [png('zwei-neu.png', await photoOf(1))]);
  await expect(page.getByText('2 von 2 Blättern fertig')).toBeVisible({ timeout: 60_000 });
  expect(foreign).toEqual([]);
  await page.getByRole('button', { name: 'Weiter zum Prüfen' }).click();
  await expect(page).toHaveURL(/schritt=pruefen/);
  await expect(page.locator('.ui-screen[data-state="in"] h1')).toHaveText(/Zeichen solltest du dir ansehen|fertig zum Schreiben|bis zum Minimum/);
  await axe(page);
  await page.screenshot({ path: info.outputPath('pruefen.png') });

  // Ein Zeichen neu schreiben, widerrufen, benennen.
  await page.getByRole('button', { name: /^g, \d+ Formen|^g, eine Form/ }).click();
  await page.getByRole('button', { name: 'Neu schreiben' }).click();
  const pad = (await page.getByRole('img', { name: 'Schreibfläche für g' }).boundingBox())!;
  await writeAt(page, await handOf('g'), [pad.x + pad.width * 0.4, pad.y + pad.height * 0.64], (pad.height * 0.4) / 700);
  await axe(page);
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(page.getByRole('button', { name: 'Widerrufen' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Handschrift sichern' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Alltagsschrift');
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Als Datei laden' }).click();
  const saved = readFileSync(await (await file).path());
  const data = JSON.parse(saved.toString('utf8')) as { name: string };
  expect(JSON.stringify(data)).toContain('Alltagsschrift');
  await page.getByRole('button', { name: 'Damit schreiben' }).click();
  await expect(page).toHaveURL(/ansicht=text/);
  await expect(page.locator('.ui-screen[data-state="in"] textarea').first()).toBeVisible();

  // Erst wenn alles geladen ist: Ein abgebrochener Import wäre ein Konsolenfehler.
  await page.waitForLoadState('networkidle');
  // In der Verwaltung: löschen und zurückholen.
  await open(page, '?ansicht=erfassen&schritt=schriften');
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Alltagsschrift');
  await axe(page);
  await page.getByRole('button', { name: 'Mehr zu „Alltagsschrift“' }).click();
  await page.getByRole('menuitem', { name: 'Löschen' }).click();
  await page.getByRole('button', { name: 'Wiederherstellen' }).click();
  await expect(page.getByRole('button', { name: 'Mehr zu „Alltagsschrift“' })).toBeVisible();

  // Die gesicherte Datei kommt vollständig zurück.
  await page.getByRole('button', { name: 'Mehr zu „Alltagsschrift“' }).click();
  await page.getByRole('menuitem', { name: 'Löschen' }).click();
  await expect(page.getByText(/^Hier stehen deine Handschriften/)).toBeVisible();
  await pick('Aus Datei laden', [{ name: 'hand.json', mimeType: 'application/json', buffer: saved }]);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Alltagsschrift');
});

test('Textprobe: kurzer Text, mittendrin neu laden, zuordnen, Grenze ziehen, übernehmen', async ({ page }) => {
  test.setTimeout(150_000);
  // Eine Schrift mit dem Minimum, wie sie nach dem ersten Blatt dasteht.
  const hand = (await loadBuiltinFont('EMSTech'))!;
  let font = newFont('hand', 'Meine Hand', 'basic', '2026-01-01T00:00:00.000Z');
  for (const key of MINIMUM) if (hand.glyphs.get(key)) font = putGlyph(font, key, { ...hand.glyphs.get(key)![0]!, id: `m${key}`, source: 'screen' }, font.updatedAt);
  await open(page, '?ansicht=erfassen&schritt=schriften');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Aus Datei laden' }).click();
  await (await chooser).setFiles([{ name: 'hand.handschrift.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(font)) }]);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Meine Hand');

  // Erst wenn die Probe steht, ist der Worker geladen. WebKit meldet einen abgebrochenen Ladevorgang als Fehler.
  await expect(page.locator('.cap-fonts .cap-proof path').first()).toBeVisible();
  await page.goto(`${APP}/app/?ansicht=erfassen&schritt=wahl&font=hand&umfang=sample`);
  await expect(page.getByText(/reichen ein paar Zeilen/)).toBeVisible();
  await expect(page.getByText(/Der Text hat 19\d Zeichen/)).toBeVisible();
  await axe(page);
  await page.getByRole('radio', { name: 'Bildschirm' }).click();
  await page.getByRole('button', { name: 'Losschreiben' }).click();
  await expect(page.getByRole('heading', { name: /Textprobe Seite 1 von 1/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fertig, zuordnen' })).toBeDisabled();

  const sheet = page.locator('.cap-rules ol');
  const { x, y, width } = (await sheet.boundingBox())!;
  const { lines, strokes } = screenLines(SHORT_TEXTS.de, Math.round(width));
  expect(await page.locator('.cap-rules li').count()).toBe(lines.length);
  const write = async (part: typeof strokes): Promise<void> => {
    for (const s of part) await writeAt(page, [s.map(([a, b]) => [a, -b])], [x, y], 1 / MM, 0.08);
  };
  await write(strokes.slice(0, 40));
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('button', { name: 'Wiederholen' })).toBeEnabled();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.getByRole('button', { name: 'Wiederholen' })).toBeDisabled();
  await axe(page);
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Widerrufen' })).toBeEnabled();
  await write(strokes.slice(40));
  await page.getByRole('button', { name: 'Fertig, zuordnen' }).click();

  const head = page.locator('.cap-asking h1');
  await expect(head).toBeVisible({ timeout: 60_000 });
  if (/angesehen/.test((await head.textContent())!)) await page.getByRole('button', { name: 'Weitere Wörter ansehen' }).click();
  await expect(head).toHaveText(/Noch \d+ W/);
  await axe(page);

  // Mit der Maus ziehen, dann mit den Pfeiltasten; Widerrufen nimmt beides zurück.
  const grip = page.getByRole('slider', { name: (await page.getByRole('slider').first().getAttribute('aria-label'))! }).first();
  const value = (): Promise<number> => grip.getAttribute('aria-valuenow').then(Number);
  const before = await value();
  const box = (await grip.locator('.cap-knob').boundingBox())!;
  // Fast bis zur nächsten Grenze: Sie springt von Tinte zu Tinte, ein kleiner Zug kann an derselben Stelle enden.
  const far = (await page.getByRole('slider').nth(1).locator('.cap-knob').boundingBox())!.x - 6;
  await page.mouse.move(box.x + 9, box.y + 17);
  await page.mouse.down();
  await page.mouse.move(far, box.y + 17, { steps: 5 });
  await page.mouse.up();
  await expect.poll(value).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect.poll(value).toBe(before);
  await grip.focus();
  await expect(async () => {
    await page.keyboard.press('Shift+ArrowRight');
    expect(await value()).toBeGreaterThan(before);
  }).toPass({ timeout: 8000 });

  // Der Stand steckt im Browser: Nach dem Neuladen ist die Grenze noch dort.
  await page.getByRole('button', { name: /^Passt so/ }).click();
  await page.reload();
  await expect(head).toBeVisible({ timeout: 60_000 });
  const enough = page.getByRole('button', { name: 'Ohne die restlichen Wörter fertigstellen' });
  if (await enough.isVisible()) await enough.click();
  else if (!/angesehen/.test((await head.textContent())!)) await page.getByRole('button', { name: 'Dieses Wort auslassen' }).click();
  await expect(head).toHaveText('Alles angesehen');
  await axe(page);
  await page.getByRole('button', { name: 'In die Schrift übernehmen' }).click();
  await expect(page).toHaveURL(/schritt=pruefen&?.*font=hand|font=hand.*schritt=pruefen/);
  await expect(page.getByRole('button', { name: /^e, \d+ Formen/ })).toBeVisible();
  await page.goto(`${APP}/app/?ansicht=erfassen&schritt=zuordnen&quelle=screen`);
  await expect(page.getByText(/Hier liegt keine Textprobe/)).toBeVisible();
});

test('Prüfblatt: ausgeben, Foto auswerten, übernehmen, widerrufen, raten', async ({ page }) => {
  test.setTimeout(120_000);
  const all = await ownFont('EMSNixish');
  // Leerzeichen sind keine Kästchen; eine Schriftdatei nimmt sie nicht an.
  const font = { ...all, glyphs: all.glyphs.filter((g) => /^[\p{L}\p{N}\p{P}\p{S}]+$/u.test(g.key)) };
  await open(page, '?ansicht=erfassen&schritt=schriften');
  const loads = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Aus Datei laden' }).click();
  await (await loads).setFiles([{ name: 'hand.handschrift.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(font)) }]);
  await page.getByRole('button', { name: 'Mehr zu „Meine Handschrift“' }).click();
  await page.getByRole('menuitem', { name: 'Prüfblatt' }).click();
  await expect(page.getByRole('heading', { name: 'Wie gut trifft der Stift deine Schrift?' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Vorschau des Prüfblatts' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Ausgefülltes Blatt einlesen' })).toBeDisabled();
  await axe(page);
  await page.getByRole('button', { name: 'Für Bambu Suite ausgeben' }).click();
  await expect(page).toHaveURL(/ansicht=export/);

  // Dasselbe Blatt, von Hand ausgefüllt und fotografiert.
  const day = await page.evaluate(() => [new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()].map((v) => String(v).padStart(2, '0')).join('-'));
  const face = await complete(font);
  const made = createProofSheet({ face, lang: 'de', format: 'A4', seed: 4711, pen: { color: '#000000', width: 0.3, kind: 'fine' }, date: day });
  const photo = Buffer.from(await encodePng(proofPhoto(made, handLines(made.plan, face, { slantDeg: 8 }, 2))));
  await page.goBack();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ausgefülltes Blatt einlesen' }).click();
  await (await chooser).setFiles([{ name: 'blatt.png', mimeType: 'image/png', buffer: photo }]);
  await expect(page.getByRole('heading', { name: 'Das ist anders' })).toBeVisible({ timeout: 60_000 });
  const slant = page.getByRole('switch', { name: /neigt sich stärker nach rechts/ });
  await expect(slant).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText(/\d %.*Ähnlich|Note/)).toHaveCount(0);
  await axe(page);
  const apply = page.getByRole('button', { name: 'Übernehmen' });
  for (const s of await page.getByRole('switch', { checked: true }).all()) await s.click();
  await expect(apply).toBeDisabled();
  await slant.click();
  await apply.click();
  await expect(page.getByText('Deine Schrift ist angepasst.')).toBeVisible();
  await expect(slant).toBeDisabled();
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(apply).toBeEnabled();

  await page.getByRole('radio', { name: 'Ratespiel' }).click();
  await expect(page.getByText(/^Wort 1 von \d$/)).toBeVisible();
  await axe(page);
  const rounds = Number((await page.getByText(/^Wort 1 von \d$/).textContent())!.at(-1));
  for (let i = 1; i <= rounds; i++) {
    await page.getByRole('button', { name: /, erste Karte$/ }).press('Enter');
    await expect(page.getByText(/Stimmt, das ist deins\.|Das war der Stift\.|Du hast \d von/)).toBeVisible();
    if (i < rounds) await page.getByRole('button', { name: 'Nächstes Wort' }).click();
  }
  await expect(page.getByText(new RegExp(`Du hast \\d von ${rounds} erkannt`))).toBeVisible();
  await page.getByRole('button', { name: 'Noch einmal' }).click();
  await expect(page.getByText(/^Wort 1 von \d$/)).toBeVisible();
});
