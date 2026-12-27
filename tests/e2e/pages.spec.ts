import { gzipSync } from 'node:zlib';
import { APP, expect, HARNESS, test } from './fixtures.ts';

test.use({ locale: 'de-DE' });

for (const path of ['/', '/app/'])
  test(`${path} lädt ohne Fehler und nur von hier`, async ({ page }) => {
    const foreign: string[] = [];
    page.on('request', (r) => !r.url().startsWith(APP) && foreign.push(r.url()));
    await page.goto(APP + path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain("script-src 'self'");
    expect(foreign).toEqual([]);
  });

for (const old of ['studio', 'handschrift', 'bild', 'misc'])
  test(`alte Adresse /app/${old}.html leitet weiter`, async ({ page }) => {
    await page.goto(`${APP}/app/${old}.html`);
    await page.waitForURL(`${APP}/app/**`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/app/');
  });

test('die Weiterleitung behält Parameter und Anker', async ({ page }) => {
  await page.goto(`${APP}/app/handschrift.html?font=hw_x%20y#oben`);
  await page.waitForURL(`${APP}/app/?**`);
  const url = new URL(page.url());
  expect([url.pathname, Object.fromEntries(url.searchParams), url.hash]).toEqual(['/app/', { font: 'hw_x y', ansicht: 'erfassen' }, '#oben']);
});

for (const mode of ['simple', 'pro'])
  test(`Kaltstart lädt unter 200 KB Skripte und Stile, ${mode}`, async ({ page }) => {
    const parts: Promise<number>[] = [];
    page.on('response', (r) => /\.(js|css)$/.test(new URL(r.url()).pathname) && parts.push(r.body().then((b) => gzipSync(b, { level: 9 }).length)));
    await page.addInitScript((m) => localStorage.setItem('handschrift-bedienung', JSON.stringify({ mode: m })), mode);
    await page.goto(`${APP}/app/`);
    await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(parts.length).toBeGreaterThan(3);
    expect((await Promise.all(parts)).reduce((a, b) => a + b, 0)).toBeLessThan(200_000);
  });

test('fremder Code läuft nicht', async ({ browser }) => {
  // Eigene Seite ohne die Fehlerwache: Hier sind die Verstöße das erwartete Ergebnis.
  const page = await browser.newPage();
  await page.goto(HARNESS);
  const ran = await page.evaluate(async () => {
    const hit = window as unknown as { pwned?: unknown };
    // Trusted Types weisen manches schon bei der Zuweisung ab, der Rest darf nicht laufen.
    const attempt = (f: () => void): void => {
      try {
        f();
      } catch {
        // So soll es sein.
      }
    };
    attempt(() => {
      const s = document.createElement('script');
      s.textContent = 'window.pwned = "Skript"';
      document.body.append(s);
    });
    attempt(() => {
      const img = document.createElement('img');
      img.setAttribute('onerror', 'window.pwned = "Bildfehler"');
      img.src = 'data:image/png;base64,kaputt';
      document.body.append(img);
    });
    attempt(() => {
      // eslint-disable-next-line no-restricted-syntax -- genau das muss die Richtlinie abweisen
      document.body.innerHTML = '<img src=x onerror="window.pwned = 1">';
    });
    // Playwright hebt die Sperre für eval auf, solange sein eigener Aufruf läuft: erst danach prüfen.
    await new Promise((r) => setTimeout(r, 50));
    attempt(() => void new (Function as unknown as new (s: string) => () => void)('window.pwned = "Function"')());
    const net = await fetch('https://example.com/').then(() => 'offen', () => 'zu');
    await new Promise((r) => setTimeout(r, 200));
    return { pwned: hit.pwned ?? false, net };
  });
  expect(ran).toEqual({ pwned: false, net: 'zu' });
  await page.close();
});
