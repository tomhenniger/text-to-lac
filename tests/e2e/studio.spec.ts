import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { APP, expect, test } from './fixtures.ts';
import { still } from './helpers.ts';

/** Die Abläufe des Pro-Modus, jeder einmal ganz. */

const file = (name: string): string => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));
type Settings = Partial<{ theme: 'hell' | 'dunkel'; lang: 'de' | 'en' }>;
test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const pro = async (page: Page, settings: Settings = {}): Promise<void> => {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify({ mode: 'pro', ...settings }));
  await page.goto(`${APP}/app/`);
  await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
  await expect(page.getByRole('radio', { name: /^(Auswahl|Select)$/ })).toBeVisible();
};
const brief = async (page: Page, settings: Settings = {}): Promise<void> => {
  await pro(page, settings);
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+o');
  await (await chooser).setFiles(file('brief.handschrift'));
  await expect(page.getByText(/^512 (Striche|strokes)$/)).toBeVisible();
};
const TOOLS = { t: 'text', b: 'pen', p: 'bezier', a: 'nodes', e: 'eraser', n: 'trace', u: 'shapes' } as const;
const tool = async (page: Page, key: keyof typeof TOOLS, name: string): Promise<void> => {
  await page.keyboard.press(key);
  await expect(page.getByRole('application')).toHaveAttribute('data-tool', TOOLS[key]);
  await expect(page.getByRole('radio', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
};
const row = (page: Page, name: string | RegExp) => page.getByRole('treegrid').getByRole('row', { name });
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const strokes = (page: Page) => page.getByText(/^[\d.]+ Striche?$/).last();
const drag = async (page: Page, from: readonly [number, number], to: readonly [number, number]): Promise<void> => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 });
  await page.mouse.move(...to, { steps: 3 });
  await page.mouse.up();
};
const wave = async (page: Page, x: number, y: number): Promise<void> => {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(x + i * 10, y + Math.sin(i / 4) * 50);
  await page.mouse.up();
};
const axe = async (page: Page): Promise<void> => {
  await still(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
};
/** Ein Blatt mit Haus auf dunklem Tisch, schräg fotografiert. */
const photo = async (page: Page): Promise<Buffer> =>
  Buffer.from(
    await page.evaluate(() => {
      const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 900 });
      const x = c.getContext('2d')!;
      x.fillStyle = '#5b4a3a';
      x.fillRect(0, 0, 1200, 900);
      x.fillStyle = '#f3f1ea';
      x.beginPath();
      for (const [a, b] of [[140, 90], [1080, 130], [1040, 820], [100, 780]] as const) x.lineTo(a, b);
      x.fill();
      Object.assign(x, { strokeStyle: '#23252a', lineWidth: 7, lineCap: 'round' });
      x.strokeRect(400, 420, 360, 260);
      x.beginPath();
      x.arc(860, 260, 50, 0, 7);
      x.stroke();
      return c.toDataURL('image/png').split(',')[1]!;
    }),
    'base64',
  );
const placePhoto = async (page: Page): Promise<void> => {
  await tool(page, 'n', 'Nachzeichnen');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Bild wählen/ }).click();
  await (await chooser).setFiles({ name: 'haus.png', mimeType: 'image/png', buffer: await photo(page) });
  await expect(page.getByRole('region', { name: /^Foto und Zeichnung/ })).toBeVisible({ timeout: 30_000 });
};
const placeModel = async (page: Page): Promise<void> => {
  await tool(page, 'u', 'Formen und Generatoren');
  await page.getByRole('button', { name: 'Höhenlinien' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: '3D-Modell' }).click();
  await (await chooser).setFiles(file('winkel.3mf'));
  await expect(slider(page, 'Modell drehen')).toBeVisible({ timeout: 30_000 });
};

test('Text: Rahmen aufziehen, schreiben, Wort mit eigenem Stift, Zeichen und Zeile verschieben', async ({ page }) => {
  await pro(page);
  await tool(page, 't', 'Text');
  await drag(page, [420, 260], [760, 420]);
  await expect(page.getByRole('textbox', { name: /^Text in/ })).toBeFocused();
  await page.keyboard.type('Hallo Oma\nBis bald');
  await expect(page.getByText('2 Zeilen')).toBeVisible();
  await expect(strokes(page)).not.toHaveText('0 Striche');

  // Doppelklick markiert ein Wort, der Stift gilt nur dort.
  await page.mouse.dblclick(436, 272);
  await page.getByRole('button', { name: /^Aktiver Stift/ }).click();
  await page.getByRole('radio', { name: 'Rot' }).click();
  await page.keyboard.press('Escape');
  const list = page.locator('.mark-list');
  await expect(list).toContainText('übriger Text');
  await expect(list).toContainText('1 Stelle');
  await expect(page.locator('.pen-list li')).toHaveCount(2);

  await page.getByRole('radio', { name: 'Zeilen', exact: true }).click();
  await drag(page, [436, 270], [436, 300]);
  await expect(page.getByRole('button', { name: 'Alles zurücksetzen' })).toBeEnabled();
  await page.getByRole('radio', { name: 'Zeichen', exact: true }).click();
  await page.keyboard.press('Tab');
  await page.getByRole('tab', { name: 'Verlauf' }).click();
  await expect(page.getByRole('list', { name: 'Verlauf' })).toContainText('Zeile verschoben');
  await page.getByRole('button', { name: 'Alles zurücksetzen' }).click();
  await expect(page.getByRole('button', { name: 'Alles zurücksetzen' })).toBeDisabled();
});

test('Text im Kreis, danach wieder in Zeilen', async ({ page }) => {
  await pro(page);
  await tool(page, 't', 'Text');
  await page.mouse.click(500, 300);
  await expect(page.getByRole('textbox', { name: /^Text in/ })).toBeFocused();
  await page.keyboard.type('Alles Gute');
  await page.keyboard.press('Escape');
  const w = await field(page, 'Breite').inputValue();
  await page.getByRole('radio', { name: 'Im Kreis' }).click();
  await expect(field(page, 'Radius')).toBeVisible();
  await expect(field(page, 'Breite')).not.toHaveValue(w);
  await page.getByRole('radio', { name: 'In Zeilen' }).click();
  await expect(field(page, 'Breite')).toHaveValue(w);
});

test('Tablet hochkant: Bereiche klappen auf, Stiftwahl und Text sind gestaltet', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, locale: 'de-DE' })).newPage();
  await pro(page);
  await page.getByRole('button', { name: /^Aktiver Stift/ }).click();
  await expect(page.locator('.pen-kind').first()).toHaveCSS('display', 'grid');
  await axe(page);
  await page.keyboard.press('Escape');
  await tool(page, 't', 'Text');
  await page.mouse.click(300, 400);
  const area = page.getByRole('textbox', { name: /^Text in/ });
  await expect(area).toBeFocused();
  await expect(area).toHaveCSS('opacity', '0');
  await page.keyboard.type('Hallo');
  await page.getByRole('button', { name: 'Eigenschaften' }).click();
  await expect(page.getByText('1 Zeile')).toBeVisible();
  await axe(page);
  await page.context().close();
});

test('Telefonbreite: Aus Pro wird Einfach', async ({ page }) => {
  await pro(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'simple');
});

test('Text: Klick aufs Blatt, nichts geschrieben hinterlässt nichts', async ({ page }) => {
  await pro(page);
  await tool(page, 't', 'Text');
  await page.mouse.click(500, 300);
  await expect(page.getByRole('textbox', { name: /^Text in/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('treegrid')).toHaveCount(0);
});

test('Text: Stifte reihum, Rahmen läuft über und passt sich an', async ({ page }) => {
  await pro(page);
  await tool(page, 't', 'Text');
  await drag(page, [420, 260], [560, 300]);
  await expect(page.getByRole('textbox', { name: /^Text in/ })).toBeFocused();
  await page.keyboard.type('eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf');
  await page.keyboard.press('Escape');
  await expect(page.getByText(/^Im Rahmen fehlen|passt nicht in den Rahmen/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Größe anpassen' }).click();
  await expect(page.getByRole('switch', { name: /Rahmen anpassen/ })).toBeChecked();
  await expect(page.getByText(/^Im Rahmen fehlen/)).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Stifte im Text' }).or(page.getByRole('button', { name: /^Stifte im Text/ })).click();
  await page.getByText('Je Wort reihum').click();
  await expect(page.locator('.pen-list li')).toHaveCount(2);
});

test('Stifte: Pipette holt, Umschalt gibt, Kopieren und überall ersetzen', async ({ page }) => {
  await brief(page);
  const pens = page.locator('.pen-list li');
  await expect(pens).toHaveCount(3);
  await row(page, /Dachziegel/).click();
  await page.keyboard.press('i');
  await expect(page.getByText(/^Klick die Ebene an/)).toBeVisible();
  await expect(page.getByRole('application')).toHaveAttribute('data-tool', 'pipette');
  await page.mouse.click(700, 600);
  await expect(page.getByText(/^Klick die Ebene an/)).toHaveCount(0);
  await expect(pens).toHaveCount(2);
  // Per Tastatur aus der Ebenenliste.
  await page.keyboard.press('i');
  await row(page, /Brief/).click();
  await expect(pens).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^Aktiver Stift: Blau/ })).toBeVisible();
  // Kopieren und einsetzen.
  await row(page, /Brief/).click();
  await page.keyboard.press('ControlOrMeta+Alt+KeyC');
  await row(page, /Fachwerkhaus/).click();
  await page.keyboard.press('ControlOrMeta+Alt+KeyV');
  await expect(pens).toHaveCount(1);
  // Überall ersetzen; die gesperrte Datumszeile behält ihren Stift.
  await page.getByRole('button', { name: /^Aktiver Stift/ }).click();
  await page.getByRole('button', { name: /^Überall ersetzen/ }).click();
  await page.getByRole('radio', { name: 'Grün' }).click();
  await page.keyboard.press('Escape');
  await expect(pens).toHaveCount(2);
  await expect(pens.last()).toContainText('Grün');
});

test('Pfade: zeichnen, Knoten verschieben und löschen, Kurve setzen, radieren', async ({ page }) => {
  await pro(page);
  await tool(page, 'b', 'Stift');
  await wave(page, 430, 300);
  await expect(page.getByText('1 Strich', { exact: true }).last()).toBeVisible();
  await tool(page, 'a', 'Knoten');
  await page.mouse.click(430, 300);
  await expect(page.getByText(/^\d+ Knoten$/)).toBeVisible();
  const before = Number.parseInt((await page.getByText(/^\d+ Knoten$/).textContent())!);
  await page.mouse.click(430, 300);
  await expect(page.getByText('1 Knoten gewählt')).toBeVisible();
  const x = await field(page, 'X').inputValue();
  await drag(page, [430, 300], [400, 330]);
  await expect(field(page, 'X')).not.toHaveValue(x);
  await page.keyboard.press('Backspace');
  await expect(page.getByText(`${before - 1} Knoten`)).toBeVisible();

  await tool(page, 'p', 'Kurven');
  await page.mouse.click(450, 520);
  await drag(page, [600, 620], [660, 620]);
  await page.mouse.click(750, 520);
  await page.keyboard.press('Enter');
  await expect(page.getByText('2 Striche', { exact: true }).last()).toBeVisible();

  await tool(page, 'e', 'Radierer');
  await drag(page, [600, 600], [600, 640]);
  await expect(page.getByText('3 Striche', { exact: true }).last()).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('2 Striche', { exact: true }).last()).toBeVisible();
});

test('Umwandeln und spiegeln', async ({ page }) => {
  await pro(page);
  await tool(page, 'u', 'Formen und Generatoren');
  await page.getByRole('button', { name: 'Auf das Blatt legen' }).click();
  await expect(row(page, /Höhenlinien/)).toBeVisible();
  await expect(page.getByText(/^wird gezeichnet$/)).toHaveCount(0);
  const [x, w] = [await field(page, 'X').inputValue(), await field(page, 'Breite').inputValue()];
  await page.getByRole('button', { name: 'Waagerecht spiegeln' }).click();
  await expect(field(page, 'X')).toHaveValue(x);
  await expect(field(page, 'Breite')).toHaveValue(w);
  await page.keyboard.press('ControlOrMeta+Shift+KeyO');
  await expect(page.getByRole('button', { name: 'Weiterzeichnen' })).toBeVisible();
  await expect(field(page, 'X')).toHaveValue(x);
});

test('Nachzeichnen: Blatt erkennen, vergleichen, Ecken ziehen, Foto darunter', async ({ page }) => {
  await pro(page);
  await placePhoto(page);
  await expect(page.getByText(/^aus haus/)).toBeVisible();
  const grip = page.getByRole('slider', { name: /^Trennlinie/ });
  await grip.focus();
  await page.keyboard.press('ArrowRight');
  await expect(grip).toHaveAttribute('aria-valuenow', '48');
  await axe(page);

  await page.getByRole('radio', { name: 'Blattecken' }).click();
  const corner = page.getByRole('button', { name: 'Ecke oben links' });
  const at = (await corner.boundingBox())!;
  await drag(page, [at.x + at.width / 2, at.y + at.height / 2], [at.x + at.width / 2 + 40, at.y + at.height / 2 + 30]);
  await expect.poll(async () => Math.round((await corner.boundingBox())!.x - at.x)).toBe(40);
  await page.getByRole('button', { name: 'Ecken neu erkennen' }).click();
  await expect.poll(async () => Math.abs((await corner.boundingBox())!.x - at.x), { timeout: 20_000 }).toBeLessThan(3);

  // Escape führt zurück zum Blatt.
  await corner.focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: /^Foto und Zeichnung/ })).toHaveCount(0);
  await page.getByRole('switch', { name: 'Foto darunter zeigen' }).click();
  await expect(page.locator('.ui-under img')).toBeVisible();
  await expect(page.getByText('Vorlage', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Vorlage entfernen' }).click();
  await expect(page.locator('.ui-under img')).toHaveCount(0);
});

test('3D-Modell: drehen, Licht, Schattierung, Ansichten sammeln', async ({ page }) => {
  test.slow();
  await pro(page);
  await placeModel(page);
  const turn = slider(page, 'Modell drehen');
  const box = (await turn.boundingBox())!;
  const before = await strokes(page).textContent();
  await drag(page, [box.x + 90, box.y + 80], [box.x + 150, box.y + 60]);
  await expect(turn).toHaveAttribute('aria-valuetext', /Drehung (?!35)/);
  // Nach dem Loslassen steht die volle Zeichnung da, nicht die grobe vom Drehen.
  await expect(strokes(page)).not.toHaveText(before!);
  await turn.focus();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('radio', { name: 'Vorn' }).click();
  await expect(turn).toHaveAttribute('aria-valuetext', 'Drehung 0°, Neigung 0°');

  const light = slider(page, 'Licht');
  await expect(light).toHaveAttribute('aria-valuetext', 'Licht von links oben');
  await light.focus();
  for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowRight');
  await expect(light).toHaveAttribute('aria-valuetext', 'Licht von rechts oben');
  await page.getByRole('radio', { name: 'Nur Kanten' }).click();
  await expect(light).toHaveCount(0);

  await page.getByRole('radio', { name: 'Drehfolge' }).click();
  await page.getByRole('button', { name: 'Diese Ansicht hinzufügen' }).click();
  await page.getByRole('radio', { name: 'Oben' }).click();
  await page.getByRole('button', { name: 'Diese Ansicht hinzufügen' }).click();
  await expect(page.getByRole('button', { name: /^Ansicht \d einstellen$/ })).toHaveCount(2);
  await page.getByRole('button', { name: 'Ansicht 1 entfernen' }).click();
  await expect(page.getByRole('button', { name: /^Ansicht \d einstellen$/ })).toHaveCount(1);
  await page.getByRole('radio', { name: 'Ansichtenblatt' }).click();
  await expect(turn).toHaveCount(0);
});

test('3D-Modell: Die Dichte wirkt, und ein überholtes Bild ersetzt nie das fertige', async ({ page }) => {
  await pro(page);
  await placeModel(page);
  const density = slider(page, 'Dichte');
  const count = async (): Promise<number> => Number((await strokes(page).textContent())!.replace(/\D/g, ''));
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const middle = await strokes(page).textContent();
  await density.focus();
  for (let round = 0; round < 3; round++) {
    // Zurück auf den Ausgangswert: Das fertige Bild liegt schon bereit, während die Rechnung davor noch läuft.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await expect(density).toHaveAttribute('aria-valuenow', '1');
    await page.waitForTimeout(900);
    expect(await strokes(page).textContent()).toBe(middle);
  }
  await page.keyboard.press('End');
  await expect.poll(count).toBeGreaterThan(Number(middle!.replace(/\D/g, '')) * 1.4);
});

test('Platzieren: neun Felder mit Randabstand, Papier wechseln', async ({ page }) => {
  await brief(page);
  await row(page, /Dachziegel/).click();
  await page.getByRole('button', { name: 'Auf dem Blatt platzieren' }).click();
  const edge = field(page, 'Randabstand');
  await edge.fill('10');
  await edge.press('Enter');
  await page.getByRole('radio', { name: 'Unten rechts' }).click();
  await page.keyboard.press('Escape');
  const mm = async (name: string): Promise<number> => Number.parseFloat((await field(page, name).inputValue()).replace(',', '.'));
  expect((await mm('X')) + (await mm('Breite'))).toBeCloseTo(287, 0);
  expect((await mm('Y')) + (await mm('Höhe'))).toBeCloseTo(200, 0);
  // Ohne Auswahl geht es um das Blatt.
  await page.mouse.click(100, 860);
  await expect(page.getByText('Keine Ebene gewählt')).toBeVisible();
  await page.getByRole('combobox', { name: 'Format' }).or(page.getByRole('button', { name: /^Format/ })).click();
  await page.getByText('US Letter', { exact: false }).first().click();
  await expect(field(page, 'Breite')).toHaveValue(/215,9|279,4/);
});

test('erster Klick auf eine Ebene: Die Liste bleibt stehen, bis die Felder geladen sind', async ({ page }) => {
  let go = (): void => undefined;
  const loaded = new Promise<void>((ok) => (go = ok));
  await page.route(/\/layer-props-[^/]*\.js$/, async (r) => (await loaded, r.continue()));
  await brief(page);
  const top = async (): Promise<number> => (await page.getByRole('treegrid').boundingBox())!.y;
  const before = await top();
  await row(page, /Fachwerkhaus/).click();
  await expect(row(page, /Fachwerkhaus/)).toHaveAttribute('aria-selected', 'true');
  expect(await top()).toBe(before);
  go();
  await expect(page.getByRole('heading', { name: 'Fachwerkhaus' })).toBeVisible();
});

test('rückt die Ebenenliste zwischen Drücken und Loslassen weiter, gilt die gedrückte Zeile', async ({ page }) => {
  await brief(page);
  const at = (await row(page, /Fachwerkhaus/).boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.getByRole('treegrid').evaluate((e) => (e.style.marginTop = '80px'));
  await page.mouse.up();
  await expect(row(page, /Fachwerkhaus/)).toHaveAttribute('aria-selected', 'true');
});

test('Spotify: fragt nur auf Knopfdruck an und meldet Fehler am Ort', async ({ page }) => {
  let asked = 0;
  await page.route(/spotify/, (r) => (asked++, r.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><rect width="400" height="100" fill="#ffffff"/><rect x="100" y="30" width="7" height="40" rx="3.5" fill="#000000"/><rect x="112" y="20" width="7" height="60" rx="3.5" fill="#000000"/></svg>' })));
  await pro(page);
  await tool(page, 'u', 'Formen und Generatoren');
  await page.getByRole('button', { name: 'Höhenlinien' }).click();
  await page.getByRole('button', { name: 'Spotify-Code' }).click();
  await page.getByLabel('Link', { exact: true }).fill('kein link');
  await page.getByRole('button', { name: 'Code holen' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  expect(asked).toBe(0);
  await page.getByLabel('Link', { exact: true }).fill('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
  await page.getByRole('button', { name: 'Code holen' }).click();
  await expect(row(page, /Spotify/)).toBeVisible();
  expect(asked).toBe(1);
});

for (const [theme, lang] of [['hell', 'de'], ['dunkel', 'en']] as const)
  test(`Eigenschaften, Stiftwahl und Übersicht ohne ernste Befunde von axe, ${theme}, ${lang}`, async ({ page }) => {
    test.slow();
    await brief(page, { theme, lang });
    await axe(page);
    await row(page, /Fachwerkhaus/).click();
    await page.getByRole('button', { name: /^(Aktiver Stift|Active pen)/ }).click();
    await axe(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('u');
    await page.getByRole('button', { name: /^(Höhenlinien|Contour lines)$/ }).click();
    await axe(page);
  });
