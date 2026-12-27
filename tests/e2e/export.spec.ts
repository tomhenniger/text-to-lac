import type { Download, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures.ts';
import { accessible, open, openBrief, type Settings, settled } from './helpers.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const REZEPT = 'Omas Apfelkuchen\n\n1 kg Äpfel\n250 g Mehl\n125 g Butter';
const save = async (page: Page, name = 'Datei sichern'): Promise<{ name: string; data: Buffer }> => {
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name }).click();
  const d: Download = await wait;
  return { name: d.suggestedFilename(), data: await readFile(await d.path()) };
};
const exporting = async (page: Page): Promise<void> => {
  await page.keyboard.press('ControlOrMeta+e');
  await expect(page.getByRole('slider', { name: 'Zeit' }).or(page.getByRole('slider', { name: 'Time' }))).toBeVisible();
  await settled(page);
};
/** A4 hoch: oben steht der Titel dort, wo der Stift nicht hinkommt. */
const recipe = async (page: Page, settings: Settings = {}): Promise<void> => {
  await open(page, settings);
  await page.getByRole('button', { name: /Text schreiben|Write text/ }).click();
  await page.getByLabel(/^(Dein Text|Your text)$/).fill(REZEPT);
  await settled(page);
  await page.getByRole('button', { name: /Bambu Suite/ }).click();
  await expect(page.getByRole('alert')).toContainText(/außerhalb|outside/);
  await settled(page);
};
/** Inhalt des Modells aus dem unkomprimierten ZIP. */
const model = (lac: Buffer): { obj: { color: string }[]; colors: string | undefined } => {
  const text = lac.toString('utf8');
  const objects = [...text.matchAll(/"color": "(\d+ \d+ \d+ 255)"/g)].map((m) => ({ color: m[1]! }));
  return { obj: objects, colors: /"drawing_colors": "([^"]+)"/.exec(text)?.[1] };
};

for (const mode of ['simple', 'pro'] as const)
  test(`Ausgeben im Modus ${mode}: .lac mit Stiften in der gewählten Reihenfolge`, async ({ page }) => {
    await openBrief(page, { mode });
    await exporting(page);
    await expect(page.getByRole('heading', { name: 'Brief an Oma ausgeben' })).toBeVisible();
    const rows = page.getByRole('listitem').filter({ hasText: 'Stift 0,' });
    await expect(rows).toContainText(['Blau', 'Schwarz', 'Rot']);
    const first = await save(page);
    expect(first.name).toBe('Brief an Oma.lac');
    expect(model(first.data).colors).toBe('#23408F;#24272B;#A63A26');
    await expect(page.getByText('Öffne die Datei jetzt in Bambu Suite')).toBeVisible();

    // Rot mit der Tastatur nach vorn
    await rows.nth(2).focus();
    for (const key of [' ', 'ArrowUp', 'ArrowUp', ' ']) await page.keyboard.press(key);
    await expect(rows).toContainText(['Rot', 'Blau', 'Schwarz']);
    expect(model((await save(page)).data).colors).toBe('#A63A26;#23408F;#24272B');
  });

test('Eine Datei je Stift kommt als ZIP mit Nummern', async ({ page }) => {
  await openBrief(page);
  await exporting(page);
  await page.getByRole('switch', { name: 'Für jeden Stift eine eigene Datei' }).click();
  const { name, data } = await save(page, '3 Dateien sichern');
  expect(name).toBe('Brief an Oma.zip');
  const text = data.toString('utf8');
  for (const file of ['Brief an Oma 1 Blau.lac', 'Brief an Oma 2 Schwarz.lac', 'Brief an Oma 3 Rot.lac']) expect(text).toContain(file);
});

test('SVG, PNG und Projektdatei', async ({ page }) => {
  await openBrief(page);
  await exporting(page);
  await page.getByRole('radio', { name: 'Vektorgrafik' }).click();
  await page.getByLabel('Dateiname').fill('Gruß');
  const svg = await save(page);
  expect(svg.name.normalize()).toBe('Gruß.svg');
  expect(svg.data.toString()).toContain('width="297mm" height="210mm"');
  await page.getByRole('radio', { name: 'Bild', exact: true }).click();
  const png = await save(page);
  expect(png.data.subarray(1, 4).toString()).toBe('PNG');
  expect(png.data.readUInt32BE(16)).toBe(Math.round((297 * 300) / 25.4));
  await page.getByRole('radio', { name: 'Projekt zum Weiterbearbeiten' }).click();
  const project = JSON.parse((await save(page)).data.toString()) as { format: string; docs: { name: string }[] };
  expect(project.format).toBe('handschrift-project');
  expect(project.docs[0]!.name).toBe('Brief an Oma');
});

test('Überstand sperrt; Schieben löst und lässt sich widerrufen', async ({ page }) => {
  await recipe(page);
  const button = page.getByRole('button', { name: 'Datei sichern' });
  await expect(button).toBeDisabled();
  // Blatt drehen, schieben, verkleinern, abschneiden: alles steht zur Wahl
  for (const way of ['Blatt gedreht auflegen', 'Nach unten schieben', 'Auf 85 % verkleinern', 'Überstehendes abschneiden']) await expect(page.getByRole('button', { name: way })).toBeVisible();
  await page.getByRole('button', { name: 'Nach unten schieben' }).click();
  await expect(page.getByText('Alles liegt im Zeichenbereich')).toBeVisible();
  await expect(button).toBeEnabled();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByRole('alert')).toContainText('außerhalb');
});

for (const way of ['Blatt gedreht auflegen', 'Auf 85 % verkleinern', 'Überstehendes abschneiden'])
  test(`Überstand: ${way} gibt die Datei frei`, async ({ page }) => {
    await recipe(page);
    await page.getByRole('button', { name: way }).click();
    const { name, data } = await save(page);
    expect(name).toBe('Ohne Titel.lac');
    expect(model(data).obj.length).toBeGreaterThan(0);
  });

test('Gesperrt für die Maschine, als SVG geht es trotzdem', async ({ page }) => {
  await recipe(page);
  await page.getByRole('radio', { name: 'Vektorgrafik' }).click();
  expect((await save(page)).name).toBe('Ohne Titel.svg');
});

test('Simulation: startet nie von selbst, spielt, hält am Stiftwechsel, Tastatur springt', async ({ page }) => {
  await openBrief(page);
  await exporting(page);
  const time = page.getByRole('slider');
  const end = Number(await time.getAttribute('aria-valuemax'));
  await page.waitForTimeout(400);
  await expect(time).toHaveAttribute('aria-valuenow', String(end));
  await page.getByRole('radio', { name: '50×' }).click();
  await page.getByRole('button', { name: 'Abspielen' }).click();
  await expect(page.getByText('Weiter mit Schwarz')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Anhalten' }).click();
  await page.getByRole('button', { name: 'An den Anfang' }).click();
  await expect(time).toHaveAttribute('aria-valuenow', '0');
  await time.focus();
  await page.keyboard.press('PageUp');
  await expect(time).toHaveAttribute('aria-valuenow', '10');
});

test('Leeres Blatt sagt, was fehlt', async ({ page }) => {
  await open(page, { mode: 'simple' }, '?ansicht=export');
  await expect(page.getByText('Auf dem Blatt ist noch nichts')).toBeVisible();
});

for (const theme of ['hell', 'dunkel'] as const)
  for (const lang of ['de', 'en'] as const)
    test(`axe ohne ernste Befunde: ${theme}, ${lang}`, async ({ page }) => {
      await openBrief(page, { theme, lang });
      await exporting(page);
      await accessible(page);
    });

for (const [theme, lang] of [['hell', 'de'], ['dunkel', 'en']] as const)
  test(`axe, gesperrt: ${theme}, ${lang}`, async ({ page }) => {
    await recipe(page, { theme, lang });
    await accessible(page);
  });
