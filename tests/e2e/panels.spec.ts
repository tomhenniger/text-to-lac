import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GENERATORS, startValues } from '../../src/engine/generators/index.ts';
import { TILES } from '../../src/features/simple/catalog.ts';
import { parseOwn } from '../../src/engine/model3d/own.ts';
import type { Layer } from '../../src/engine/types.ts';
import { expect, test } from './fixtures.ts';
import { open, openFile, settled, still } from './helpers.ts';

/** Die Bereiche rechts und die Seitenleiste im einfachen Modus lassen sich nie seitlich rollen, und nichts steht über. */

// Der engste Fall auf jedem Rechner: 15 px sind weg wie mit einem festen Rollbalken. Playwright und macOS zeigen keinen.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    const bars = new CSSStyleSheet();
    bars.replaceSync('.ui-panel-body, .ui-side > .ui-scroll { border-right: 15px solid transparent; }');
    document.adoptedStyleSheets = [bars];
  }),
);

const PEN = { color: '#23408f', width: 0.5 };
const base = (id: string, name: string) => ({ id, name, visible: true, locked: false, transform: { x: 40, y: 40, scale: 0.4, rotation: 0 }, pen: PEN, process: 'draw' as const, second: { kind: 'shadow' as const, pen: { color: '#24272b', width: 0.5 }, dx: 0.8, dy: 0.8, distance: 0.5 } });
const text = {
  type: 'text', text: 'Hallo Oma', fontId: 'EMSAllure', size: 5, width: null, align: 'left', lineHeight: 1.8, letterSpacing: 0, wordSpacing: 1, slant: 0, connect: 0, seed: 1, onRuling: false, arrange: 'lines',
  variation: { rotation: 0, size: 0, baseline: 0, spacing: 0, drift: 0, wobble: 0, slant: 0 }, circle: { radius: 30, inside: false, repeat: false }, lineOffsets: [], glyphOverrides: [],
} as const;
/** Eigene Maße am Winkel: ein Kreis, und einer, den es nicht mehr gibt. So trägt die Zeile alle Knöpfe und den längsten Text. */
const OWN = 'fd 62 0 30 4.5\nfr 1 0 1 77.7';
const INKS = ['#23408f', '#a63a26', '#2c6a4a', '#1a6d7f', '#93600f', '#b03d66'];
const layers = [
  { ...base('text', 'Text'), ...text, pens: { marks: INKS.slice(1, 4).map((color, i) => ({ from: i * 2, to: i * 2 + 1, pen: { color, width: 0.5 } })), auto: null } },
  { ...base('kreis', 'Text im Kreis'), ...text, arrange: 'circle', pens: { marks: [], auto: { by: 'word', order: 'cycle', pens: INKS.map((color) => ({ color, width: 0.5 })) } } },
  { ...base('spur', 'Nachzeichnung'), type: 'trace', imageId: 'fehlt', width: 100, corners: null, params: {} },
  { ...base('bild', 'Foto'), type: 'image', imageId: 'fehlt', width: 100, style: 'hatch', params: {}, palette: INKS, fontId: null },
  { ...base('svg', 'Vektorbild'), type: 'svg', source: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M1 1L9 9"/></svg>', width: 40, params: {} },
  { ...base('pfad', 'Skizze mit einem sehr langen Namen, der nie in die Zeile passt'), type: 'path', paths: [{ kind: 'line', points: [[0, 0], [40, 20]], color: null }] },
  { ...base('fest', 'Gesperrt'), type: 'path', locked: true, paths: [{ kind: 'line', points: [[0, 0], [40, 20]], color: null }] },
  { ...base('blatt', 'Ansichtenblatt'), type: 'generator', generator: 'model', params: startValues(GENERATORS.find((g) => g.id === 'model')!, 'de', { layout: 'technical', scale: '10', ownDims: OWN, dimPlaces: `${parseOwn(OWN)[0]!.id} 0.6 0.7` }), assetId: 'winkel', dimPen: { color: '#1a6d7f', width: 0.5, name: 'Petrol aus dem Künstlerbedarf, sehr fein' } },
  ...GENERATORS.map((g) => ({ ...base(g.id, g.id), type: 'generator', generator: g.id, params: startValues(g, 'de', g.id === 'model' ? { layout: 'grid', shading: 'hatch', views: '30/20;-120/40' } : {}), assetId: null })),
] as unknown as Layer[];
const ANGLE = readFileSync(fileURLToPath(new URL('../fixtures/winkel.3mf', import.meta.url))).toString('base64');
const project = (own: readonly Layer[]) => ({ name: 'breite.handschrift', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'handschrift-project', version: 2, savedAt: '2026-12-27T00:00:00.000Z', docs: [{ ...doc, layers: own }], fonts: [], assets: [{ id: 'winkel', kind: 'mesh', name: 'winkel.3mf', mime: 'model/3mf', data: ANGLE }] })) });
const doc = { format: 'handschrift-doc', version: 2, id: 'breite', name: 'Breite', paper: { preset: 'A4', w: 210, h: 297, ruling: 'lined', rulingSpacing: 9, rulingTop: 20, matX: 45, matY: 1.5 }, machine: 'A2L', resolution: 4, underlay: { imageId: 'fehlt', x: 0, y: 0, width: 100, rotation: 0, opacity: 0.35, visible: false } };
const HOUSE = fileURLToPath(new URL('../../src/ui/foto-haus.jpg', import.meta.url));

/** Was seitlich rollt, übersteht oder abgeschnitten ist. Gekürzt mit „…“ zählt nur bei Namen, die lang sein dürfen. */
const wide = (page: Page, where: string): Promise<string[]> =>
  page.evaluate(
    ([selector]) =>
      [...document.querySelectorAll<HTMLElement>(selector!)].flatMap((box) => {
        if (!box.clientWidth) return [];
        const name = (e: Element): string => `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} „${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40)}“`;
        const limit = box.getBoundingClientRect().left + box.clientLeft + box.clientWidth;
        const out = box.scrollWidth > box.clientWidth ? [`${name(box)} rollt: ${box.scrollWidth} statt ${box.clientWidth}`] : [];
        for (const e of box.querySelectorAll<HTMLElement>('*')) {
          if (e.closest('svg') !== null && e.tagName !== 'svg') continue;
          if (e.classList.contains('sr-only')) continue;
          const over = e.getBoundingClientRect().right - limit;
          if (over > 0.5) out.push(`${name(e)} steht ${over.toFixed(1)} über`);
          if (e.matches('button, span, p, h2, h3, label, li, input') && (e.textContent || e.tagName === 'INPUT') && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !e.matches('h2, .ui-row *, .dims-pen .ui-truncate')) out.push(`${name(e)} abgeschnitten: ${e.scrollWidth} statt ${e.clientWidth}`);
        }
        return out;
      }),
    [where],
  );
const SIDE = '.ui-side > .ui-scroll, .ui-side > footer';
const DOCKS = '.ui-pro-docks .ui-panel-head, .ui-pro-docks .ui-panel-body, .ui-pro-docks .ui-panel-foot';

/** Geht im Pro-Modus alle Ebenen durch und sammelt, was nicht passt. */
const walk = async (page: Page): Promise<string[]> => {
  const found: string[] = [];
  const check = async (what: string): Promise<void> => {
    await still(page);
    expect(await page.locator('.ui-panel-body').first().evaluate((e: HTMLElement) => e.offsetWidth - e.clientWidth)).toBe(15);
    found.push(...(await wide(page, DOCKS)).map((f) => `${what}: ${f}`));
  };
  await check('Papier');
  await openFile(page, project(layers), 'Breite');
  // Die Maße des Ansichtenblatts haben eine eigene, eingerückte Zeile.
  const rows = page.getByRole('treegrid').getByRole('row', { level: 1 });
  await expect(rows).toHaveCount(layers.length);
  const props = page.locator('.ui-props');
  for (const [i, l] of layers.toReversed().entries()) {
    await rows.nth(i).click();
    await expect(props.getByRole('heading', { name: l.name, level: 2 })).toBeVisible();
    await expect(l.locked ? props.getByRole('button', { name: /^(Entsperren|Unlock)$/ }) : props.getByRole('switch', { name: /Schatten|shadow/i }).first()).toBeVisible();
    await check(l.name);
    if (l.id === 'blatt') {
      await expect(props.getByText(/^(10:1 passt nicht auf|10:1 does not fit)/)).toBeVisible();
      await expect(props.getByText(/passt nicht mehr zum Modell|no longer matches the model/)).toBeVisible();
      await expect(props.getByRole('button', { name: /^(Lage wieder automatisch|Place automatically again)$/ })).toBeVisible();
      await check('Ansichtenblatt, Maße');
      await props.getByRole('button', { name: /^(Maß hinzufügen|Add dimension)$/ }).click();
      await check('Ansichtenblatt, Maß setzen');
      await props.getByRole('button', { name: /^(Weitere Einstellungen|More settings)$/ }).click();
      await check('Ansichtenblatt, alles offen');
      const part = page.getByRole('treegrid').getByRole('row', { level: 2 });
      await expect(part).toHaveCount(1);
      await part.click();
      await expect(props.getByRole('heading', { name: /^(Maße|Dimensions)$/, level: 2 })).toBeVisible();
      await check('nur die Maße');
      await part.getByRole('button').click();
      await expect(props.getByRole('button', { name: /^(Maße einblenden|Show dimensions)$/ })).toBeVisible();
      await check('Maße ausgeblendet');
    }
    if (l.id !== 'model') continue;
    await props.getByRole('button', { name: /^(Weitere Einstellungen|More settings)$/ }).click();
    await check('model, alles offen');
    await props.getByRole('radio', { name: /^(Umriss|Outline)$/ }).click();
    await check('model, Umriss');
  }
  await page.keyboard.press('ControlOrMeta+a');
  await check('mehrere');
  await page.getByRole('tab', { name: /^(Verlauf|History)$/ }).click();
  await check('Verlauf');
  return found;
};

for (const lang of ['de', 'en'] as const) {
  for (const width of [256, 288, 400])
    test(`Bereiche ohne seitliches Rollen, ${lang}, ${width}`, async ({ page }) => {
      test.slow();
      // Niedrig genug, dass die Eigenschaften senkrecht rollen.
      await page.setViewportSize({ width: 1440, height: 700 });
      await open(page, { mode: 'pro', lang, panelWidth: width });
      expect(await walk(page)).toEqual([]);
    });

  test.describe('mit dem Finger', () => {
    test.use({ hasTouch: true });
    for (const width of [256, 288])
      test(`Bereiche auf dem Tablet, ${lang}, ${width}`, async ({ page }) => {
        test.slow();
        await page.setViewportSize({ width: 1440, height: 1000 });
        await open(page, { mode: 'pro', lang, panelWidth: width });
        expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
        expect(await walk(page)).toEqual([]);
      });
  });

  for (const [name, viewport, hasTouch] of [['Rechner', { width: 1280, height: 720 }, false], ['Tablet quer', { width: 1180, height: 820 }, true], ['Tablet hochkant', { width: 820, height: 1180 }, true], ['Telefon', { width: 390, height: 844 }, true]] as const)
    test.describe(name, () => {
      // WebKit meldet, was der nächste Seitenwechsel im Laden abbricht.
      test.use({ viewport, hasTouch, allow: [/due to access control checks/] });
      test(`Seitenleiste im einfachen Modus, ${lang}, ${name}`, async ({ page }) => {
        test.slow();
        const found: string[] = [];
        const check = async (what: string): Promise<void> => {
          await settled(page);
          await still(page);
          expect(await page.locator(SIDE).count(), what).toBeGreaterThan(0);
          found.push(...(await wide(page, SIDE)).map((f) => `${what}: ${f}`));
        };
        await open(page, { mode: 'simple', lang });
        await openFile(page, project(layers.slice(0, 1)), 'Breite');
        for (const view of ['text', 'text&bereich=stifte', 'text&bereich=platz', 'anlass', 'export', ...TILES.map((t) => `werkzeuge&art=${t.id}`)]) {
          await page.goto(`${page.url().split('?')[0]!}?ansicht=${view}`);
          await expect(page.locator(SIDE).first()).toBeVisible();
          await check(view);
        }
        await openFile(page, project(layers.filter((l) => l.id === 'blatt')), 'Breite');
        await settled(page);
        await page.getByRole('application').click({ position: { x: viewport.width / 3, y: 160 } });
        await check('Ansichtenblatt');
        await page.getByRole('button', { name: /^(Neu einstellen|Change settings)$/ }).click();
        await expect(page.getByText(/passt nicht mehr zum Modell|no longer matches the model/)).toBeVisible();
        await check('Ansichtenblatt, Maße');
        await page.goto(`${page.url().split('?')[0]!}?ansicht=nachzeichnen`);
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: /^(Bild wählen|Choose a picture)$/ }).click();
        await (await chooser).setFiles(HOUSE);
        const lines = page.getByRole('button', { name: /^(Linien erkennen|Find the lines)$/ });
        await expect(lines).toBeEnabled({ timeout: 30_000 });
        await check('Blatt ausrichten');
        await lines.click();
        await expect(page.getByRole('button', { name: /Linien übernehmen|Use these lines/ })).toBeEnabled({ timeout: 30_000 });
        await check('Linien');
        expect(found).toEqual([]);
      });
    });
}
