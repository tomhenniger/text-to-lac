import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { APP, expect, test } from './fixtures.ts';
import { writeCells } from './pen.ts';

const MINIMUM = [...'abcdefghijklmnopqrstuvwxyzß.,!?'];
type Settings = Partial<{ mode: 'simple' | 'pro'; theme: 'hell' | 'dunkel'; lang: 'de' | 'en'; writingLang: 'de' | 'en' }>;

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const open = async (page: Page, query: string, settings: Settings = {}): Promise<void> => {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify(settings));
  await page.goto(`${APP}/app/${query}`);
  await expect(page.locator('.ui-screen[data-state="in"] h1')).toBeVisible();
};
const axe = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
};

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
