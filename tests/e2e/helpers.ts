import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { APP, expect } from './fixtures.ts';

export const BRIEF = fileURLToPath(new URL('../fixtures/brief.handschrift', import.meta.url));
export type Settings = Partial<{ mode: 'simple' | 'pro'; theme: 'hell' | 'dunkel'; lang: 'de' | 'en' }>;

export async function open(page: Page, settings: Settings = {}, query = ''): Promise<void> {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify(settings));
  await page.goto(`${APP}/app/${query}`);
  await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
}
/** Erst wenn der alte Bildschirm gegangen ist, gibt es jeden Knopf nur noch einmal. */
export const settled = (page: Page): Promise<void> => expect(page.locator('.ui-screen')).toHaveCount(1);

export async function openBrief(page: Page, settings: Settings = {}): Promise<void> {
  await open(page, settings);
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+o');
  await (await chooser).setFiles(BRIEF);
  await expect(page.getByRole('button', { name: 'Brief an Oma', exact: true })).toBeVisible();
  await settled(page);
}

/** Keine ernsten Befunde von axe, sobald alle Blenden stehen. */
export async function accessible(page: Page): Promise<void> {
  await settled(page);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}
