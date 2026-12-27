import type { Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { APP, expect, test } from './fixtures.ts';
import { BRIEF, open, openFile, recipeFile } from './helpers.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

interface Project {
  docs: { id: string; name: string; layers: Record<string, unknown>[]; underlay: unknown }[];
  assets: unknown[];
}
function project(change: (p: Project) => void, name = 'fremd.handschrift') {
  const p = JSON.parse((recipeFile('Mehl und Wasser') as { buffer: Buffer }).buffer.toString()) as Project;
  change(p);
  return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(p)) };
}
/** Längste Pause des Hauptthreads in ms, solange `work` läuft. */
async function longestPause(page: Page, work: () => Promise<unknown>): Promise<number> {
  await page.evaluate(() => {
    const w = window as unknown as { pause: number };
    w.pause = 0;
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      w.pause = Math.max(w.pause, now - last);
      last = now;
    }, 20);
  });
  await work();
  return page.evaluate(() => (window as unknown as { pause: number }).pause);
}
async function choose(page: Page, file: Parameters<typeof openFile>[1]): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+o');
  await (await chooser).setFiles(file);
}

test('eine SVG, an der das Lesen hängt, hält die Seite nicht an', async ({ page }) => {
  await open(page, { mode: 'pro' });
  const css = '*{fill:red;stroke:red;fill-rule:x;display:x;visibility:x;opacity:1;fill-opacity:1;stroke-opacity:1;stroke-width:1;color:red}'.repeat(4900);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><style>${css}</style>${'<rect width="1" height="1"/>'.repeat(59_000)}</svg>`;
  const pause = await longestPause(page, async () => {
    await choose(page, { name: 'bombe.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await expect(page.getByText(/zu lange gedauert/)).toBeVisible({ timeout: 40_000 });
  });
  expect(pause).toBeLessThan(2000);
});

test('ein Blatt mit zu vielen Strichen bringt den Tab nicht zum Absturz', async ({ page }) => {
  await open(page, { mode: 'pro' });
  await choose(page, project((p) => {
    const [layer] = p.docs[0]!.layers;
    p.docs[0]!.layers = Array.from({ length: 5 }, (_, i) => ({ ...layer, id: `l${i}`, name: `Lage ${i}`, width: 200, text: 'Wasser marsch '.repeat(3000) }));
  }));
  await page.getByRole('row', { name: /Lage 4/ }).click();
  await expect(page.getByText(/zu viele Striche/).first()).toBeVisible({ timeout: 40_000 });
});

test('Bild mit gelogenem Typ und Namen mit Markup bleiben harmlos', async ({ page }) => {
  await open(page, { mode: 'pro' });
  const html = Buffer.from('<script>window.pwned=1</script>').toString('base64');
  await choose(page, project((p) => {
    p.docs[0]!.name = '<img src=x onerror=window.pwned=1>\u202Egnp';
    p.docs[0]!.layers[0]!.name = '<svg onload=window.pwned=1>';
    p.assets = [{ id: 'x', kind: 'image', name: 'a.html', mime: 'text/html', data: html }];
    p.docs[0]!.underlay = { imageId: 'x', x: 0, y: 0, width: 100, rotation: 0, opacity: 1, visible: true };
  }));
  await expect(page.getByRole('button', { name: '<img src=x onerror=window.pwned=1>gnp', exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.locator('.ui-under img').count()).toBe(0);
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
});

test('Trusted Types und CSP gelten in der Anwendung selbst', async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto(`${APP}/app/`);
  const result = await page.evaluate(async () => {
    const blocked = (f: () => void): boolean => {
      try {
        f();
        return false;
      } catch {
        return true;
      }
    };
    const net = (url: string): Promise<string> => fetch(url, { mode: 'no-cors' }).then(() => 'offen', () => 'zu');
    const sink = document.createElement('div');
    const typed = 'trustedTypes' in window;
    return {
      // eslint-disable-next-line no-restricted-syntax -- genau das muss die Richtlinie abweisen
      html: !typed || blocked(() => void (sink.innerHTML = '<b>x</b>')),
      policy: !typed || blocked(() => void (window as unknown as { trustedTypes: { createPolicy(n: string, r: object): void } }).trustedTypes.createPolicy('fremd', {})),
      worker: blocked(() => void new Worker(URL.createObjectURL(new Blob(['1'])))) || 'später',
      net: await Promise.all(['https://example.com/', 'https://api.spotify.com/', 'http://127.0.0.1:1/'].map(net)),
    };
  });
  expect(result).toMatchObject({ html: true, policy: true, net: ['zu', 'zu', 'zu'] });
  await page.close();
});

/** Liefert den Bau unter der echten Adresse aus. Alles andere wird notiert und kommt nirgends an. */
async function live(page: Page, extra: Record<string, string> = {}): Promise<string[]> {
  const foreign: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'handschrift.art') return route.fulfill({ response: await route.fetch({ url: APP + url.pathname + url.search }) });
    if (extra[url.href]) return route.fulfill({ contentType: 'text/html', body: extra[url.href]! });
    if (/^https?:$/.test(url.protocol)) foreign.push(url.href);
    return route.fulfill({ status: 204 });
  });
  return foreign;
}

test('in einem fremden Rahmen bleibt die Seite leer', async ({ browser }) => {
  const page = await browser.newPage();
  await live(page, { 'https://rahmen.test/': '<iframe src="https://handschrift.art/app/" width="900" height="700"></iframe>' });
  await page.goto('https://rahmen.test/');
  await page.waitForTimeout(1500);
  const frame = page.frames().find((f) => f.url().startsWith('https://handschrift.art/'))!;
  expect(await frame.evaluate(() => document.documentElement.childElementCount)).toBe(0);
  await page.close();
});

test('auf handschrift.art geht nur der Zählaufruf hinaus, ohne Inhalt und nicht bei DNT', async ({ browser }) => {
  for (const dnt of [false, true]) {
    const context = await browser.newContext({ locale: 'de-DE' });
    const page = await context.newPage();
    const foreign = await live(page);
    if (dnt) await page.addInitScript(() => Object.defineProperty(navigator, 'doNotTrack', { value: '1' }));
    await page.goto('https://handschrift.art/app/?font=geheim#text=Geheimer%20Text');
    await expect(page.getByLabel('Dein Text')).toHaveValue('Geheimer Text');
    await page.waitForTimeout(500);
    expect(foreign.map((u) => u.replace(/rnd=[0-9a-f]{8}$/, 'rnd'))).toEqual(dnt ? [] : ['https://tomhenniger.goatcounter.com/count?p=%2Fapp%2F&rnd']);
    await context.close();
  }
});

test('zwei Fenster mit demselben Projekt: keine Fassung geht verloren', async ({ page, context }) => {
  await open(page);
  await openFile(page, BRIEF, 'Brief an Oma');
  await page.waitForTimeout(800);
  const second = await context.newPage();
  await second.goto(`${APP}/app/`);
  await expect(second.locator('.start-doc')).toHaveCount(1);
  const rename = (p: Page, name: string): Promise<void> => p.evaluate(async (n) => {
    // Schreibt wie das andere Fenster, ohne dass dieses hier davon erfährt.
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('handschrift'); r.onsuccess = () => ok(r.result); });
    await new Promise((ok) => {
      const store = db.transaction('docs', 'readwrite').objectStore('docs');
      const all = store.getAll();
      all.onsuccess = () => { const d = all.result[0] as { updatedAt: string; doc: { name: string } }; d.doc.name = n; d.updatedAt = new Date().toISOString(); store.put(d).onsuccess = ok; };
    });
    db.close();
  }, name);
  await rename(second, 'Fenster zwei');
  await page.getByRole('button', { name: 'Brief an Oma', exact: true }).click();
  const field = page.getByRole('textbox').first();
  await field.fill('Fenster eins');
  await field.press('Enter');
  await expect(page.getByText(/anderes Fenster hat dieses Projekt geändert/)).toBeVisible();
  await second.reload();
  await expect(second.locator('.start-doc')).toHaveCount(2);
  await expect(second.locator('.start-doc', { hasText: 'Fenster zwei' })).toHaveCount(1);
  await expect(second.locator('.start-doc', { hasText: 'Fenster eins (2)' })).toHaveCount(1);
});

test('nach einem Absturz öffnet sich das Projekt nicht von selbst', async ({ page }) => {
  await open(page, { mode: 'pro' });
  await openFile(page, BRIEF, 'Brief an Oma');
  await page.waitForTimeout(800);
  const id = await page.evaluate(() => localStorage.getItem('handschrift-offen'));
  expect(id).toBeTruthy();
  // Neu laden ist kein Absturz.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Brief an Oma', exact: true })).toBeVisible();
  await page.addInitScript((mark) => sessionStorage.getItem('einmal') ?? (sessionStorage.setItem('einmal', '1'), localStorage.setItem('handschrift-offen', mark!)), id);
  await page.reload();
  await expect(page.getByText(/blieb zu, weil die Seite/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Brief an Oma', exact: true })).toHaveCount(0);
});

test.describe('ohne Ablage', () => {
  test.use({ allow: [/IndexedDB|gesperrt/] });
  test('das Blatt lässt sich als Datei sichern und wird nicht still ersetzt', async ({ page }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => { throw new DOMException('gesperrt', 'SecurityError'); };
    });
    await open(page, { mode: 'pro' });
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/plain', 'Privater Text');
      dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    });
    await expect(page.getByText('Privater Text').first()).toBeVisible();
    await page.waitForTimeout(900);
    await page.keyboard.press('Alt+ControlOrMeta+n');
    await expect(page.getByText(/Sichere es erst als Datei/)).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Als Datei sichern' }).click();
    expect(readFileSync(await (await download).path(), 'utf8')).toContain('Privater Text');
    await page.keyboard.press('Alt+ControlOrMeta+n');
    await expect(page.getByText('Privater Text')).toHaveCount(0);
  });
});

test.describe('nach dem Ausrollen', () => {
  test.use({ allow: [/404|Failed to load|preload|dynamically imported|Importing a module|module script|due to access control checks|Did not parse stylesheet/i] });
  test('eine alte Seite mit verschwundenen Dateien lädt sich einmal frisch', async ({ page }) => {
    let stale = 2;
    await page.route(`${APP}/app/`, async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      await route.fulfill({ response, body: --stale > 0 ? body.replace(/app-[\w-]+\.js/, 'app-alt.js') : body });
    });
    await page.route('**/app-alt.js', (r) => r.fulfill({ status: 404 }));
    await page.goto(`${APP}/app/`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
  test('beim Verlassen abgebrochenes Laden löst kein Neuladen aus', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      Object.assign(window, { noch: 1 });
      dispatchEvent(new Event('beforeunload'));
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/assets/gibt-es-nicht.css' }));
    });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => 'noch' in window)).toBe(true);
  });
  test('fehlt ein Teil, weil eine neue Fassung da ist, wird gesichert und neu geladen', async ({ page }) => {
    await open(page);
    await openFile(page, BRIEF, 'Brief an Oma');
    let gone = true;
    await page.route(`${APP}/app/**`, async (route) => {
      if (route.request().isNavigationRequest()) { gone = false; return route.continue(); }
      const response = await route.fetch();
      return route.fulfill({ response, body: (await response.text()).replace(/app-[\w-]+\.js/, 'app-neu.js') });
    });
    await page.route(/assets\/(?!engine\.worker).*\.js$/, (r) => (gone ? r.fulfill({ status: 404 }) : r.continue()));
    const loaded = page.waitForEvent('load');
    await page.keyboard.press('ControlOrMeta+e');
    await loaded;
    await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
  });
  test('404-Seite führt zurück, in beiden Sprachen', async ({ page }) => {
    await page.goto(`${APP}/404.html`);
    await expect(page.getByRole('heading', { name: 'Diese Seite gibt es nicht.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'This page does not exist.' })).toBeHidden();
    await page.getByRole('link', { name: 'Zur Anwendung' }).click();
    await expect(page).toHaveURL(`${APP}/app/`);
  });
});

test('gesperrter localStorage: Die App startet trotzdem', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('gesperrt', 'SecurityError'); } }));
  await page.goto(`${APP}/app/`);
  await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
  await openFile(page, BRIEF, 'Brief an Oma');
});

const LYCIAN = '/System/Library/Fonts/Supplemental/NotoSansLycian-Regular.ttf';
test('eine Projektdatei mit bremsenden Schriften hält die Oberfläche nicht an', async ({ page }) => {
  test.skip(!existsSync(LYCIAN), 'Die Schrift gibt es nur auf dem Mac.');
  await open(page);
  const fonts = [[481, 127, 633, 128, 1169, 128], [648, 127, 633, 127, 1442, 128], [633, 255, 965, 128]].map((at) => {
    const b = readFileSync(LYCIAN);
    for (let i = 0; i < at.length; i += 2) b[at[i]!] = at[i + 1]!;
    return { id: createHash('sha256').update(b).digest('hex'), kind: 'font', name: 'x.ttf', mime: 'font/ttf', data: b.toString('base64') };
  });
  const file = project((p) => {
    const text = p.docs[0]!.layers.find((l) => l.type === 'text')!;
    p.docs[0]!.layers = fonts.map((f, i) => ({ ...text, id: `t${i}`, fontId: `ttf:${f.id}` })) as typeof p.docs[0]['layers'];
    p.assets = fonts;
  });
  const pause = await longestPause(page, async () => {
    await choose(page, file);
    await page.waitForTimeout(25_000);
  });
  expect(pause).toBeLessThan(1500);
});

test('ein defekter Rest vom letzten Schließen hält den Start nicht auf', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('handschrift-rest:x', '{kaputt'));
  await open(page);
  await openFile(page, BRIEF, 'Brief an Oma');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('handschrift-offen'))).not.toBeNull();
});

test('Datei geöffnet, während die App noch startet: Sie bleibt offen und behält die Auswahl', async ({ page }) => {
  await open(page, { mode: 'pro' });
  await openFile(page, BRIEF, 'Brief an Oma');
  const id = await page.evaluate(() => localStorage.getItem('handschrift-offen'));
  // Hält den Start an der Frage nach anderen Fenstern an, bis der Test ihn weiterlässt.
  await page.addInitScript((last) => {
    localStorage.setItem('handschrift-offen', last!);
    const held = { held: [{ name: 'handschrift-offen' }], pending: [] };
    LockManager.prototype.query = () => new Promise((ok) => addEventListener('weiter', () => ok(held as unknown as LockManagerSnapshot), { once: true }));
  }, id);
  await page.reload();
  await expect(page.locator('.ui-screen[data-state="in"]')).toBeVisible();
  await openFile(page, recipeFile('Mehl und Wasser'), 'Rezept');
  const row = page.getByRole('treegrid').getByRole('row', { name: /Rezept/ });
  await row.click();
  await expect(row).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => dispatchEvent(new Event('weiter')));
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: 'Rezept', exact: true })).toBeVisible();
  await expect(row).toHaveAttribute('aria-selected', 'true');
});

test('direkt nach dem Tippen neu geladen: Der Text ist da, kein doppeltes Projekt', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Text schreiben/ }).click();
  for (const text of ['Erster Stand', 'Zweiter Stand', 'Dritter Stand']) {
    await page.getByLabel('Dein Text').fill(text);
    // Kürzer als die Pause, nach der gespeichert wird.
    await page.waitForTimeout(200);
    await page.reload();
    await expect(page.locator('.start-doc').or(page.getByLabel('Dein Text')).first()).toBeVisible();
    await expect(page.getByLabel('Dein Text')).toHaveValue(text);
  }
  await page.waitForTimeout(800);
  await page.goto(`${APP}/app/`);
  await expect(page.locator('.start-doc')).toHaveCount(1);
});

test('Rückgängig und Wiederholen über alle Werkzeuge führt genau zurück und genau vor', async ({ page }) => {
  test.slow();
  await open(page, { mode: 'pro' });
  const stored = async (): Promise<string> => {
    await page.waitForTimeout(900);
    return page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('handschrift'); r.onsuccess = () => ok(r.result); });
      const docs = await new Promise<{ doc: { id: string } }[]>((ok) => { const r = db.transaction('docs').objectStore('docs').getAll(); r.onsuccess = () => ok(r.result as { doc: { id: string } }[]); });
      db.close();
      return JSON.stringify(docs.find((d) => d.doc.id === localStorage.getItem('handschrift-offen'))?.doc);
    });
  };
  await openFile(page, BRIEF, 'Brief an Oma');
  const start = await stored();
  const box = (await page.locator('.ui-sheet').boundingBox())!;
  const at = (x: number, y: number): [number, number] => [box.x + box.width * x, box.y + box.height * y];
  const drag = async (from: [number, number], to: [number, number]): Promise<void> => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 8 });
    await page.mouse.up();
  };
  const tool = async (key: string, name: string): Promise<void> => {
    await page.keyboard.press(key);
    await expect(page.getByRole('application')).toHaveAttribute('data-tool', name);
  };
  const seen = [start];
  const steps: [string, () => Promise<void>][] = [
    ['Stift', async () => { await tool('b', 'pen'); await drag(at(0.2, 0.75), at(0.7, 0.85)); }],
    ['Radierer', async () => { await tool('e', 'eraser'); await drag(at(0.45, 0.7), at(0.45, 0.95)); }],
    ['Bézier', async () => { await tool('p', 'bezier'); await page.mouse.click(...at(0.2, 0.9)); await page.mouse.click(...at(0.4, 0.8)); await page.mouse.click(...at(0.6, 0.9)); await page.keyboard.press('Enter'); }],
    ['Text', async () => { await tool('t', 'text'); await page.mouse.click(...at(0.2, 0.6)); await expect(page.getByRole('textbox', { name: /^Text in/ })).toBeFocused(); await page.keyboard.type('Hallo'); await page.keyboard.press('Escape'); }],
    ['Auswahl schieben', async () => { await page.keyboard.press('v'); await expect(page.getByRole('radio', { name: 'Auswahl', exact: true })).toHaveAttribute('aria-checked', 'true'); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('ArrowRight'); }],
    ['Doppeln', async () => { await page.keyboard.press('ControlOrMeta+j'); }],
    ['Löschen', async () => { await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Delete'); }],
  ];
  for (const [name, run] of steps) {
    await run();
    const now = await stored();
    expect(now, name).not.toBe(seen.at(-1));
    seen.push(now);
  }
  const undo = page.getByRole('button', { name: /^(Rückgängig|Widerrufen)/ });
  const redo = page.getByRole('button', { name: /^(Wiederholen|Wiederherstellen)/ });
  while (await undo.isEnabled()) await undo.click();
  expect(await stored()).toBe(start);
  while (await redo.isEnabled()) await redo.click();
  expect(await stored()).toBe(seen.at(-1));
});
