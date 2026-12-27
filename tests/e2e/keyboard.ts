import type { Page } from '@playwright/test';
import { expect } from './fixtures.ts';

/** Geht die Ansicht mit Tab durch: Jedes sichtbare, aktive Bedienelement muss erreichbar sein und den Fokus zeigen. */
export async function tabThrough(page: Page): Promise<void> {
  const wanted = await page.evaluate(() => {
    const root = document.querySelector('[role="dialog"]') ?? document;
    const all = [...root.querySelectorAll<HTMLElement>('button, a[href], input, textarea, select, [tabindex]')].filter((e) => {
      const alone = e.getAttribute('role') !== 'radio' || e.getAttribute('aria-checked') === 'true';
      return alone && e.tabIndex >= 0 && !e.matches(':disabled') && !e.closest('[inert], [aria-hidden="true"]') && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0;
    });
    all.forEach((e, i) => (e.dataset.tab = String(i)));
    // Fester Anfang: Ohne Fokus verlässt Tab in WebKit manchmal gleich die Seite.
    all[0]?.focus();
    return all.map((e) => e.getAttribute('aria-label') ?? (e.textContent.trim().slice(0, 40) || `${e.tagName} ${e.className}`));
  });
  const notice = await page.locator('.ui-toast [data-tab]').evaluateAll((l) => l.map((e) => Number((e as HTMLElement).dataset.tab)));
  // Safari springt mit Tab nur Textfelder an, mit Wahltaste alles.
  const key = page.context().browser()!.browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab';
  const seen = new Set([0]);
  const blind = new Set<string>();
  for (let i = 0; i < wanted.length * 2 + 10 && seen.size < wanted.length; i++) {
    await page.keyboard.press(key);
    const at = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      return { tab: e.dataset.tab, ring: e.matches(':focus-visible') };
    });
    if (at.tab === undefined) continue;
    seen.add(Number(at.tab));
    if (!at.ring) blind.add(wanted[Number(at.tab)]!);
  }
  // Ein Hinweis verschwindet von selbst. War er weg, bevor Tab bei ihm ankam, fehlt nichts.
  if (!(await page.locator('.ui-toast').count())) notice.forEach((i) => seen.add(i));
  expect({ unerreichbar: wanted.filter((_, i) => !seen.has(i)), ohneRing: [...blind] }).toEqual({ unerreichbar: [], ohneRing: [] });
}
