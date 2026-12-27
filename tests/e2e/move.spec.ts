import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures.ts';
import { open, settled } from './helpers.ts';

/** Ebenen im Pro-Modus auswählen und ziehen, ohne vorher das Werkzeug wechseln zu müssen. */

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

type Spot = readonly [number, number];
type Pointer = 'mouse' | 'pen' | 'touch';
const HOUSE = fileURLToPath(new URL('../../src/ui/foto-haus.jpg', import.meta.url));

/** Zieht über das Blatt, mit Maus, Pencil oder Finger. `drop: false` hält am Ende fest. */
async function drag(page: Page, from: Spot, to: Spot, pointer: Pointer = 'mouse', drop = true): Promise<void> {
  const path = [0.1, 0.4, 0.7, 1].map((k): Spot => [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]);
  if (pointer === 'mouse') {
    await page.mouse.move(...from);
    await page.mouse.down();
    for (const p of path) await page.mouse.move(...p);
    if (drop) await page.mouse.up();
    return;
  }
  await page.evaluate(
    async ([type, all]) => {
      const host = document.querySelector<HTMLElement>('.ui-canvas')!;
      host.setPointerCapture = () => undefined;
      const send = (name: string, [x, y]: Spot): boolean => document.querySelector('.ui-overlay')!.dispatchEvent(new PointerEvent(name, { pointerId: 20, pointerType: type, clientX: x, clientY: y, button: name === 'pointermove' ? -1 : 0, buttons: name === 'pointerup' ? 0 : 1, bubbles: true }));
      send('pointerdown', all[0]!);
      for (const p of all.slice(1)) {
        await new Promise(requestAnimationFrame);
        send('pointermove', p);
      }
      await new Promise(requestAnimationFrame);
      send('pointerup', all.at(-1)!);
    },
    [pointer, [from, ...path]] as const,
  );
}
const tap = (page: Page, at: Spot, pointer: Pointer = 'mouse'): Promise<void> => drag(page, at, at, pointer);

const sheet = (page: Page) => page.getByRole('application');
const row = (page: Page, name: string | RegExp) => page.getByRole('treegrid').getByRole('row', { name });
const tool = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const writing = (page: Page) => page.getByRole('textbox', { name: /^Text in/ });
const place = async (page: Page): Promise<Spot> => {
  const [x, y] = await Promise.all(['X', 'Y'].map((n) => page.getByRole('spinbutton', { name: n, exact: true }).inputValue()));
  return [Number.parseFloat(x!.replace(',', '.')), Number.parseFloat(y!.replace(',', '.'))];
};
const moved = (page: Page, from: Spot): Promise<void> =>
  expect.poll(async () => { const [x, y] = await place(page); return x - from[0] > 10 && y - from[1] > 10; }).toBe(true);
/** Wie oft im Verlauf eine Ebene verschoben wurde. */
const moves = async (page: Page): Promise<number> => {
  await page.getByRole('tab', { name: 'Verlauf' }).click();
  const list = page.getByRole('list', { name: 'Verlauf' });
  await expect(list).toBeVisible();
  return list.getByRole('button', { name: /verschoben/ }).count();
};

const begin = async (page: Page): Promise<void> => {
  await open(page, { mode: 'pro', lang: 'de' });
  await expect(tool(page, 'Auswahl')).toBeVisible();
};
/** Schreibt an eine Stelle und liefert die Schreibmarke am Anfang: Dort ist der linke Rand des Rahmens. */
async function write(page: Page, at: Spot, text: string): Promise<{ left: number; middle: number }> {
  await page.keyboard.press('t');
  await expect(sheet(page)).toHaveAttribute('data-tool', 'text');
  await tap(page, at);
  await expect(writing(page)).toBeFocused();
  await page.keyboard.type(text);
  await expect(writing(page)).toHaveValue(text);
  await expect(page.getByText(/^wird gezeichnet$/)).toHaveCount(0);
  const caret = await start(page);
  return { left: caret.x, middle: caret.y };
}
/** Stelle der Schreibmarke, wenn sie am Anfang steht. */
async function start(page: Page): Promise<{ x: number; y: number }> {
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.caret')).toBeVisible();
  const b = (await page.locator('.caret').boundingBox())!;
  return { x: b.x + 1, y: b.y + b.height / 2 };
}
const marked = (page: Page): Promise<number> => writing(page).evaluate((e: HTMLTextAreaElement) => e.selectionEnd - e.selectionStart);
const shapes = async (page: Page): Promise<void> => {
  await page.keyboard.press('u');
  await page.getByRole('button', { name: 'Auf das Blatt legen' }).click();
  await expect(row(page, /Höhenlinien/)).toBeVisible();
  await expect(page.getByText(/^wird gezeichnet$/)).toHaveCount(0);
  await expect.poll(() => place(page).catch(() => null)).not.toBeNull();
};

for (const pointer of ['mouse', 'pen', 'touch'] as const) {
  test(`Im offenen Text markiert Ziehen, am Rand verschiebt es die Ebene, ${pointer}`, async ({ page }) => {
    await begin(page);
    const { left, middle } = await write(page, [450, 300], 'Hallo Oma');
    await drag(page, [left + 14, middle], [left + 60, middle], pointer);
    await expect.poll(() => marked(page)).toBeGreaterThan(1);

    // Ein Druck auf den Rand ohne Ziehen setzt weiter die Schreibmarke.
    await tap(page, [left + 2, middle], pointer);
    await expect.poll(() => writing(page).evaluate((e: HTMLTextAreaElement) => [e.selectionStart, e.selectionEnd])).toEqual([0, 0]);
    // Außen am Rand, mit dem Finger auch weiter weg.
    await drag(page, [left - (pointer === 'touch' ? 18 : 7), middle], [left + 93, middle + 80], pointer);
    await expect(writing(page)).toBeFocused();
    await page.keyboard.type('Na, ');
    await expect(writing(page)).toHaveValue('Na, Hallo Oma');
    const now = await start(page);
    expect(now.x - left).toBeGreaterThan(80);
    expect(now.y - middle).toBeGreaterThan(60);
    expect(await moves(page)).toBe(1);
  });

  test(`Klick daneben führt zur Auswahl, danach zieht der erste Griff, ${pointer}`, async ({ page }) => {
    await begin(page);
    const { left, middle } = await write(page, [450, 300], 'Hallo Oma');
    await tap(page, [800, 600], pointer);
    await expect(writing(page)).toHaveCount(0);
    await expect(tool(page, 'Auswahl')).toHaveAttribute('aria-checked', 'true');
    await drag(page, [left + 14, middle], [left + 114, middle + 80], pointer);
    await expect(row(page, /Hallo|Text/)).toHaveAttribute('aria-selected', 'true');
    expect(await moves(page)).toBe(1);
  });

  test(`An einem anderen Text schreibt der Klick, Ziehen verschiebt, ${pointer}`, async ({ page }) => {
    await begin(page);
    const first = await write(page, [450, 300], 'Hallo');
    await page.keyboard.press('Escape');
    // Der frische Text bleibt ausgewählt.
    await expect(row(page, /Text/)).toHaveAttribute('aria-selected', 'true');
    const from = await place(page);
    const second = await write(page, [450, 550], 'Welt');
    await tap(page, [first.left + 14, first.middle], pointer);
    await expect(writing(page)).toHaveValue('Hallo');
    await expect(writing(page)).toBeFocused();
    await tap(page, [second.left + 14, second.middle], pointer);
    await expect(writing(page)).toHaveValue('Welt');
    await drag(page, [first.left + 14, first.middle], [first.left + 114, first.middle + 80], pointer);
    await expect(writing(page)).toHaveCount(0);
    await expect(row(page, /Text/).nth(1)).toHaveAttribute('aria-selected', 'true');
    await moved(page, from);
    expect(await moves(page)).toBe(1);
  });

  test(`Vom Schreiben direkt an eine andere Ebene, in einer Bewegung, ${pointer}`, async ({ page }) => {
    await begin(page);
    await shapes(page);
    const from = await place(page);
    await page.keyboard.press('Escape');
    await write(page, [900, 700], 'Hallo');
    await drag(page, [500, 400], [620, 500], pointer);
    await expect(row(page, /Höhenlinien/)).toHaveAttribute('aria-selected', 'true');
    await expect(tool(page, 'Auswahl')).toHaveAttribute('aria-checked', 'true');
    await moved(page, from);
  });

  test(`„Strich“ greift Text und Generator wie „Ebene“, ${pointer}`, async ({ page }) => {
    await begin(page);
    await shapes(page);
    const from = await place(page);
    await page.keyboard.press('Escape');
    await tool(page, 'Strich').click();
    await expect(sheet(page)).toHaveAttribute('data-tool', 'stroke');
    await drag(page, [500, 400], [620, 500], pointer);
    await expect(row(page, /Höhenlinien/)).toHaveAttribute('aria-selected', 'true');
    await moved(page, from);
    await page.keyboard.press('ControlOrMeta+z');
    expect(await place(page)).toEqual(from);
  });
}

test('⌘ zieht mitten im Text, Escape bringt zurück, Zeichen und Zeilen verschieben am Rand die Ebene', async ({ page }) => {
  await begin(page);
  const { left, middle } = await write(page, [450, 300], 'Hallo Oma');
  await page.mouse.move(left - 6, middle);
  await expect(sheet(page)).toHaveCSS('cursor', 'move');
  await page.mouse.move(left + 40, middle);
  await expect(sheet(page)).toHaveCSS('cursor', 'text');

  await page.keyboard.down('ControlOrMeta');
  await drag(page, [left + 40, middle], [left + 140, middle + 80]);
  await page.keyboard.up('ControlOrMeta');
  await expect(writing(page)).toBeFocused();
  const now = await start(page);
  expect(now.x - left).toBeGreaterThan(80);

  // Abgebrochen liegt der Text wieder da, und es wird weitergeschrieben.
  await drag(page, [now.x - 6, now.y], [now.x + 100, now.y + 100], 'mouse', false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(writing(page)).toBeFocused();
  const back = await start(page);
  expect(Math.hypot(back.x - now.x, back.y - now.y)).toBeLessThan(1);

  for (const [name, by] of [['Zeichen', 40], ['Zeilen', -40]] as const) {
    await tool(page, name).click();
    const at = [now.x - 6, now.y] as const;
    await drag(page, at, [at[0] + by, at[1] + by]);
    await expect(page.getByRole('button', { name: 'Alles zurücksetzen' })).toBeDisabled();
    [now.x, now.y] = [now.x + by, now.y + by];
  }
  await tool(page, 'Schreiben').click();
  expect(await moves(page)).toBeGreaterThan(1);
});

for (const [how, leave] of [
  ['V', (page: Page) => page.keyboard.press('v')],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
  ['Klick auf die Auswahl', (page: Page) => tool(page, 'Auswahl').click()],
  ['Zum Blatt', (page: Page) => page.getByRole('button', { name: 'Zum Blatt' }).click()],
] as const)
  test(`Nachzeichnen: ${how} führt aufs Blatt, die Ebene ist ausgewählt und ziehbar`, async ({ page }) => {
    await begin(page);
    await page.keyboard.press('n');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /^Bild wählen/ }).click();
    await (await chooser).setFiles(HOUSE);
    const compare = page.getByRole('region', { name: /^Foto und Zeichnung/ });
    await expect(compare).toBeVisible({ timeout: 30_000 });
    await settled(page);
    await expect(page.getByText(/^wird (gezeichnet|nachgezeichnet)/)).toHaveCount(0, { timeout: 30_000 });
    await leave(page);
    await expect(compare).toHaveCount(0);
    // Auch wenn der Fokus gerade in den Eigenschaften liegt, und aus den Ecken.
    await page.getByRole('button', { name: 'Ecken' }).click();
    await expect(compare).toBeVisible();
    await page.getByRole('switch', { name: 'Zweiter Strich als Schatten' }).click();
    await leave(page);
    await expect(compare).toHaveCount(0);

    await expect(row(page, /foto-haus/)).toHaveAttribute('aria-selected', 'true');
    const from = await place(page);
    await drag(page, [600, 450], [720, 550]);
    await moved(page, from);
  });

test('Ebenenliste: Ziehen ordnet um', async ({ page }) => {
  await begin(page);
  await shapes(page);
  await page.keyboard.press('Escape');
  await write(page, [900, 700], 'Hallo');
  await page.keyboard.press('Escape');
  const names = (): Promise<string[]> => page.getByRole('treegrid').getByRole('row').allInnerTexts();
  const before = await names();
  const [a, b] = [(await row(page, /Text/).boundingBox())!, (await row(page, /Höhenlinien/).boundingBox())!];
  await page.mouse.move(a.x + 120, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 120, a.y + a.height, { steps: 4 });
  await page.mouse.move(b.x + 120, b.y + b.height, { steps: 4 });
  await page.mouse.up();
  await expect.poll(names).toEqual(before.toReversed());
});
