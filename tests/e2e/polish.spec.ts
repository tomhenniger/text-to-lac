import type { Locator, Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { ownFont } from '../support/proof.ts';
import { photographPlate } from '../support/plate.ts';
import { SCENES } from '../support/plate-scenes.ts';
import { APP, expect, test } from './fixtures.ts';
import { accessible, open, openBrief, settled } from './helpers.ts';

/** Was man nur sieht: Es passt hinein, steht in einer Zeile und ist nicht gestaucht. */

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const box = async (l: Locator) => (await l.boundingBox())!;
const inside = (page: Page, l: Locator): Promise<void> =>
  expect(async () => {
    const [b, v] = [await box(l), page.viewportSize()!];
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(v.width + 0.5);
  }).toPass({ timeout: 5000 });
const over = (l: Locator): Promise<number> => l.evaluate((e) => e.scrollHeight - e.clientHeight);

test('Pro: Eigenschaften bekommen den Platz, den wenige Ebenen übrig lassen', async ({ page }, info) => {
  await open(page, { mode: 'pro' });
  await page.keyboard.press('u');
  await page.getByRole('button', { name: 'Höhenlinien' }).click();
  await page.getByRole('button', { name: 'QR-Code' }).click();
  await expect(page.getByRole('treegrid').getByRole('row')).toHaveCount(1);
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('pro.png') });
  const [layers, rows] = [page.locator('[data-dock="middle"] > .ui-panel-body'), page.getByRole('treegrid')];
  // Nur so hoch wie nötig, solange darüber gescrollt werden muss.
  if ((await over(page.locator('[data-dock="top"] > .ui-panel-body'))) > 0) expect((await box(layers)).height).toBeLessThan((await box(rows)).height + 8);
});

test('Pro auf dem iPad quer: Der leere Ebenen-Bereich zeigt seinen Knopf ganz', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, locale: 'de-DE' });
  const page = await context.newPage();
  await open(page, { mode: 'pro' });
  await expect(page.getByRole('button', { name: 'Datei öffnen' })).toBeVisible();
  // Nur WebKit und Chromium mit Berührung melden einen groben Zeiger.
  expect(await over(page.locator('[data-dock="middle"] > .ui-panel-body'))).toBeLessThanOrEqual(0);
  await context.close();
});

for (const lang of ['de', 'en'] as const)
  test(`Pro auf dem iPad hochkant: Das Suchfeld ist lesbar, ${lang}`, async ({ browser }, info) => {
    const context = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, locale: 'de-DE' });
    const page = await context.newPage();
    await open(page, { mode: 'pro', lang });
    const find = page.locator('.ui-find');
    await page.screenshot({ path: info.outputPath('hoch.png') });
    expect((await box(find)).width).toBeGreaterThan(110);
    expect(await find.locator('span').evaluate((e) => e.getBoundingClientRect().width > 60 && getComputedStyle(e).clipPath === 'none')).toBe(true);
    const menus = await box(page.getByRole('menubar'));
    expect(menus.x + menus.width).toBeLessThanOrEqual((await box(find)).x);
    await inside(page, page.getByRole('button', { name: /^(Exportieren|Export)$/ }));
    await context.close();
  });

const font = async (minimum: boolean) => {
  const all = await ownFont('EMSNixish', { minimum });
  return { ...all, glyphs: all.glyphs.filter((g) => /^[\p{L}\p{N}\p{P}\p{S}]+$/u.test(g.key)) };
};
for (const lang of ['de', 'en'] as const)
  test(`Prüfen passt auf 1440 × 900, die Knöpfe stehen in einer Zeile, ${lang}`, async ({ page }, info) => {
    await open(page, { lang, writingLang: lang }, '?ansicht=erfassen&schritt=schriften');
    const loads = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /Aus Datei laden|Load from file/ }).click();
    await (await loads).setFiles([{ name: 'hand.handschrift.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(await font(true))) }]);
    await page.getByRole('button', { name: /Meine Handschrift/ }).first().waitFor();
    await page.getByRole('button', { name: /^(Ansehen und ergänzen|Review and extend)$/ }).click();
    const detail = page.locator('.cap-detail');
    await expect(detail.locator('.cap-further')).toBeVisible();
    await expect(detail.locator('.cap-try path').first()).toBeAttached();
    await page.waitForTimeout(400);
    await page.screenshot({ path: info.outputPath('pruefen.png') });
    expect(await over(detail)).toBeLessThanOrEqual(0);
    const tops = await detail.locator('.cap-pair > button').evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(tops.length).toBe(3);
    expect(new Set(tops).size).toBe(1);
  });

for (const lang of ['de', 'en'] as const)
  test(`Platte: Kein Knopf steht allein in einer zweiten Zeile, ${lang}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    await open(page, { lang }, '?ansicht=platte');
    const buffer = Buffer.from(await encodePng(photographPlate(SCENES.find((s) => s.id === 'gedreht')!.shot).image));
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.ui-photo-drop button').last().click();
    await (await chooser).setFiles({ name: 'platte.png', mimeType: 'image/png', buffer });
    await page.getByRole('button', { name: /Foto ansehen|View photo/ }).click({ timeout: 40_000 });
    await expect(page.locator('.plate-ways')).toBeVisible();
    await settled(page);
    await page.screenshot({ path: info.outputPath('platte.png') });
    const rows = new Map<number, number>();
    for (const y of await page.locator('.plate-ways button').evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().bottom)))) rows.set(y, (rows.get(y) ?? 0) + 1);
    expect(rows.size === 1 || Math.min(...rows.values()) > 1, JSON.stringify([...rows])).toBe(true);
  });

for (const lang of ['de', 'en'] as const)
  test(`Telefon, Text schreiben: Alle drei Knöpfe unter dem Blatt sind ganz zu sehen, ${lang}`, async ({ browser }, info) => {
    for (const width of [390, 360]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, locale: 'de-DE' });
      const page = await context.newPage();
      await open(page, { mode: 'simple', lang });
      await page.getByRole('button', { name: /Text schreiben|Write text/ }).click();
      await settled(page);
      await page.getByLabel(/^(Dein Text|Your text)$/).fill('Hallo');
      await page.screenshot({ path: info.outputPath(`telefon-${width}.png`) });
      const knobs = page.locator('.ui-below > .ui-field:visible');
      await expect(knobs).toHaveCount(3);
      for (const k of await knobs.all()) {
        await inside(page, k);
        // Ein Knopf ohne Wort und ohne Symbol ist nur ein leeres Kästchen.
        expect(await k.evaluate((e) => Math.max(...[...e.querySelectorAll('span, svg:not(.ui-chevron)')].map((s) => s.getBoundingClientRect().width)))).toBeGreaterThan(14);
        expect(await k.evaluate((e) => [...e.querySelectorAll('span')].filter((s) => s.offsetWidth > 0 && s.scrollWidth > s.clientWidth + 1 && getComputedStyle(s).overflowX !== 'visible').map((s) => s.textContent))).toEqual([]);
      }
      await context.close();
    }
  });

test('Alte Adresse zum Zeichnen führt zum Stift', async ({ page }) => {
  await page.goto(`${APP}/app/misc.html?tool=pen`);
  await expect(page.getByRole('radio', { name: 'Stift', exact: true })).toHaveAttribute('aria-checked', 'true');
  expect(new URL(page.url()).searchParams.get('tool')).toBeNull();
});
test('Alte Adresse für SVG bietet an, eine zu öffnen', async ({ page }) => {
  await page.goto(`${APP}/app/misc.html?tool=svg`);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'SVG öffnen' }).click();
  await (await chooser).setFiles({ name: 'kreis.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="#000"/></svg>') });
  await expect(page.locator('.ui-sheet')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Höhenlinien' })).toHaveCount(0);
});

test('Ohne Konsolenfehler: der Brief in beiden Modi', async ({ page }, info) => {
  await openBrief(page, { mode: 'simple' });
  await page.screenshot({ path: info.outputPath('brief-einfach.png') });
  await page.getByRole('radio', { name: 'Pro' }).or(page.getByRole('button', { name: 'Pro', exact: true })).first().click();
  await settled(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('brief-pro.png') });
});

test('Pro: Die Übersicht der Generatoren zeigt dieselben Bilder wie der einfache Modus', async ({ page }, info) => {
  const loaded: string[] = [];
  page.on('request', (r) => loaded.push(r.url()));
  await open(page, { mode: 'pro' });
  await page.keyboard.press('u');
  expect(loaded.filter((u) => u.includes('tile-art'))).toEqual([]);
  await page.getByRole('button', { name: 'Höhenlinien' }).click();
  await expect(page.locator('.gallery .tile > span > svg')).toHaveCount(21);
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('uebersicht.png') });
});

const flippedPhoto = async (l: Locator): Promise<void> => {
  await expect(l).toBeVisible();
  expect.soft(await l.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)).toBe(-1);
};

test('Unterlage: Eine gespiegelte, gerade gerückte Nachzeichnung deckt sich in beiden Modi mit ihrem Foto', async ({ page }, info) => {
  await open(page, { mode: 'pro' });
  await page.keyboard.press('n');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Bild wählen/ }).click();
  await (await chooser).setFiles(fileURLToPath(new URL('../../src/ui/foto-haus.jpg', import.meta.url)));
  await expect(page.getByRole('region', { name: /^Foto und Zeichnung/ })).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  await page.getByRole('switch', { name: 'Foto darunter zeigen' }).click();
  await page.getByRole('button', { name: 'Waagerecht spiegeln' }).click();
  const img = page.locator('.ui-under img');
  /** Seitenverhältnis des Fotos, Lage im Blatt und ob es gespiegelt ist. */
  const look = async () => {
    await expect(img).toBeVisible();
    return img.evaluate((e: HTMLImageElement) => {
      const [r, p] = [e.getBoundingClientRect(), e.closest('.ui-sheet, [style*="--mm"]')!.getBoundingClientRect()];
      let m = new DOMMatrix();
      for (let n: Element | null = e; n; n = n.parentElement) m = new DOMMatrix(getComputedStyle(n).transform).multiply(m);
      return { ratio: e.naturalWidth / e.naturalHeight, x: (r.x - p.x) / p.width, w: r.width / p.width, h: r.height / p.width, mirrored: m.a < 0 };
    });
  };
  await expect.poll(async () => (await look()).mirrored).toBe(true);
  await page.waitForTimeout(400);
  const pro = await look();
  await page.screenshot({ path: info.outputPath('pro.png') });
  // Auch im Vergleich steht das Foto so herum wie die Linien.
  await page.getByRole('button', { name: 'Vergleichen', exact: true }).click();
  await flippedPhoto(page.locator('.trace-fit .ui-compare img'));
  await page.getByRole('radio', { name: 'Einfach' }).click();
  await settled(page);
  await flippedPhoto(page.locator('.trace-page .ui-before canvas'));
  await page.screenshot({ path: info.outputPath('vergleich.png') });
  // Das Blatt selbst zeigt der einfache Modus, sobald keine Nachzeichnung gewählt ist.
  await page.waitForTimeout(600);
  await page.getByRole('radio', { name: 'Pro' }).click();
  await settled(page);
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.getByRole('radio', { name: 'Einfach' }).click();
  await settled(page);
  await page.waitForTimeout(600);
  const simple = await look();
  await page.screenshot({ path: info.outputPath('einfach.png') });
  expect(simple.mirrored).toBe(true);
  for (const k of ['ratio', 'x', 'w', 'h'] as const) expect(simple[k], k).toBeCloseTo(pro[k], 2);
});

for (const [name, size] of [['Schreibtisch', [1440, 900]], ['iPad hoch', [820, 1180]], ['Telefon', [390, 844]]] as const)
  test(`Projekte: ${name}: auch das älteste lässt sich finden, öffnen, löschen und zurückholen`, async ({ page }, info) => {
    await page.setViewportSize({ width: size[0], height: size[1] });
    await open(page);
    // Fünf Projekte, der Start zeigt drei.
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((done) => { const r = indexedDB.open('handschrift'); r.onsuccess = () => done(r.result); });
      const tx = db.transaction('docs', 'readwrite');
      for (let i = 1; i <= 5; i++) {
        const updatedAt = new Date(Date.UTC(2026, 0, i)).toISOString();
        const paper = { preset: 'A4P', w: 210, h: 297, matX: 20, matY: 20, rotation: 0 };
        tx.objectStore('docs').put({ id: `p${i}`, updatedAt, doc: { v: 2, id: `p${i}`, name: `Projekt ${i}`, paper, layers: [], underlay: null } });
      }
      await new Promise((done) => (tx.oncomplete = done));
      db.close();
    });
    await page.reload();
    await settled(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: info.outputPath('start.png') });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Alle Projekte' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('listitem')).toHaveCount(5);
    await page.waitForTimeout(300);
    await page.screenshot({ path: info.outputPath('alle.png') });
    await accessible(page);
    await dialog.getByRole('button', { name: '„Projekt 1“ löschen' }).click();
    await expect(dialog.getByRole('listitem')).toHaveCount(4);
    await dialog.getByRole('button', { name: 'Schließen' }).click();
    await page.getByRole('button', { name: 'Wiederherstellen' }).click();
    await page.getByRole('button', { name: 'Alle Projekte' }).click();
    await expect(dialog.getByRole('listitem')).toHaveCount(5);
    await dialog.getByRole('button', { name: /^Projekt 1/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Projekt 1').first()).toBeVisible();
  });

test('Schreiben am Telefon und Schreibtisch: Der Probetext passt auch bei breiter Schrift ganz aufs Papier', async ({ page }) => {
  await open(page, {}, '?ansicht=erfassen&schritt=schriften');
  const loads = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Aus Datei laden' }).click();
  await (await loads).setFiles([{ name: 'hand.handschrift.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(await font(true))) }]);
  const more = page.getByRole('button', { name: /^Mehr/ });
  await expect(more).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => Math.round((await box(more)).y - (await box(page.getByRole('textbox', { name: 'Name' }))).y)).toBeLessThan(20);
  await page.evaluate(() => { history.pushState(null, '', '/app/?ansicht=erfassen&schritt=schreiben&font=own-EMSNixish'); dispatchEvent(new PopStateEvent('popstate')); });
  const paper = page.locator('.cap-side .cap-proof');
  await expect(paper.locator('path').first()).toBeAttached();
  const [ink, w] = await paper.evaluate((e: SVGSVGElement) => [Math.max(...[...e.querySelectorAll('path')].map((p) => p.getBBox().x + p.getBBox().width)), e.viewBox.baseVal.x + e.viewBox.baseVal.width]);
  expect(ink).toBeLessThan(w!);
});

test('Das erste Blatt ist in Nordamerika US Letter, sonst A4', async ({ browser }) => {
  for (const [locale, paper] of [['en-US', 'US Letter'], ['en-GB', 'A4 portrait']] as const) {
    const context = await browser.newContext({ locale, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await open(page, { mode: 'pro', lang: 'en' });
    await expect(page.locator('.ui-pro-status')).toContainText(paper);
    await context.close();
  }
});

test('Ausgeben: Bei mehreren Stiften steht da, dass der Wechsel ungeprüft ist', async ({ page }) => {
  await openBrief(page);
  await page.getByRole('button', { name: 'Für Bambu Suite ausgeben' }).click();
  await settled(page);
  const hint = page.getByText(/noch an keinem Drucker geprüft/);
  await expect(hint).toBeVisible();
  await page.getByRole('switch', { name: 'Für jeden Stift eine eigene Datei' }).click();
  await expect(hint).toHaveCount(0);
});

test('Projekte: Das offene Projekt gleich nach einer Änderung löschen; es bleibt weg und kommt auf Wunsch samt Änderung zurück', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Text schreiben/ }).click();
  await settled(page);
  await page.getByLabel('Dein Text').fill('Nicht verlieren');
  await expect(page.locator('.start-doc')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start' }).click();
  await settled(page);
  const all = page.getByRole('button', { name: 'Alle Projekte' });
  const rows = page.getByRole('dialog').getByRole('listitem');
  const drop = async (): Promise<void> => {
    await all.click();
    await expect(rows).toHaveCount(1);
    await rows.getByRole('button', { name: /löschen$/ }).click();
    await expect(rows).toHaveCount(0);
    await page.getByRole('button', { name: 'Schließen', exact: true }).first().click();
  };
  await drop();
  await page.getByRole('button', { name: 'Wiederherstellen' }).click();
  await expect(all).toBeVisible();
  await all.click();
  await rows.getByRole('button').first().click();
  await expect(page.getByLabel('Dein Text')).toHaveValue('Nicht verlieren');
  await page.getByRole('button', { name: 'Start' }).click();
  await settled(page);
  await drop();
  // Länger als die Verzögerung beim Speichern: Nichts schreibt es wieder hinein.
  await page.waitForTimeout(1200);
  await page.reload();
  await settled(page);
  await expect(all).toHaveCount(0);
});
