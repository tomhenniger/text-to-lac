import type { Page } from '@playwright/test';
import type { Point, Transform } from '../../src/engine/types.ts';
import type { SheetView } from '../../src/ui/canvas/index.ts';
import { BAUSTEINE, expect, test } from './fixtures.ts';

interface State {
  view: SheetView;
  items: { id: string; transform: Transform }[];
  selection: string[];
  guides: { x: number[]; y: number[] };
}
declare global {
  interface Window {
    canvas: State;
  }
}
const open = async (page: Page, query = '?punkte=2000'): Promise<void> => {
  await page.goto(BAUSTEINE + query);
  await page.waitForFunction(() => 'canvas' in window && window.canvas.view.w > 0);
  await page.waitForTimeout(100);
};
const at = (page: Page, p: Point): Promise<Point> => page.evaluate((q) => window.canvas.view.toScreen(q), p);
const lay = (page: Page, id: string): Promise<Transform> => page.evaluate((i) => window.canvas.items.find((x) => x.id === i)!.transform, id);
const selection = (page: Page): Promise<string[]> => page.evaluate(() => window.canvas.selection);
const pull = async (page: Page, from: Point, to: Point, drop = true): Promise<void> => {
  const [a, b] = [await at(page, from), await at(page, to)];
  await page.mouse.move(...a);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8);
  if (drop) await page.mouse.up();
};
/** Mitte der Welle: leerer Teil des Rahmens. */
const WAVE: Point = [70, 32];

test('auswählen, dazunehmen, aufziehen, abwählen', async ({ page }) => {
  await open(page);
  await page.mouse.click(...(await at(page, WAVE)));
  expect(await selection(page)).toEqual(['welle']);
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await at(page, [205, 55])));
  await page.keyboard.up('Shift');
  expect(await selection(page)).toEqual(['welle', 'gedreht']);
  await page.keyboard.press('Escape');
  expect(await selection(page)).toEqual([]);
  await pull(page, [5, 5], [140, 60]);
  expect(await selection(page)).toEqual(['welle']);
  // Gesperrte Ebenen lassen sich nicht greifen.
  await page.mouse.click(...(await at(page, [278, 186])));
  expect(await selection(page)).toEqual([]);
  await page.mouse.dblclick(...(await at(page, WAVE)));
  await expect(page.locator('output')).toHaveText('welle');
});

test('verschieben rastet ein, Escape bringt zurück, Pfeile rücken', async ({ page }) => {
  await open(page);
  // Mitte der Ebene (70 | 32) kurz vor die Blattmitte (148,5).
  await pull(page, WAVE, [148.9, 40]);
  expect((await lay(page, 'welle')).x).toBeCloseTo(108.5, 1);
  await pull(page, [148.5, 40], [100, 80], false);
  expect((await lay(page, 'welle')).x).not.toBeCloseTo(108.5, 1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await lay(page, 'welle')).x).toBeCloseTo(108.5, 1);
  const before = await lay(page, 'welle');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ArrowLeft');
  const after = await lay(page, 'welle');
  expect([after.x - before.x, after.y - before.y].map((v) => Math.round(v * 100) / 100)).toEqual([-1, 10]);
});

test('Griffe: Ecke skaliert um die Gegenecke, außerhalb dreht, auch bei gedrehter Ebene', async ({ page }) => {
  await open(page);
  await page.mouse.click(...(await at(page, [205, 55])));
  const t = await lay(page, 'gedreht');
  const box = await page.evaluate(() => {
    const i = window.canvas.view.props!.items.find((x) => x.id === 'gedreht')!;
    const pts = i.groups.flatMap((g) => g.strokes).flat();
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  });
  const place = (u: Transform, [x, y]: Point): Point => {
    const a = (u.rotation * Math.PI) / 180;
    return [u.x + u.scale * (x * Math.cos(a) - y * Math.sin(a)), u.y + u.scale * (x * Math.sin(a) + y * Math.cos(a))];
  };
  const [corner, anchor] = [place(t, [box.maxX, box.maxY]), place(t, [box.minX, box.minY])];
  await pull(page, corner, [(corner[0] + anchor[0]) / 2, (corner[1] + anchor[1]) / 2]);
  const half = await lay(page, 'gedreht');
  expect(half.scale).toBeCloseTo(t.scale / 2, 1);
  expect(place(half, [box.minX, box.minY])[0]).toBeCloseTo(anchor[0], 1);
  const c = place(half, [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2]);
  const e = place(half, [box.maxX, box.minY]);
  const out: Point = [e[0] + 3.5, e[1] - 3];
  await pull(page, out, [c[0] + (out[0] - c[0]) * 0.02 + 20, c[1] + 25]);
  const turned = await lay(page, 'gedreht');
  expect(turned.rotation).toBeGreaterThan(30);
  const c2 = place(turned, [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2]);
  expect(Math.hypot(c2[0] - c[0], c2[1] - c[1])).toBeLessThan(0.05);
});

test('Zoom hält die Stelle unter dem Zeiger, Leertaste schiebt', async ({ page }) => {
  await open(page);
  // Der Zeiger meldet ganze Pixel.
  const p = (await at(page, WAVE)).map(Math.round) as Point;
  const spot = await page.evaluate((s) => window.canvas.view.toSheet(s), p);
  await page.mouse.move(...p);
  await page.keyboard.down('Control');
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -20);
  await page.keyboard.up('Control');
  await page.waitForTimeout(100);
  const q = await at(page, spot);
  expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeLessThan(1);
  const zoom = await page.evaluate(() => window.canvas.view.camera.scale);
  expect(zoom).toBeGreaterThan(5);
  await page.keyboard.down('Space');
  await page.mouse.down();
  await page.mouse.move(p[0] + 60, p[1] + 30);
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.keyboard.up('Space');
  const r = await at(page, spot);
  expect([Math.round(r[0] - q[0]), Math.round(r[1] - q[1])]).toEqual([60, 30]);
  expect(await selection(page)).toEqual([]);
});

test('Hilfslinie aus dem Lineal ziehen und zurückwerfen', async ({ page }) => {
  await open(page);
  await page.mouse.move(400, 8);
  await page.mouse.down();
  const [, y] = await at(page, [0, 60]);
  await page.mouse.move(400, y, { steps: 5 });
  await page.mouse.up();
  const y1 = (await page.evaluate(() => window.canvas.guides)).y;
  expect(y1).toHaveLength(1);
  expect(y1[0]).toBeCloseTo(60, 0);
  await page.mouse.move(400, y);
  await page.mouse.down();
  await page.mouse.move(400, 5, { steps: 5 });
  await page.mouse.up();
  expect((await page.evaluate(() => window.canvas.guides)).y).toEqual([]);
});

/** Zwei Finger, wie sie der Browser meldet. */
const fingers = (page: Page, steps: [Point, Point][]): Promise<void> =>
  page.evaluate(async (all) => {
    const target = document.querySelector('.ui-overlay')!;
    const host = document.querySelector<HTMLElement>('.ui-canvas')!;
    host.setPointerCapture = () => undefined;
    const send = (type: string, id: number, [x, y]: [number, number]): boolean => target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: 1, bubbles: true }));
    all.forEach((s, i) => s.forEach((p, k) => send(i ? 'pointermove' : 'pointerdown', k + 10, p)));
    await new Promise((r) => setTimeout(r, 120));
    all.at(-1)!.forEach((p, k) => send('pointerup', k + 10, p));
  }, steps);

test('zwei Finger zoomen und schieben zugleich', async ({ page }) => {
  await open(page);
  const mid: Point = [500, 400];
  const spot = await page.evaluate((p) => window.canvas.view.toSheet(p), mid);
  const before = await page.evaluate(() => window.canvas.view.camera.scale);
  await fingers(page, [[[400, 400], [600, 400]], [[350, 420], [650, 420]], [[300, 440], [700, 440]]]);
  const after = await page.evaluate(() => window.canvas.view.camera.scale);
  expect(after / before).toBeCloseTo(2, 1);
  const now = await at(page, spot);
  expect(Math.hypot(now[0] - 500, now[1] - 440)).toBeLessThan(2);
  expect(await selection(page)).toEqual([]);
});

test('scharf: Nach dem Zoomen steht das Bild ohne Vergrößerung', async ({ page }) => {
  await open(page, '?punkte=50000');
  await page.evaluate(() => window.canvas.view.zoomTo(20, [500, 400]));
  await page.waitForTimeout(1500);
  const matrix = await page.evaluate(() => [...document.querySelectorAll<HTMLCanvasElement>('.ui-ink-layer canvas:not([hidden])')].map((c) => new DOMMatrix(getComputedStyle(c).transform).a));
  expect(matrix).toEqual([1]);
});
