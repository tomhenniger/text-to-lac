import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { APP, expect } from './fixtures.ts';

export const BRIEF = fileURLToPath(new URL('../fixtures/brief.handschrift', import.meta.url));
export type Settings = Partial<{ mode: 'simple' | 'pro'; theme: 'hell' | 'dunkel'; lang: 'de' | 'en'; writingLang: 'de' | 'en'; panelWidth: number }>;

export async function open(page: Page, settings: Settings = {}, query = ''): Promise<void> {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify(settings));
  await page.goto(`${APP}/app/${query}`);
  await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
}
/** Erst wenn der alte Bildschirm gegangen ist, gibt es jeden Knopf nur noch einmal. */
export const settled = (page: Page): Promise<void> => expect.poll(() => page.locator('.ui-screen').count()).toBeLessThan(2);

type File = string | { name: string; mimeType: string; buffer: Buffer };
export async function openFile(page: Page, file: File, name: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+o');
  await (await chooser).setFiles(file);
  await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  await settled(page);
}
export async function openBrief(page: Page, settings: Settings = {}): Promise<void> {
  await open(page, settings);
  await openFile(page, BRIEF, 'Brief an Oma');
}
/** Projektdatei „Rezept“, A4 hoch: Der Text beginnt so weit oben, dass der Stift dort nicht hinkommt. */
export function recipeFile(text: string): File {
  const layer = {
    id: 'rezept', name: 'Rezept', visible: true, locked: false, transform: { x: 25, y: 12, scale: 1, rotation: 0 }, pen: { color: '#23408f', width: 0.5 }, process: 'draw',
    type: 'text', text, fontId: 'EMSAllure', size: 5, width: null, align: 'left', lineHeight: 1.8, letterSpacing: 0, wordSpacing: 1, slant: 0, connect: 0, seed: 1, onRuling: false, arrange: 'lines',
    variation: { rotation: 0, size: 0, baseline: 0, spacing: 0, drift: 0, wobble: 0, slant: 0 }, circle: { radius: 30, inside: false, repeat: false }, lineOffsets: [], glyphOverrides: [],
  };
  const doc = { format: 'handschrift-doc', version: 2, id: 'rezept', name: 'Rezept', paper: { preset: 'A4', w: 210, h: 297, ruling: 'none', rulingSpacing: 9, rulingTop: 20, matX: 45, matY: 1.5 }, machine: 'A2L', resolution: 4, layers: [layer], underlay: null };
  return { name: 'rezept.handschrift', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'handschrift-project', version: 2, savedAt: '2026-12-27T00:00:00.000Z', docs: [doc], fonts: [], assets: [] })) };
}

/** Alle Blenden stehen. Erst zwei Bilder abwarten: Was sich eben geändert hat, beginnt seine Blende mit dem nächsten Bild. */
export const still = async (page: Page): Promise<void> => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity));
};
/** Keine ernsten Befunde von axe, sobald alle Blenden stehen. */
export async function accessible(page: Page): Promise<void> {
  await settled(page);
  await still(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}
