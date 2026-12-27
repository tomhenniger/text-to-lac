import './dom.ts';
import { afterEach, describe, expect, it } from 'vitest';
import { isSvg, readLayers } from '../../src/app/clipboard.ts';
import { commandForKey, commandsFor, context, menuEntries } from '../../src/app/commands.ts';
import type { Command, View } from '../../src/app/feature.ts';
import { find, marked } from '../../src/app/find.ts';
import { alignShift, newLayer, raised } from '../../src/app/layers.ts';
import { MENUS, type MenuId } from '../../src/app/menus.ts';
import { PRO, resolve } from '../../src/app/route.ts';
import { newDoc } from '../../src/engine/papers.ts';
import type { Layer } from '../../src/engine/types.ts';
import { formatter } from '../../src/i18n/format.ts';
import { dropStep, edit, holdStep, undo, useEditor } from '../../src/store/editor.ts';
import { setSettings } from '../../src/store/settings.ts';
import { formatShortcut, isMac, matches } from '../../src/ui/shortcut.ts';

const nb = '\u00a0';
const path = (name: string): Layer => newLayer({ type: 'path', paths: [] }, name);
const load = (...layers: Layer[]): void => useEditor.setState({ doc: { ...newDoc('d', 'Probe'), layers }, selection: layers.map((l) => l.id), past: [], future: [] });
const key = (k: string, mods: Partial<Record<'mod' | 'shift' | 'alt', boolean>> = {}, code = ''): KeyboardEvent =>
  ({ key: k, code, metaKey: isMac && !!mods.mod, ctrlKey: !isMac && !!mods.mod, shiftKey: !!mods.shift, altKey: !!mods.alt, target: null }) as unknown as KeyboardEvent;

afterEach(() => {
  setSettings({ mode: 'simple', lang: 'de' });
  load();
});

describe('Zahlen und Zeiten', () => {
  const [de, en] = [formatter('de'), formatter('en')];
  it('schreibt sie in der Sprache', () => {
    expect([de.mm(146.72), en.mm(146.72), de.mm(-0.01)]).toEqual([`146,7${nb}mm`, `146.7${nb}mm`, `0,0${nb}mm`]);
    expect([de.percent(0.62), en.percent(0.62)]).toEqual([`62${nb}%`, '62%']);
    expect([de.duration(59.7), de.duration(3900), de.clock(279.6)]).toEqual([`1${nb}min`, `1${nb}h 5${nb}min`, '4:39']);
  });
  it('liest Komma, Punkt und Tausender', () => {
    expect(['146,7', '146.7 mm', '1.234,5', '1,234.5', '-3', 'abc', ''].map((s) => de.parse(s))).toEqual([146.7, 146.7, 1234.5, 1234.5, -3, null, null]);
  });
});

describe('Kürzel', () => {
  it('heißen auf dem Mac und am PC, wie man sie kennt', () => {
    expect([formatShortcut('Shift+Mod+S', 'de', true), formatShortcut('Shift+Mod+S', 'de', false), formatShortcut('Mod++', 'en', false)]).toEqual(['⇧⌘S', 'Umschalt+Strg+S', 'Ctrl++']);
  });
  it('treffen auf QWERTZ und mit Umschalttaste', () => {
    expect(matches('Mod+Z', key('z', { mod: true }))).toBe(true);
    expect(matches('Mod+Z', key('Z', { mod: true, shift: true }))).toBe(false);
    expect(matches('Shift+Mod+Z', key('Z', { mod: true, shift: true }))).toBe(true);
    // „?“ und „]“ brauchen je nach Tastatur weitere Tasten.
    expect(matches('?', key('?', { shift: true }))).toBe(true);
    expect(matches('Mod+]', key(']', { mod: true, alt: true }))).toBe(true);
    expect(matches('Alt+Mod+N', key('˜', { mod: true, alt: true }, 'KeyN'))).toBe(true);
  });
});

describe('Befehle', () => {
  it('haben eindeutige Kennungen, und kein Kürzel meint in einem Modus zweierlei', () => {
    for (const mode of ['simple', 'pro'] as const) {
      setSettings({ mode });
      load(path('Haus'));
      const all = commandsFor(context());
      expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
      const keys = all.flatMap((x) => [x.shortcut, ...(x.also ?? [])].filter((k) => k !== undefined));
      expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
    }
  });
  it('füllen jedes Menü, ohne leere Gruppen und doppelte Zeilen', () => {
    setSettings({ mode: 'pro' });
    const c = context();
    for (const menu of Object.keys(MENUS) as MenuId[]) {
      const rows = menuEntries(menu, commandsFor(c), c);
      expect(rows.length).toBeGreaterThan(1);
      expect([rows[0], rows.at(-1)]).not.toContain(null);
      expect(rows.some((r, i) => r === null && rows[i + 1] === null)).toBe(false);
      const ids = rows.flatMap((r) => (r && 'id' in r ? [r.id] : []));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it('kommen über die Taste, gesperrte nicht', () => {
    setSettings({ mode: 'pro' });
    load();
    expect(commandForKey(key('j', { mod: true }))).toBeNull();
    load(path('Haus'));
    expect(commandForKey(key('j', { mod: true }))?.id).toBe('app.duplicate');
    expect(commandForKey(key('Backspace'))?.id).toBe('studio.delete');
    // Kopieren gehört dem Browser, damit die Zwischenablage ihr Ereignis bekommt.
    expect(commandForKey(key('c', { mod: true }))).toBeNull();
  });
});

describe('Suche', () => {
  const ids = (q: string): string[] => find(q, commandsFor(context()), context()).map((h) => h.id);
  it('findet in beiden Sprachen, ohne Umlaute und mit mehreren Wörtern', () => {
    setSettings({ mode: 'pro' });
    load(path('Fachwerkhaus'));
    expect(ids('links')[0]).toBe('studio.align-left');
    expect(ids('align left')[0]).toBe('studio.align-left');
    expect(ids('offnen')).toContain('app.open');
    expect(ids('mittig waag')).toEqual(['studio.align-centerX']);
    expect(ids('fachw').at(-1)).toMatch(/^layer\./);
    expect(ids('xyzzy')).toEqual([]);
  });
  it('markiert das Gesuchte an der richtigen Stelle, auch hinter Umlauten', () => {
    expect(marked('Öffnen …', 'off')).toEqual([{ text: 'Öff', hit: true }, { text: 'nen …', hit: false }]);
    expect(marked('Größe', 'oss')).toEqual([{ text: 'Gr', hit: false }, { text: 'öß', hit: true }, { text: 'e', hit: false }]);
  });
});

describe('Ebenen', () => {
  it('rücken in der Reihenfolge, ohne sich zu überholen', () => {
    expect(raised(['a', 'b', 'c', 'd'], ['a', 'b'], 1)).toEqual(['c', 'a', 'b', 'd']);
    expect(raised(['a', 'b', 'c', 'd'], ['c', 'd'], 1)).toEqual(['a', 'b', 'c', 'd']);
    expect(raised(['a', 'b', 'c', 'd'], ['b', 'd'], -1)).toEqual(['b', 'a', 'd', 'c']);
  });
  it('richten sich an Kanten und Mitten aus', () => {
    const [box, to] = [{ minX: 10, minY: 20, maxX: 30, maxY: 40 }, { minX: 0, minY: 0, maxX: 100, maxY: 200 }];
    expect((['left', 'centerX', 'right', 'top', 'centerY', 'bottom'] as const).map((e) => alignShift(box, to, e))).toEqual([
      { dx: -10, dy: 0 }, { dx: 30, dy: 0 }, { dx: 70, dy: 0 }, { dx: 0, dy: -20 }, { dx: 0, dy: 70 }, { dx: 0, dy: 160 },
    ]);
  });
  it('erkennen ein SVG in der Zwischenablage, auch bei bösartig vielen Kommentaren sofort', () => {
    expect(isSvg('<?xml version="1.0"?>\n<!-- a - b --> <!-- c -->\n<svg xmlns="x">')).toBe(true);
    expect(isSvg('Ein <svg> im Satz')).toBe(false);
    const start = performance.now();
    expect(isSvg(`${'<!---->'.repeat(20_000)}x`)).toBe(false);
    expect(performance.now() - start).toBeLessThan(500);
  });
  it('kommen aus der Zwischenablage nur geprüft an', async () => {
    expect((await readLayers(JSON.stringify([path('Haus')]))).map((l) => l.name)).toEqual(['Haus']);
    await expect(readLayers('[{"type":"path","name":"kaputt"}]')).rejects.toThrow();
    await expect(readLayers('{}')).rejects.toThrow();
  });
});

describe('Verlauf', () => {
  const name = (n: string): void => edit({ de: n, en: n }, (d) => ({ ...d, name: n }), 'name');
  it('macht aus einer Geste einen Schritt und vergisst eine abgebrochene', () => {
    holdStep(true);
    name('a');
    name('b');
    holdStep(false);
    expect(useEditor.getState().past).toHaveLength(1);
    edit({ de: 'c', en: 'c' }, (d) => ({ ...d, name: 'c' }));
    dropStep();
    const s = useEditor.getState();
    expect([s.doc.name, s.past.length, s.future.length]).toEqual(['b', 1, 0]);
    undo();
    expect(useEditor.getState().doc.name).toBe('Probe');
  });
});

describe('Adressen', () => {
  const view = (id: string, mode?: 'simple' | 'pro'): View => ({ id, title: { de: id, en: id }, component: () => null, ...(mode && { mode }) });
  const views = [view('', 'simple'), view('text', 'simple'), view('export')];
  it('zeigen im falschen Modus und bei Unbekanntem den Anfang', () => {
    const id = (v: string, mode: 'simple' | 'pro'): string => {
      const r = resolve(v, mode, views);
      return r === PRO ? PRO : r.id;
    };
    expect([id('text', 'simple'), id('text', 'pro'), id('export', 'pro'), id('quatsch', 'simple'), id('', 'pro')]).toEqual(['text', PRO, 'export', '', PRO]);
  });
});

it('Ein Befehl kann in zwei Menüs stehen', () => {
  const twice: Command = { id: 'x', label: { de: 'X', en: 'X' }, menu: 'edit', again: { menu: 'layer' }, run: () => undefined };
  expect((['edit', 'layer', 'view'] as const).map((m) => menuEntries(m, [twice], context()).length)).toEqual([1, 1, 0]);
});
