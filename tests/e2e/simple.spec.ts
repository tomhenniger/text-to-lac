import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { accessible, open, type Settings, settled } from './helpers.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const NOTE = 'Hallo Frau Brandt,\ndie Orchidee braucht nur am Samstag Wasser.\nDanke!';
const field = (page: Page) => page.getByLabel(/^(Dein Text|Your text)$/);
const write = async (page: Page, text = NOTE, settings: Settings = {}): Promise<void> => {
  await open(page, settings);
  await page.getByRole('button', { name: /Text schreiben|Write text/ }).click();
  await settled(page);
  if (text) await field(page).fill(text);
};
const foot = (page: Page) => page.locator('.text-foot');
/** Farben der Tinte auf dem Blatt, grob: Blau und Rot werden einzeln gezählt. */
const inks = (page: Page): Promise<{ blue: number; red: number }> =>
  page.evaluate(() => {
    const canvas = [...document.querySelectorAll<HTMLCanvasElement>('.ui-ink-layer > canvas')].filter((c) => !c.hidden && c.width);
    const n = { blue: 0, red: 0 };
    for (const c of canvas) {
      const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! <= 200) continue;
        if (data[i + 2]! > data[i]! + 40) n.blue++;
        else if (data[i]! > data[i + 2]! + 40) n.red++;
      }
    }
    return n;
  });
const sheetBox = async (page: Page) => (await page.locator('.ui-sheet').boundingBox())!;

test('Text: Schrift, Größe und Lebendigkeit wirken sofort und lassen sich zurücknehmen', async ({ page }) => {
  await write(page);
  await expect(foot(page)).toContainText('Kein Stiftwechsel');
  await expect(foot(page)).toContainText('etwa');
  const size = page.getByRole('slider', { name: 'Größe' });
  const before = await size.getAttribute('aria-valuenow');
  await size.focus();
  await page.keyboard.press('ArrowRight');
  await expect(size).not.toHaveAttribute('aria-valuenow', before!);
  await page.getByRole('radio', { name: 'Schreibschrift', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Schreibschrift', exact: true })).toBeChecked();
  const lively = page.getByRole('slider', { name: 'Lebendigkeit' });
  await expect(lively).toHaveAttribute('aria-valuetext', 'wie von Hand');
  await lively.focus();
  await page.keyboard.press('Home');
  await expect(lively).toHaveAttribute('aria-valuetext', 'gleichmäßig');
  await page.getByRole('button', { name: /weitere/ }).click();
  expect(await page.getByRole('radiogroup', { name: 'Schrift' }).getByRole('radio').count()).toBeGreaterThan(10);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect(size).toHaveAttribute('aria-valuenow', before!);
  await expect(page.getByRole('radio', { name: 'Schwungvoll', exact: true })).toBeChecked();
  await expect(field(page)).toHaveValue(NOTE);
});

test('Stifte im Text: je Wort, dazu ein dritter, und jede Farbe steht auf dem Blatt', async ({ page }) => {
  await write(page);
  await expect.poll(async () => (await inks(page)).blue).toBeGreaterThan(200);
  expect((await inks(page)).red).toBe(0);
  await page.getByRole('button', { name: 'Stift: Blau 0,5' }).click();
  await page.getByRole('radio', { name: 'Je Wort' }).click();
  await expect.poll(async () => (await inks(page)).red).toBeGreaterThan(200);
  await expect(foot(page)).toContainText('2 Stifte, 1 Wechsel');
  await page.getByRole('button', { name: 'Stift dazu' }).click();
  await expect(foot(page)).toContainText('3 Stifte, 2 Wechsel');
  // Farbe eines Stifts tauschen
  await page.getByRole('button', { name: /^Rot/ }).click();
  await page.getByRole('button', { name: 'Türkis' }).or(page.getByRole('button', { name: 'Petrol' })).click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await inks(page)).red).toBe(0);
  await page.getByRole('radio', { name: 'Ein Stift' }).click();
  await expect(foot(page)).toContainText('Kein Stiftwechsel');
  await page.getByRole('button', { name: 'Zurück zum Text' }).click();
  await expect(field(page)).toHaveValue(NOTE);
});

test('Markieren: Wort in der Liste und auf dem Blatt, die Marke wandert beim Schreiben mit', async ({ page }) => {
  await write(page);
  await page.getByRole('button', { name: /^Stift:/ }).click();
  await page.getByRole('radio', { name: 'Nur Markiertes' }).click();
  const word = page.getByRole('button', { name: 'Samstag', exact: true });
  await word.click();
  await expect(word).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await inks(page)).red).toBeGreaterThan(50);
  // Tastatur: Pfeile gehen von Wort zu Wort
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Wasser.', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Enter');
  // Auf dem Blatt: das erste Wort
  const b = await sheetBox(page);
  await page.mouse.click(b.x + b.width * 0.15, b.y + b.height * 0.165);
  await expect(page.getByRole('button', { name: 'Hallo', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ControlOrMeta+z');
  await page.getByRole('button', { name: 'Zurück zum Text' }).click();
  await field(page).focus();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('Oh! ');
  await page.getByRole('button', { name: /^Stift:/ }).click();
  await expect(page.locator('.mark-words [aria-pressed="true"]')).toHaveText('Samstag');
});

test('Platz: Klick aufs Blatt schreibt dort los, Ziehen macht einen Rahmen, neun Felder schieben', async ({ page }) => {
  await write(page, '');
  await page.keyboard.press('Escape');
  const b = await sheetBox(page);
  // Der leere Text nimmt den Klick auf: Es bleibt eine Ebene
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.5);
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('Hier unten');
  await expect(field(page)).toHaveValue('Hier unten');
  await expect(page.getByRole('heading', { name: 'Platz auf dem Blatt' })).toBeVisible();
  const grid = page.getByRole('radiogroup', { name: /Platz|Lage/ });
  await grid.getByRole('radio', { name: 'Unten rechts' }).click();
  await expect(grid.getByRole('radio', { name: 'Unten rechts' })).toBeChecked();
  await expect(foot(page)).toContainText('Passt auf das Blatt');
  // Ein zweiter Text in einem aufgezogenen Rahmen
  const c = await sheetBox(page);
  await page.mouse.move(c.x + c.width * 0.2, c.y + c.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width * 0.7, c.y + c.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await expect(field(page)).toHaveValue('');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('Im Rahmen');
  await page.getByText('Größe an den Rahmen anpassen').click();
  await expect(page.getByText(/hohe Buchstaben/)).toBeVisible();
  // Zurück zum ersten Text: antippen genügt
  await page.mouse.click(c.x + c.width * 0.8, c.y + c.height * 0.905);
  await expect(field(page)).toHaveValue('Hier unten');
});

test('Platz: Liniertes Papier, Zeilen sitzen auf den Linien; schwebende Leiste', async ({ page }) => {
  await write(page);
  await page.getByRole('button', { name: 'Platz auf dem Blatt' }).click();
  await page.getByRole('radio', { name: 'Liniert' }).click();
  await expect(page.getByRole('switch', { name: 'Auf die Linien setzen' })).toBeChecked();
  const bar = page.getByRole('toolbar', { name: 'Text gestalten' });
  await bar.getByRole('button', { name: 'Mittig' }).click();
  await expect(page.getByRole('radio', { name: 'Oben in der Mitte' }).or(page.getByRole('radio', { name: /Oben.*[Mm]itt/ })).first()).toBeChecked();
  await bar.getByRole('button', { name: 'Text löschen' }).click();
  await expect(page.getByText('In diesem Projekt gibt es noch keinen Text.')).toBeVisible();
  await page.getByRole('button', { name: 'Text hinzufügen' }).click();
  await expect(field(page)).toHaveValue('');
});

test('Einfach, Pro und zurück: nichts geht verloren', async ({ page }) => {
  await write(page);
  await page.getByRole('button', { name: /^Stift:/ }).click();
  await page.getByRole('radio', { name: 'Je Zeile' }).click();
  await expect(foot(page)).toContainText('2 Stifte');
  await page.getByRole('radio', { name: 'Pro' }).click();
  await settled(page);
  await expect(page.locator('.ui-simple')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Einfach' }).click();
  await settled(page);
  await expect(foot(page)).toContainText('2 Stifte, 1 Wechsel');
  await expect(page.getByRole('radio', { name: 'Je Zeile' }).or(field(page)).first()).toBeVisible();
});

for (const [name, viewport] of [['Telefon', { width: 390, height: 844 }], ['iPad', { width: 820, height: 1180 }], ['Schreibtisch', { width: 1440, height: 900 }]] as const)
  for (const [lang, theme] of [['de', 'hell'], ['en', 'dunkel']] as const)
    test(`Barrierefrei: Text, Stifte, Platz auf ${name}, ${lang}, ${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await write(page, NOTE, { lang, theme });
      await accessible(page);
      await page.getByRole('button', { name: /^(Stift|Pen):/ }).click();
      await page.getByRole('radio', { name: /Nur Markiertes|Marked words only/ }).click();
      await page.getByRole('button', { name: 'Samstag', exact: true }).click();
      await accessible(page);
      await page.getByRole('button', { name: /^(Platz auf dem Blatt|Position on the sheet)$/ }).click();
      await accessible(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
