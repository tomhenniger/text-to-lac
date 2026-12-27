import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { APP, expect, test } from './fixtures.ts';
import { still } from './helpers.ts';

const BRIEF = fileURLToPath(new URL('../fixtures/brief.handschrift', import.meta.url));
const nb = '\u00a0';
type Settings = Partial<{ mode: 'simple' | 'pro'; theme: 'hell' | 'dunkel'; lang: 'de' | 'en' }>;

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const open = async (page: Page, settings: Settings = {}, query = ''): Promise<void> => {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify(settings));
  await page.goto(`${APP}/app/${query}`);
  await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
};
/** Pro mit dem Brief aus den Entwürfen. */
const brief = async (page: Page, settings: Settings = {}): Promise<void> => {
  await open(page, { mode: 'pro', ...settings });
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+o');
  await (await chooser).setFiles(BRIEF);
  await expect(page.getByText(/^512 (Striche|strokes)$/)).toBeVisible();
};
/** Erst wenn der alte Bildschirm gegangen ist, gibt es jeden Knopf nur noch einmal. */
const settled = (page: Page): Promise<void> => expect(page.locator('.ui-screen')).toHaveCount(1);
const rows = (page: Page): Promise<string[]> => page.getByRole('treegrid').getByRole('row').allInnerTexts();
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name, exact: true });
const HOUSE = [1000, 560] as const;

for (const theme of ['hell', 'dunkel'] as const)
  for (const lang of ['de', 'en'] as const)
    test(`Start, Text und Pro ohne ernste Befunde von axe, ${theme}, ${lang}`, async ({ page }) => {
      const check = async (): Promise<void> => {
        // Mitten in einer Blende stimmen die Kontraste nicht.
        await settled(page);
        await still(page);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
      };
      await open(page, { theme, lang });
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await check();
      await page.getByRole('button', { name: { de: 'Text schreiben', en: 'Write text' }[lang] }).click();
      await page.getByLabel({ de: 'Dein Text', en: 'Your text' }[lang]).fill('Hallo');
      await check();
      await page.getByRole('radio', { name: 'Pro' }).click();
      await expect(page.getByRole('menubar')).toBeVisible();
      await page.getByRole('treegrid').getByRole('row').first().click();
      await check();
      await page.keyboard.press('ControlOrMeta+k');
      await check();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Shift+?');
      await expect(page.getByRole('dialog')).toBeVisible();
      await check();
    });

test('Text schreiben: tippen zeichnet, Rückgängig, Neuladen behält alles', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Text schreiben' }).click();
  await expect(page).toHaveURL(/ansicht=text/);
  const undo = page.getByRole('button', { name: /^Rückgängig|^Widerrufen/ });
  const text = page.getByLabel('Dein Text');
  await expect(text).toBeVisible();
  await settled(page);
  await expect(undo).toBeDisabled();
  await text.fill('Hallo Frau Brandt');
  await expect(undo).toBeEnabled();
  await page.getByRole('radio', { name: 'Pro' }).click();
  await expect(page.getByText(/^\d+ Striche$/)).toBeVisible();
  await expect(page.getByText(/^\d+ Striche$/)).not.toHaveText('0 Striche');
  // Zurück in Einfach steht derselbe Text da.
  await settled(page);
  await page.getByRole('radio', { name: 'Einfach' }).click();
  await expect(text).toHaveValue('Hallo Frau Brandt');
  await settled(page);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(text).toHaveValue('Hallo Frau Brandt');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Was möchtest du/);
});

test('Auswählen, ziehen, abbrechen, widerrufen', async ({ page }) => {
  await brief(page);
  await page.mouse.click(...HOUSE);
  const x = field(page, 'X');
  await expect(x).toHaveValue(`146,7${nb}mm`);
  const drag = async (): Promise<void> => {
    await page.mouse.move(...HOUSE);
    await page.mouse.down();
    await page.mouse.move(HOUSE[0] - 60, HOUSE[1] - 20, { steps: 6 });
  };
  await drag();
  await expect(x).not.toHaveValue(`146,7${nb}mm`);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(x).toHaveValue(`146,7${nb}mm`);
  await expect(page.getByRole('button', { name: /^Widerrufen|^Rückgängig/ })).toBeDisabled();
  await drag();
  await page.mouse.up();
  const moved = await x.inputValue();
  expect(moved).not.toBe(`146,7${nb}mm`);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(x).toHaveValue(`146,7${nb}mm`);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(x).toHaveValue(moved);
  await page.mouse.click(700, 800);
  await expect(x).toHaveCount(0);
});

test('Kopieren, einsetzen, duplizieren, löschen, Reihenfolge', async ({ page }) => {
  await brief(page);
  await page.mouse.click(...HOUSE);
  // Die Liste lädt nach dem Fenster.
  await expect(page.getByRole('treegrid').getByRole('row').first()).toBeVisible();
  const start = await rows(page);
  // Ohne Rechte auf die Systemzwischenablage: Der Browser reicht dieselben Ereignisse durch.
  await page.evaluate(() => {
    const data = new DataTransfer();
    dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, cancelable: true }));
    dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
  });
  await expect.poll(() => rows(page)).toHaveLength(start.length + 1);
  await page.keyboard.press('ControlOrMeta+j');
  await expect.poll(() => rows(page)).toHaveLength(start.length + 2);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => rows(page)).toEqual(start);
  await page.getByRole('row', { name: /Dachziegel/ }).click();
  await page.getByRole('menuitem', { name: 'Ebene', exact: true }).click();
  await page.getByRole('menuitem', { name: /Nach hinten/ }).click();
  await expect.poll(async () => (await rows(page)).map((r) => r.trim().split('\n')[0])).toEqual(['Unterschrift', 'Fachwerkhaus', 'Dachziegel', 'Brief', 'Datum']);
  // Der Fokus liegt noch auf der Menüleiste: Kürzel gelten trotzdem.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => rows(page)).toEqual(start);
});

test('Dateien fallen lassen: SVG wird Ebene, Unbekanntes meldet sich', async ({ page }) => {
  await open(page, { mode: 'pro' });
  const drop = (name: string, type: string, text: string): Promise<void> =>
    page.evaluate(([n, t, s]) => {
      const data = new DataTransfer();
      data.items.add(new File([s!], n!, { type: t! }));
      for (const kind of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(kind, { dataTransfer: data, bubbles: true, cancelable: true, clientX: 700, clientY: 450 }));
    }, [name, type, text]);
  await drop('haus.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="40mm" height="40mm" viewBox="0 0 40 40"><path d="M0 0H40V40H0Z" fill="none" stroke="#000"/></svg>');
  await expect(page.getByRole('row', { name: /haus/ })).toBeVisible();
  await expect(field(page, 'Breite')).toHaveValue(`120,0${nb}mm`);
  await drop('musik.xyz', '', 'nichts');
  await expect(page.locator('.ui-toast')).toContainText('musik.xyz');
  await expect.poll(() => rows(page)).toHaveLength(1);
});

test('Befehlssuche und Menüs nur mit der Tastatur', async ({ page }) => {
  await brief(page);
  await page.mouse.click(...HOUSE);
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Befehl suchen' });
  await expect(search).toBeFocused();
  await search.fill('links ausr');
  await expect(page.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(search).toHaveCount(0);
  await expect(field(page, 'X')).toHaveValue(`0,0${nb}mm`);
  // Eine Ebene über ihren Namen
  await page.keyboard.press('ControlOrMeta+k');
  await search.fill('unterschr');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('row', { name: /Unterschrift/ })).toHaveAttribute('aria-selected', 'true');
  // Menüleiste: Pfeile, Untermenü, Escape gibt den Fokus zurück
  const view = page.getByRole('menuitem', { name: 'Ansicht', exact: true });
  await page.getByRole('menuitem', { name: 'Datei', exact: true }).focus();
  for (const name of ['Bearbeiten', 'Ebene', 'Ansicht']) {
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeFocused();
  }
  await expect(view).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemcheckbox', { name: /Lineale/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(view).toBeFocused();
});

test('Umbenennen mit der Tastatur, Escape verwirft', async ({ page }) => {
  await brief(page);
  await page.mouse.click(...HOUSE);
  await page.keyboard.press('Enter');
  const name = page.getByRole('treegrid').getByRole('textbox');
  await expect(name).toBeFocused();
  await name.fill('Hütte');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('row', { name: /Fachwerkhaus/ })).toBeVisible();
  await page.mouse.click(...HOUSE);
  await page.keyboard.press('Enter');
  await name.fill('Hütte');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('row', { name: /Hütte/ })).toBeVisible();
});

test('Projekt umbenennen über seinen Namen', async ({ page }) => {
  await brief(page);
  await page.getByRole('button', { name: 'Brief an Oma' }).press('Enter');
  const field = page.getByRole('textbox', { name: 'Name des Projekts' });
  await expect(field).toBeFocused();
  await field.fill('Brief an Opa');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Brief an Opa', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('Brief an Opa');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
});

test('Sprache und Thema wechseln ohne Neuladen und bleiben', async ({ page }) => {
  await open(page, { mode: 'pro', theme: 'hell' });
  await page.getByRole('menuitem', { name: 'Ansicht', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Dunkles Thema' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dunkel');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.type('english');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'View', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dunkel');
});

test('Umbau: Leisten fahren, das Blatt bleibt, ein zweiter Klick kehrt um', async ({ page }) => {
  await brief(page);
  // Langsam genug, um mitten im Weg zu messen.
  await page.addStyleTag({ content: '.ui-edge { transition-duration: 4s !important; }' });
  const canvas = await page.locator('canvas').first().elementHandle();
  const bar = page.locator('.ui-pro-menu');
  const top = (): Promise<number> => bar.evaluate((el) => el.getBoundingClientRect().top);
  await page.getByRole('radio', { name: 'Einfach' }).click();
  await expect.poll(top).toBeLessThan(-4);
  const middle = await top();
  expect(middle).toBeGreaterThan(-36);
  await page.locator('.ui-screen[data-mode="simple"]').getByRole('radio', { name: 'Pro' }).click();
  // Kein Sprung beim Umkehren: gleich danach steht die Leiste noch in der Nähe.
  expect(await top()).toBeLessThan(-0.5);
  await expect.poll(top, { timeout: 15_000 }).toBe(0);
  await settled(page);
  expect(await canvas!.evaluate((el) => el.isConnected)).toBe(true);
});

test('Reduzierte Bewegung: Umbau blendet nur', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await brief(page);
  const moved = page.evaluate(
    () =>
      new Promise<number>((done) => {
        let most = 0;
        const end = performance.now() + 700;
        const step = (): void => {
          for (const el of document.querySelectorAll('.ui-edge')) {
            const m = new DOMMatrix(getComputedStyle(el).transform);
            most = Math.max(most, Math.abs(m.e), Math.abs(m.f));
          }
          if (performance.now() < end) requestAnimationFrame(step);
          else done(most);
        };
        step();
      }),
  );
  await page.getByRole('radio', { name: 'Einfach' }).click();
  expect(await moved).toBe(0);
  await settled(page);
});

test('Zurück im Browser führt durch die Ansichten', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Handschrift erfassen' }).click();
  await expect(page).toHaveURL(/ansicht=erfassen/);
  await expect(page.getByRole('heading', { level: 1, name: 'Wie viel magst du schreiben?' })).toBeAttached();
  await settled(page);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: /Was möchtest du/ })).toBeVisible();
  await settled(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Was möchtest du/);
});

test.describe('Telefon und iPad', () => {
  test.use({ hasTouch: true });
  for (const [name, width, height] of [['Telefon', 390, 844], ['iPad hoch', 834, 1194], ['iPad quer', 1194, 834]] as const)
    test(`${name}: nichts ragt heraus, Ziele sind groß genug`, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      const wide = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(await wide()).toBeLessThanOrEqual(0);
      await page.getByRole('button', { name: 'Text schreiben' }).tap();
      await page.getByLabel('Dein Text').fill('Hallo');
      await settled(page);
      expect(await wide()).toBeLessThanOrEqual(0);
      // Playwright meldet in WebKit keinen groben Zeiger; dort bleiben die Maße für die Maus.
      const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
      if (browserName === 'webkit' && !coarse) return;
      expect(coarse).toBe(true);
      const small = await page.evaluate(() => [...document.querySelectorAll('button, [role="radio"], textarea')].flatMap((el) => { const b = el.getBoundingClientRect(); return b.width && b.height < 44 ? [`${el.textContent || el.getAttribute('aria-label')}: ${b.height}`] : []; }));
      expect(small).toEqual([]);
    });
});
