import { expect, test } from './fixtures.ts';
import { accessible, open, openFile, recipeFile, still } from './helpers.ts';

/** Wo der Stift nicht hinkommt: Schraffur, Maß, Hinweis und Schalter in beiden Modi. */
test.use({ locale: 'de-DE', viewport: { width: 1360, height: 860 } });
const DEAD = '[data-testid="tote-zonen"]';

for (const mode of ['simple', 'pro'] as const)
  test(`A4 ohne Foto zeigt hinten den Streifen, lässt sich abschalten und bleibt aus: ${mode}`, async ({ page }) => {
    await open(page, { mode, lang: 'de', theme: mode === 'pro' ? 'dunkel' : 'hell' }, mode === 'simple' ? '?ansicht=text' : '');
    const dead = page.locator(DEAD);
    await expect(dead).toContainText('Hier kommt der Stift nicht hin');
    await expect(dead).toContainText(/4[34]\smm/);
    await accessible(page);
    // Nichts daran nimmt Klicks an.
    expect(await dead.evaluate((e) => [e, ...e.querySelectorAll('*')].every((x) => getComputedStyle(x).pointerEvents === 'none'))).toBe(true);
    if (mode === 'simple') {
      await page.getByRole('button', { name: /Text (hinzufügen|schreiben)/ }).click();
      await page.locator('textarea').fill('Hallo');
      await page.getByRole('button', { name: 'Platz auf dem Blatt' }).click();
      await page.getByRole('switch', { name: 'Zeigen, wo der Stift nicht hinkommt' }).click();
    } else {
      await page.getByRole('menuitem', { name: 'Ansicht' }).click();
      await page.getByRole('menuitemcheckbox', { name: 'Zeigen, wo der Stift nicht hinkommt' }).click();
    }
    await expect(dead).toHaveCount(0);
    await page.waitForTimeout(900);
    await page.reload();
    await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
    await still(page);
    await expect(dead).toHaveCount(0);
  });

test('Tinte im toten Bereich: roter Strich, Hinweis mit Weg, „So anlegen“ hilft, Widerrufen nimmt es zurück', async ({ page }) => {
  await open(page, { mode: 'pro', lang: 'de' });
  await openFile(page, recipeFile('Zwei Eier, etwas Mehl'), 'Rezept');
  const hint = page.locator('.ui-dead-hint');
  await expect(hint).toContainText(/Papier .* (schieben|anlegen), dann erreicht der Stift/);
  await still(page);
  const red = () => page.evaluate(() => [...document.querySelectorAll('canvas')].reduce((n, c) => {
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width || 1, c.height || 1);
    for (let i = 0; i < data.length; i += 4) if (data[i]! > 150 && data[i + 1]! < 90 && data[i + 2]! < 90 && data[i + 3]! > 200) n++;
    return n;
  }, 0));
  await expect.poll(red).toBeGreaterThan(50);
  await accessible(page);
  await hint.getByRole('button', { name: 'So anlegen' }).click();
  await expect(hint).toHaveCount(0);
  await expect.poll(red).toBeLessThan(20);
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(hint).toBeVisible();
  await hint.getByRole('button', { name: 'Hinweis ausblenden' }).click();
  await expect(hint).toHaveCount(0);
});

test('Auf Englisch und auf dem Telefon', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page, { mode: 'simple', lang: 'en', theme: 'dunkel' }, '?ansicht=text');
  await expect(page.locator(DEAD)).toContainText('The pen can’t reach here');
  await accessible(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
