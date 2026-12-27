import type { Page } from '@playwright/test';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { simplify } from '../../src/engine/geometry.ts';

const hand = loadBuiltinFont('EMSFelix')!;
/** Striche der Beispielhand, Versalhöhe 700, y nach oben. */
export const handOf = async (key: string): Promise<Stroke[]> => (await hand).glyphs.get(key)?.[0]?.strokes ?? [];

/** Schreibt Zeichen mit der Maus in ihre Kästchen. */
export async function writeCells(page: Page, keys: readonly string[]): Promise<void> {
  for (const key of keys) {
    const cell = page.getByRole('list', { name: /Übungsblatt|Practice sheet/ }).getByRole('listitem').filter({ has: page.locator('.cap-key', { hasText: new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first();
    const box = (await cell.boundingBox())!;
    await writeAt(page, await handOf(key), [box.x + box.width * 0.3, box.y + box.height * 0.69], (box.height * 0.34) / 700);
  }
}
export async function writeAt(page: Page, strokes: readonly Stroke[], [x0, y0]: Point, scale: number, tolerance = 12): Promise<void> {
  for (const s of strokes) {
    const pts = simplify(s, tolerance).map(([x, y]): Point => [x0 + x * scale, y0 - y * scale]);
    await page.mouse.move(...pts[0]!);
    await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(...p);
    await page.mouse.up();
  }
}
