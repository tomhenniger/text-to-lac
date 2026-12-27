import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { DRAWINGS, renderDrawing } from '../support/drawings.ts';
import { photographPlate, type PlateShot, rect, ruled } from '../support/plate.ts';
import { SCENES } from '../support/plate-scenes.ts';
import { APP, expect, test } from './fixtures.ts';
import { open as openAt, openFile, recipeFile, settled, still } from './helpers.ts';
import { tabThrough } from './keyboard.ts';

test.use({ locale: 'de-DE', viewport: { width: 1440, height: 900 } });

const WHITE: [number, number, number] = [242, 240, 234];
const CARD = { texts: [{ x: 12, y: 20, size: 5, text: 'Paketkarte' }], lines: [...rect(12, 34, 81, 13), ...rect(12, 56, 36, 13), ...rect(57, 56, 36, 13), ...rect(12, 78, 81, 50)] };
const TWO: PlateShot = { width: 1300, k1: -0.02, sheets: [{ w: 148, h: 210, x: 85, y: 118, rotation: -3.2, rgb: WHITE, print: ruled(148, 210, 9.5, 30) }, { w: 105, h: 148, x: 232, y: 105, rotation: 2.4, rgb: WHITE, print: CARD }] };

const open = async (page: Page, view: string, settings: object = {}): Promise<void> => {
  await page.addInitScript((s) => localStorage.getItem('handschrift-bedienung') ?? localStorage.setItem('handschrift-bedienung', s), JSON.stringify(settings));
  await page.goto(`${APP}/app/?ansicht=${view}`);
  await expect(page.locator('.ui-screen[data-state="in"] h1')).toBeVisible();
};
const give = async (page: Page, shot: PlateShot): Promise<void> => {
  const buffer = Buffer.from(await encodePng(photographPlate(shot).image));
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.ui-photo-drop button').last().click();
  await (await chooser).setFiles({ name: 'platte.png', mimeType: 'image/png', buffer });
};
const axe = async (page: Page, keys = true): Promise<void> => {
  const theme = await page.locator('html').getAttribute('data-theme');
  // Beide Themen je Ansicht; das Thema hängt nur an diesem Attribut.
  for (const now of theme === 'dunkel' ? ['hell', 'dunkel'] : ['dunkel', 'hell']) {
    await page.locator('html').evaluate((el, v) => el.setAttribute('data-theme', v), now);
    await still(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${now}, ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
  if (keys) await tabThrough(page);
};
const heading = (page: Page, name: string) => page.getByRole('heading', { name });

const scene = (id: string): PlateShot => SCENES.find((s) => s.id === id)!.shot;
const FIRST = { timeout: 40_000 };
const DEAD = '[data-testid="tote-zonen"]';

for (const { mode, theme, lang, finger } of [
  { mode: 'pro', theme: 'hell', lang: 'de', finger: false },
  { mode: 'pro', theme: 'dunkel', lang: 'en', finger: false },
  { mode: 'simple', theme: 'dunkel', lang: 'de', finger: false },
  { mode: 'simple', theme: 'hell', lang: 'en', finger: true },
] as const)
  test.describe(() => {
    if (finger) test.use({ viewport: { width: 390, height: 780 }, hasTouch: true });
    test(`Ein Papier führt gleich in den Editor: ${mode}, ${theme}, ${lang}${finger ? ', Finger' : ''}`, async ({ page }) => {
      test.setTimeout(90_000);
      const de = lang === 'de';
      const press = (name: string | RegExp) => page.getByRole('button', { name }).first()[finger ? 'tap' : 'click']();
      await openAt(page, { mode, theme, lang });
      const home = page.url();
      await press(de ? 'Foto der Platte' : 'Photo of the plate');
      await expect(heading(page, de ? 'Papier auf der Platte fotografieren' : 'Photograph paper on the plate')).toBeVisible();
      await give(page, scene('gedreht'));
      const toast = page.locator('.ui-toast');
      await expect(toast).toContainText(de ? /A4 erkannt, liegt [67],\d° gedreht/ : /A4 found, turned by [67]\.\d°/, FIRST);
      if (mode === 'pro') expect(page.url()).toBe(home);
      else await expect(page).toHaveURL(/ansicht=text/);
      // Das ganze Papier steht aufrecht im Bild, mit Foto und totem Streifen.
      await expect(page.locator(DEAD)).toContainText(de ? 'Hier kommt der Stift nicht hin' : 'The pen can’t reach here');
      await still(page);
      const [box, view] = [(await page.locator(DEAD).boundingBox())!, page.viewportSize()!];
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(view.width);
      expect(box.y + box.height).toBeLessThanOrEqual(view.height);
      expect(box.width / box.height).toBeCloseTo(210 / 297, 1);
      // Im Pro-Modus zählt `tabThrough` den Rahmen der Menüleiste mit, der selbst nie den Fokus hält; mit und ohne Foto.
      await axe(page, mode === 'simple');
      // Ansehen und wieder zurück
      await press(de ? 'Foto ansehen' : 'View photo');
      await expect(heading(page, de ? 'Ein Papier erkannt' : 'One sheet found')).toBeVisible();
      await press(de ? 'Im Editor weiter' : 'Continue in the editor');
      await expect(heading(page, de ? 'Ein Papier erkannt' : 'One sheet found')).toHaveCount(0);
      // Neu laden behält alles, Widerrufen stellt den Stand davor her.
      await page.waitForTimeout(900);
      await page.reload();
      await expect(page.locator('.ui-under img')).toHaveCount(1);
      await expect(page.locator(DEAD)).toBeVisible();
    });
  });

test('Widerrufen nimmt das Papier mit einem Schritt zurück, samt Meldung; Ebenen bleiben', async ({ page }) => {
  await openAt(page, { mode: 'simple', lang: 'de' }, '?ansicht=text');
  await page.getByRole('button', { name: /Text (hinzufügen|schreiben)/ }).click();
  await page.locator('textarea').fill('Liebe Oma');
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, scene('gedreht'));
  await expect(page.locator('.ui-toast')).toContainText('A4 erkannt', FIRST);
  await expect(page.locator('textarea')).toHaveValue('Liebe Oma');
  await expect(page.getByText('Kein Stiftwechsel')).toBeVisible();
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(page.locator('.ui-under img')).toHaveCount(0);
  await expect(page.locator('.ui-toast')).toHaveCount(0);
  await expect(page.locator('textarea')).toHaveValue('Liebe Oma');
  await page.getByRole('button', { name: 'Wiederholen' }).click();
  await expect(page.locator('.ui-under img')).toHaveCount(1);
});

test('Anderes Format: Das Papier wird trotzdem übernommen, die Meldung nennt, was übersteht', async ({ page }, info) => {
  await openAt(page, { mode: 'pro', lang: 'de' });
  await openFile(page, recipeFile('Dieser lange Satz läuft auf A4 ohne Umbruch fast über die ganze Breite des Blatts hinaus'), 'Rezept');
  await page.getByRole('menuitem', { name: 'Datei' }).click();
  await page.getByRole('menuitem', { name: 'Foto der Platte …' }).click();
  await give(page, scene('rot'));
  const toast = page.locator('.ui-toast');
  await expect(toast).toContainText('A5 erkannt', FIRST);
  await expect(toast).toContainText('„Rezept“ ragt über das Papier hinaus.');
  await expect(page.getByText(/A5 hoch, 148 × 210/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('format.png') });
});

test('Mehrere Papiere: eines antippen führt in den Editor, ein Schritt widerruft alles', async ({ page }) => {
  await openAt(page, { mode: 'pro', lang: 'de' });
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, TWO);
  await expect(heading(page, 'Zwei Papiere erkannt')).toBeVisible(FIRST);
  await expect(page.getByText('Tipp auf das Papier, auf dem du arbeiten willst.')).toBeVisible();
  await axe(page);
  await page.getByRole('button', { name: 'Formular mit vier Feldern im Editor öffnen' }).click();
  await expect(page.getByText(/105 × 148/).first()).toBeVisible();
  await expect(page.locator(DEAD)).toBeVisible();
  await expect(page).not.toHaveURL(/ansicht/);
  await settled(page);
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(page.getByText(/A4 hoch, 210 × 297/)).toBeVisible();
  await expect(page.locator('.ui-under img')).toHaveCount(0);
});

test('Im Foto schreiben: Felder und zweites Papier, neu laden, ausgeben', async ({ page }) => {
  test.setTimeout(90_000);
  const foreign: string[] = [];
  page.on('request', (r) => r.url().startsWith('http') && (!r.url().startsWith(APP) || r.method() !== 'GET') && foreign.push(r.url()));
  await open(page, 'platte');
  await axe(page);
  await give(page, TWO);
  await expect(heading(page, 'Zwei Papiere erkannt')).toBeVisible(FIRST);
  await page.getByRole('button', { name: 'Direkt im Foto schreiben' }).click();
  await expect(page.getByRole('button', { name: /Liniertes Blatt 148 × 210 mm, 3,[12]° nach links gedreht/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Lage auf etwa 0,\d\smm genau/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Text auf diesem Blatt' }).pressSequentially('Für die Nachbarn', { delay: 5 });
  await page.getByRole('button', { name: 'Feld 1, leer' }).click();
  await expect(page.getByRole('button', { name: /Formular mit vier Feldern/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('textbox', { name: 'Text in Feld 1' })).toBeFocused();
  await page.keyboard.type('Lena Brandt');
  await expect(page.getByText('Zwei Texte')).toBeVisible();
  await expect(page.getByText(/^etwa\s\d+\s(s|min)$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Im Editor weiter' })).toBeVisible();
  await axe(page);
  expect(foreign).toEqual([]);
  await page.waitForTimeout(900);
  await page.reload();
  await expect(heading(page, 'Zwei Papiere erkannt')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Text auf diesem Blatt' })).toHaveValue('Für die Nachbarn');
  await expect(page.getByRole('button', { name: 'Feld 1: Lena Brandt' })).toBeVisible();
  await page.getByRole('button', { name: 'Für Bambu Suite ausgeben' }).click();
  await expect(page).toHaveURL(/ansicht=export/);
});

test('Schnell weiter ins nächste Feld, während die Schrift noch lädt: Jeder Text bleibt an seiner Stelle', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, 'platte');
  await give(page, TWO);
  await expect(heading(page, 'Zwei Papiere erkannt')).toBeVisible(FIRST);
  await page.route(/\/EMS[^/]+\.js$/, async (route) => {
    await new Promise((done) => setTimeout(done, 1200));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Direkt im Foto schreiben' }).click();
  await page.getByRole('textbox', { name: 'Text auf diesem Blatt' }).pressSequentially('Für Mia');
  await page.getByRole('button', { name: 'Feld 1, leer' }).click();
  await page.keyboard.type('Lena');
  await page.getByRole('button', { name: 'Feld 2, leer' }).click();
  await page.keyboard.type('Ahornweg 3');
  await expect(page.getByText('Drei Texte')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Feld 1: Lena' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Feld 2: Ahornweg 3' })).toBeVisible();
  await page.getByRole('button', { name: /Liniertes Blatt/ }).click();
  await expect(page.getByRole('textbox', { name: 'Text auf diesem Blatt' })).toHaveValue('Für Mia');
});

test('Formular: „Felder ausfüllen“ aus der Meldung, danach im Editor weiter', async ({ page }) => {
  await openAt(page, { mode: 'pro', theme: 'dunkel', lang: 'de' });
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, { ...scene('formular'), width: 1300 });
  await page.locator('.ui-toast').getByRole('button', { name: 'Felder ausfüllen' }).click(FIRST);
  await page.getByRole('button', { name: 'Feld 2, leer' }).click();
  await page.keyboard.type('Ahornweg 3');
  await expect(page.getByText('Ein Text')).toBeVisible();
  await page.getByRole('button', { name: 'Im Editor weiter' }).click();
  await expect(page.getByRole('menuitem', { name: 'Datei' })).toBeVisible();
  await expect(page.getByRole('list').getByText(/Ahornweg|Formular/).first()).toBeVisible();
});

test('Aus einem Generator: Die Aufgabe bleibt, gelegt wird auf das fotografierte Papier', async ({ page }, info) => {
  await openAt(page, { mode: 'simple', lang: 'de' }, '?ansicht=werkzeuge&art=mandala');
  await expect(page.getByRole('heading', { name: 'Mandala' })).toBeVisible();
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, scene('gedreht'));
  await expect(page.locator('.ui-toast')).toContainText('A4 erkannt', FIRST);
  await expect(page).toHaveURL(/ansicht=werkzeuge&art=mandala&dazu=1/);
  await expect(page.getByRole('heading', { name: 'Mandala' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('generator.png') });
  await page.getByRole('button', { name: 'Auf das Blatt legen' }).click();
  await expect(page.locator('.ui-under img')).toHaveCount(1);
  await expect(page.getByText('Ein Teil liegt außerhalb des Zeichenbereichs')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('gelegt.png') });
});

test('Aus dem 3D-Modell: Das Modell bleibt offen, mit Schraffur und Papier vom Foto', async ({ page }, info) => {
  await openAt(page, { mode: 'simple', lang: 'de' }, '?ansicht=werkzeuge&art=model');
  await page.getByRole('button', { name: 'Mit einer Spielfigur ausprobieren' }).click();
  await expect(page.getByRole('button', { name: 'Auf das Blatt legen' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, scene('gedreht'));
  await expect(page.locator('.ui-toast')).toContainText('A4 erkannt', FIRST);
  await expect(page).toHaveURL(/art=model/);
  await expect(page.locator('.gen-stage')).toBeVisible();
  await expect(page.locator('.gen-stage').locator(DEAD)).toContainText('bis 53');
  await page.screenshot({ path: info.outputPath('modell.png') });
  await page.getByRole('button', { name: 'Auf das Blatt legen' }).click();
  await expect(page.locator('.ui-under img')).toHaveCount(1);
});

test('Aus einem Brief: Felder und Text bleiben, auch wenn das Papier kleiner ist', async ({ page }, info) => {
  await openAt(page, { mode: 'simple', lang: 'de' });
  await page.getByRole('button', { name: 'Brief, Karte, Etiketten' }).click();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Vielen Dank für die schönen Tage.');
  await settled(page);
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, scene('rot'));
  await expect(page.locator('.ui-toast')).toContainText('A5 erkannt', FIRST);
  await expect(page).toHaveURL(/ansicht=anlass/);
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('Vielen Dank für die schönen Tage.');
  await still(page);
  await page.screenshot({ path: info.outputPath('brief.png') });
});

test('Aus dem Nachzeichnen: zurück zur Zeichnung auf dem neuen Papier', async ({ page }, info) => {
  await openAt(page, { mode: 'simple', lang: 'de' });
  await page.getByRole('button', { name: /Zeichnung nachzeichnen/ }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Bild wählen' }).click();
  await (await chooser).setFiles({ name: 'blatt.png', mimeType: 'image/png', buffer: Buffer.from(await encodePng(renderDrawing(DRAWINGS[0]!).image)) });
  await page.getByRole('button', { name: 'Linien erkennen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Linien übernehmen' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, scene('gedreht'));
  await expect(page.locator('.ui-toast')).toContainText('A4 erkannt', FIRST);
  await expect(page).toHaveURL(/ansicht=nachzeichnen&schritt=linien/);
  await expect(page.getByRole('button', { name: 'Linien übernehmen' })).toBeEnabled({ timeout: 30_000 });
  await still(page);
  await page.screenshot({ path: info.outputPath('zeichnung.png') });
});

test('Überlappende Blätter: nachfragen, Größe vorgeben, dann in den Editor', async ({ page }) => {
  await openAt(page, { mode: 'simple', theme: 'dunkel', lang: 'de' });
  await page.getByRole('button', { name: 'Foto der Platte' }).click();
  await give(page, { ...scene('ueberlappt'), width: 1200 });
  await expect(heading(page, 'Liegt hier ein Papier?')).toBeVisible(FIRST);
  await axe(page);
  await page.getByRole('button', { name: 'Größe vorgeben' }).click();
  await page.getByRole('menuitem', { name: /A5 hoch/ }).click();
  await expect(page.locator('.ui-toast')).toContainText('A5 erkannt', { timeout: 20_000 });
  await expect(page).toHaveURL(/ansicht=text/);
  await page.getByRole('button', { name: 'Foto ansehen' }).click();
  await expect(page.getByRole('button', { name: /A5 hoch 148 × 210 mm/ })).toBeVisible();
});

test('Ohne sichere Platte: Skizze, Ecken ziehen mit Raster, oder nur das Papier nehmen', async ({ page }) => {
  await open(page, 'platte');
  await give(page, scene('ohne-platte'));
  await expect(heading(page, 'Äußere Ecken der Platte')).toBeVisible(FIRST);
  await expect(page.getByRole('img', { name: /Skizze der Platte/ })).toBeVisible();
  await expect(page.getByText(/nicht der Klebefläche/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ecken übernehmen' })).toBeEnabled();
  await axe(page);
  const edge = page.locator('.plate-raw .plate-guide [data-kind="field"]').first();
  const corner = page.getByRole('button', { name: /oben links/i });
  const [before, line] = [await corner.evaluate((e) => e.style.left), await edge.getAttribute('d')];
  await corner.focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect(await corner.evaluate((e) => e.style.left)).not.toBe(before);
  expect(await edge.getAttribute('d')).not.toBe(line);
  // Beim Ziehen zeigt auch die Lupe das Raster.
  const at = (await corner.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y + 30, { steps: 3 });
  await expect(page.locator('.ui-loupe .plate-guide')).toHaveCount(1);
  await page.mouse.up();
  // Wo hinten ist, weiß hier niemand: Stiftlinie und Schild kommen erst mit der Antwort.
  await expect(page.getByText('Stiftlinie')).toHaveCount(0);
  await page.getByRole('radio', { name: 'unten' }).click();
  expect((await page.getByText('Stiftlinie').boundingBox())!.y).toBeGreaterThan((await page.locator('.plate-raw').boundingBox())!.y + 300);
  await page.getByRole('button', { name: 'Die Platte ist nicht im Bild' }).click();
  await expect(heading(page, 'Nur das Papier im Bild')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Ecken übernehmen' }).click();
  await expect(page.locator('.ui-toast')).toContainText('A4 übernommen', { timeout: 20_000 });
  await expect(page.locator('.ui-toast')).toContainText('Das Foto zeigt nicht, wo es auf der Matte liegt.');
  await page.getByRole('button', { name: 'Foto ansehen' }).click();
  await expect(page.getByText('Nur das Papier, ohne Lage')).toBeVisible();
  await expect(page.getByText(/genau/)).toHaveCount(0);
});

test('Hinten antippen: Die Frage erklärt, woran man es erkennt', async ({ page }) => {
  await open(page, 'platte', { lang: 'de', theme: 'dunkel' });
  await give(page, scene('fremd'));
  await expect(heading(page, 'Äußere Ecken der Platte')).toBeVisible(FIRST);
  await page.getByRole('button', { name: 'Ecken übernehmen' }).click();
  await expect(heading(page, 'Wo ist hinten?')).toBeVisible(FIRST);
  await expect(page.getByText(/gegenüber der schwarzen Griffleiste/)).toBeVisible();
  await axe(page);
  await page.getByRole('button', { name: 'Oben ist hinten' }).click();
  await expect(page.locator('.plate-edge')).toHaveCount(0, FIRST);
});

test('Lage einmessen: Datei laden, messen, übernehmen, widerrufen', async ({ page }) => {
  await open(page, 'einmessen');
  await axe(page);
  await page.getByRole('button', { name: 'Das Blatt liegt' }).click();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Kreuz für Bambu Suite laden' }).click();
  expect((await file).suggestedFilename()).toBe('Handschrift Messkreuz.lac');
  await expect(heading(page, 'Wie weit ist die Mitte des Kreuzes vom Rand weg?')).toBeVisible();
  const take = page.getByRole('button', { name: 'Versatz übernehmen' });
  await expect(take).toBeDisabled();
  await page.getByRole('textbox', { name: 'vom linken Rand' }).fill('90');
  await page.getByRole('textbox', { name: 'vom oberen Rand' }).fill('59,4');
  await expect(page.getByText(/mehr als 20 mm Versatz/)).toBeVisible();
  await page.getByRole('textbox', { name: 'vom linken Rand' }).fill('40,8');
  await expect(page.getByText(/Ab jetzt rückt alles 0,8\smm nach links und 0,6\smm nach unten\./)).toBeVisible();
  await axe(page);
  await take.click();
  await expect(page.getByText('Versatz übernommen.')).toBeVisible();
  await page.goto(`${APP}/app/?ansicht=einmessen`);
  await expect(page.getByText(/Alles rückt 0,8\smm nach links und 0,6\smm nach unten\./)).toBeVisible();
  await page.getByRole('button', { name: 'Versatz zurücksetzen' }).click();
  await expect(page.getByText(/Zuletzt eingemessen/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Widerrufen' }).click();
  await expect(page.getByText(/Zuletzt eingemessen/)).toBeVisible();
});
