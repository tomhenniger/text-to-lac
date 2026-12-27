import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { BAUSTEINE, expect, test } from './fixtures.ts';

const open = async (page: Page, query = ''): Promise<Locator> => {
  await page.goto(BAUSTEINE + query);
  await page.evaluate(() => document.fonts.ready);
  // Der dichte Block „Pro“, voll bedienbar.
  return page.locator('#pro + div');
};
const drag = async (page: Page, el: Locator, dx: number, dy: number, at?: { x: number; y: number }): Promise<void> => {
  await el.scrollIntoViewIfNeeded();
  const b = (await el.boundingBox())!;
  const [x, y] = [b.x + (at?.x ?? b.width / 2), b.y + (at?.y ?? b.height / 2)];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10);
};
const mm = (n: string): string => `${n}\u00a0mm`;
const order = (el: Locator): Promise<string[]> => el.getByRole('treegrid').getByRole('row').allInnerTexts();

for (const theme of ['hell', 'dunkel'])
  test(`Bausteine ohne ernste Befunde von axe, ${theme}`, async ({ page }) => {
    await open(page, `?thema=${theme}`);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });

test('Zahlenfeld: tippen, Pfeile, ziehen, Grenze, Escape', async ({ page }) => {
  const pro = await open(page);
  const x = pro.getByRole('spinbutton', { name: 'X' });
  await x.click();
  await x.fill('99.5');
  await x.press('Enter');
  await expect(x).toHaveValue(mm('99,5'));
  await x.focus();
  await x.press('Shift+ArrowUp');
  await expect(x).toHaveValue(mm('100,5'));
  await x.fill('412');
  await expect(pro.getByRole('alert')).toHaveText('Höchstens 300\u00a0mm');
  await x.press('Escape');
  await expect(x).toHaveValue(mm('100,5'));
  await expect(x).not.toBeFocused();
  await drag(page, x, 40, 0);
  await page.mouse.up();
  expect(Number.parseFloat((await x.inputValue()).replace(',', '.'))).toBeGreaterThan(101);
  const before = await x.inputValue();
  await drag(page, x, 60, 0);
  await page.keyboard.press('Escape');
  await expect(x).toHaveValue(before);
  await page.mouse.up();
});

test('Regler: Tastatur, Klick auf die Schiene, Eingabe', async ({ page }) => {
  const pro = await open(page);
  const s = pro.getByRole('slider', { name: 'Glätten' }).first();
  await s.focus();
  await s.press('ArrowRight');
  await expect(s).toHaveAttribute('aria-valuenow', '36');
  await s.press('End');
  await expect(s).toHaveAttribute('aria-valuenow', '100');
  const b = (await s.boundingBox())!;
  await s.click({ position: { x: b.width / 4, y: b.height / 2 } });
  await expect(s).toHaveAttribute('aria-valuenow', '25');
  await s.press('Enter');
  await pro.getByRole('textbox', { name: 'Glätten' }).fill('42');
  await page.keyboard.press('Enter');
  await expect(s).toHaveAttribute('aria-valuenow', '42');
  await expect(s).toBeFocused();
});

test('Menüs, Liste und Dialog gehen ganz mit der Tastatur', async ({ page }) => {
  const pro = await open(page);
  await pro.getByRole('button', { name: 'Menü' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Duplizieren' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pro.getByRole('button', { name: 'Menü' })).toBeFocused();
  const paper = pro.getByRole('button', { name: /^Papier/ });
  await paper.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemradio', { name: /^A4/ })).toBeFocused();
  await page.keyboard.type('Po');
  await expect(page.getByRole('menuitemradio', { name: /^Postkarte/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(paper).toContainText('Postkarte');
  await pro.getByRole('button', { name: 'Dialog' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(pro.getByRole('button', { name: 'Dialog' })).toBeFocused();
  await pro.getByText('Rechtsklick').click({ button: 'right' });
  await expect(page.getByRole('menuitemcheckbox', { name: 'Lineale' })).toBeVisible();
});

test('Ebenen umordnen: ziehen, abbrechen, Tastatur', async ({ page }) => {
  const pro = await open(page);
  const row = pro.getByRole('row', { name: 'Brief' });
  await drag(page, row, 0, 70);
  await page.mouse.up();
  await expect.poll(() => order(pro)).toEqual(['Haus', 'Unterschrift', 'Brief', 'Rahmen', 'Foto']);
  await drag(page, row, 0, 70);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await order(pro)).toEqual(['Haus', 'Unterschrift', 'Brief', 'Rahmen', 'Foto']);
  await row.focus();
  for (const k of ['Space', 'ArrowUp', 'ArrowUp', 'Space']) await page.keyboard.press(k);
  expect(await order(pro)).toEqual(['Brief', 'Haus', 'Unterschrift', 'Rahmen', 'Foto']);
  await expect(row).toBeFocused();
});

/** Waagerechte Lage der Marke, während alle Bewegungen bei `t` ms angehalten sind. */
const markerAt = (group: Locator, t: number): Promise<number> =>
  group.evaluate((g, time) => {
    const mark = g.firstElementChild!;
    for (const a of mark.getAnimations()) {
      a.pause();
      a.currentTime = time;
    }
    return mark.getBoundingClientRect().x;
  }, t);

test('Umschalter: Die Marke fährt, und Umkehren geht mitten im Weg weiter', async ({ page }) => {
  const pro = await open(page);
  const group = pro.getByRole('radiogroup', { name: 'Ausrichtung' });
  const left = await markerAt(group, 0);
  await group.getByRole('radio', { name: 'Rechts' }).evaluate((b) => (b as HTMLElement).click());
  const path = [];
  for (const t of [0, 40, 80, 120]) path.push(await markerAt(group, t));
  expect(path[0]).toBeCloseTo(left, 0);
  for (let i = 1; i < path.length; i++) expect(path[i]).toBeGreaterThan(path[i - 1]!);
  // Umkehren bei 80 ms: Der neue Weg beginnt dort, wo die Marke gerade steht.
  const middle = await markerAt(group, 80);
  await group.getByRole('radio', { name: 'Links' }).evaluate((b) => (b as HTMLElement).click());
  expect(Math.abs((await markerAt(group, 0)) - middle)).toBeLessThan(2);
  expect(await markerAt(group, 60)).toBeLessThan(middle);
});

test.describe('mit weniger Bewegung', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('steht die Marke sofort am Ziel', async ({ page }) => {
    const pro = await open(page);
    const group = pro.getByRole('radiogroup', { name: 'Ausrichtung' });
    await group.getByRole('radio', { name: 'Rechts' }).evaluate((b) => (b as HTMLElement).click());
    const x = await markerAt(group, 0);
    expect(x).toBeCloseTo((await group.getByRole('radio', { name: 'Rechts' }).boundingBox())!.x, 0);
  });
});
