import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { photographPlate, type PlateShot, rect, ruled } from '../support/plate.ts';
import { SCENES } from '../support/plate-scenes.ts';
import { APP, expect, test } from './fixtures.ts';
import { tabThrough } from './keyboard.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const WHITE: [number, number, number] = [242, 240, 234];
const CARD = { texts: [{ x: 12, y: 20, size: 5, text: 'Paketkarte' }], lines: [...rect(12, 34, 81, 13), ...rect(12, 56, 36, 13), ...rect(57, 56, 36, 13), ...rect(12, 78, 81, 50)] };
const TWO: PlateShot = { width: 1300, k1: -0.02, sheets: [{ w: 148, h: 210, x: 85, y: 118, rotation: -3.2, rgb: WHITE, print: ruled(148, 210, 9.5, 30) }, { w: 105, h: 148, x: 232, y: 105, rotation: 2.4, rgb: WHITE, print: CARD }] };

const open = async (page: Page, view: string, settings: object = {}): Promise<void> => {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify(settings));
  await page.goto(`${APP}/app/?ansicht=${view}`);
  await expect(page.locator('.ui-screen[data-state="in"] h1')).toBeVisible();
};
const give = async (page: Page, shot: PlateShot): Promise<void> => {
  const buffer = Buffer.from(await encodePng(photographPlate(shot).image));
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.ui-photo-drop button').last().click();
  await (await chooser).setFiles({ name: 'platte.png', mimeType: 'image/png', buffer });
};
const axe = async (page: Page): Promise<void> => {
  const theme = await page.locator('html').getAttribute('data-theme');
  // Beide Themen je Ansicht; das Thema hängt nur an diesem Attribut.
  for (const now of theme === 'dunkel' ? ['hell', 'dunkel'] : ['dunkel', 'hell']) {
    await page.locator('html').evaluate((el, v) => el.setAttribute('data-theme', v), now);
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${now}, ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
  await tabThrough(page);
};
const heading = (page: Page, name: string) => page.getByRole('heading', { name });

test('Zwei Papiere finden, auf beide schreiben, neu laden, widerrufen', async ({ page }) => {
  test.setTimeout(90_000);
  const foreign: string[] = [];
  page.on('request', (r) => r.url().startsWith('http') && (!r.url().startsWith(APP) || r.method() !== 'GET') && foreign.push(r.url()));
  await open(page, 'platte');
  await axe(page);
  await give(page, TWO);
  await expect(heading(page, 'Zwei Papiere erkannt')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: /Liniertes Blatt 148 × 210 mm, 3,[12]° nach links gedreht/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Lage auf etwa 0,\d\smm genau/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Text auf diesem Blatt' }).pressSequentially('Für die Nachbarn', { delay: 5 });
  await page.getByRole('button', { name: 'Feld 1, leer' }).click();
  await expect(page.getByRole('button', { name: /Formular mit vier Feldern/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('textbox', { name: 'Text in Feld 1' })).toBeFocused();
  await page.keyboard.type('Lena Brandt');
  await expect(page.getByText('Zwei Texte')).toBeVisible();
  await expect(page.getByText(/^etwa\s\d+\s(s|min)$/)).toBeVisible();
  await axe(page);
  expect(foreign).toEqual([]);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(heading(page, 'Zwei Papiere erkannt')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Text auf diesem Blatt' })).toHaveValue('Für die Nachbarn');
  await expect(page.getByRole('button', { name: 'Feld 1: Lena Brandt' })).toBeVisible();
  await page.getByRole('button', { name: 'Für Bambu Suite ausgeben' }).click();
  await expect(page).toHaveURL(/ansicht=export/);
});

test('Überlappende Blätter: nachfragen, Größe vorgeben oder weglassen', async ({ page }) => {
  await open(page, 'platte', { theme: 'dunkel' });
  await give(page, { ...SCENES.find((s) => s.id === 'ueberlappt')!.shot, width: 1200 });
  await expect(heading(page, 'Liegt hier ein Papier?')).toBeVisible({ timeout: 40_000 });
  await axe(page);
  await page.getByRole('button', { name: 'Größe vorgeben' }).click();
  await page.getByRole('menuitem', { name: /A5 hoch/ }).click();
  await expect(heading(page, 'Ein Papier erkannt')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /A5 hoch 148 × 210 mm/ })).toBeVisible();
});

test('Ohne sichere Platte: Ecken ziehen, zurück oder nur das Papier nehmen', async ({ page }) => {
  await open(page, 'platte');
  await give(page, SCENES.find((s) => s.id === 'ohne-platte')!.shot);
  await expect(heading(page, 'Ecken der Platte')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: 'Ecken übernehmen' })).toBeEnabled();
  await axe(page);
  const corner = page.getByRole('button', { name: /oben links/i });
  const before = await corner.evaluate((e) => e.style.left);
  await corner.focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect(await corner.evaluate((e) => e.style.left)).not.toBe(before);
  await page.getByRole('button', { name: 'Die Platte ist nicht im Bild' }).click();
  await expect(heading(page, 'Nur das Papier im Bild')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Ecken übernehmen' }).click();
  await expect(page.getByText('Nur das Papier, ohne Lage')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/genau/)).toHaveCount(0);
});

test('Ein geschriebener Brief übernimmt die Lage des Blatts, Widerrufen nimmt sie zurück', async ({ page }) => {
  await page.goto(`${APP}/app/?ansicht=text`);
  await page.getByRole('button', { name: /Text (hinzufügen|schreiben)/ }).click();
  await page.locator('textarea').fill('Liebe Oma');
  await page.waitForTimeout(900);
  await page.goto(`${APP}/app/?ansicht=platte`);
  await give(page, SCENES.find((s) => s.id === 'gedreht')!.shot);
  await expect(page.getByText('Dein Entwurf liegt auf diesem Papier, so wie es im Foto liegt.')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: /A4 hoch 210 × 297 mm, [67],\d° nach rechts gedreht/ })).toBeVisible();
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(heading(page, 'Papier auf der Platte fotografieren')).toBeVisible();
});

test('Lage einmessen: Datei laden, messen, übernehmen, widerrufen', async ({ page }) => {
  await open(page, 'einmessen');
  await axe(page);
  await page.getByRole('button', { name: 'Das Blatt liegt' }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Kreuz für Bambu Suite laden' }).click();
  expect((await file).suggestedFilename()).toBe('Handschrift Messkreuz.lac');
  await expect(heading(page, 'Wie weit ist die Mitte des Kreuzes vom Rand weg?')).toBeVisible();
  const take = page.getByRole('button', { name: 'Versatz übernehmen' });
  await expect(take).toBeDisabled();
  await page.getByRole('textbox', { name: 'vom linken Rand' }).fill('90');
  await page.getByRole('textbox', { name: 'vom oberen Rand' }).fill('59,4');
  await expect(page.getByText(/mehr als 20 mm Versatz/)).toBeVisible();
  await page.getByRole('textbox', { name: 'vom linken Rand' }).fill('40,8');
  await expect(page.getByText(/Ab jetzt rückt alles 0,8\smm nach links und 0,6\smm nach unten\./)).toBeVisible();
  await axe(page);
  await take.click();
  await expect(page.getByText('Versatz übernommen.')).toBeVisible();
  await page.goto(`${APP}/app/?ansicht=einmessen`);
  await expect(page.getByText(/Alles rückt 0,8\smm nach links und 0,6\smm nach unten\./)).toBeVisible();
  await page.getByRole('button', { name: 'Versatz zurücksetzen' }).click();
  await expect(page.getByText(/Zuletzt eingemessen/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(page.getByText(/Zuletzt eingemessen/)).toBeVisible();
});
