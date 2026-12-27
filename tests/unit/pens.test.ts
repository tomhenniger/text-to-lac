import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { thickenStrokes } from '../../src/engine/bold.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { EngineError } from '../../src/engine/errors.ts';
import { bbox, strokeLength } from '../../src/engine/geometry.ts';
import { drawLine, field } from '../../src/engine/imaging/raster.ts';
import { applyOffset, clipToMachine, type PlotGroup, sortByPen } from '../../src/engine/output/guard.ts';
import { buildLac } from '../../src/engine/output/lac.ts';
import { toSvg } from '../../src/engine/output/picture.ts';
import { toolSteps } from '../../src/engine/output/tools.ts';
import { newDoc } from '../../src/engine/papers.ts';
import { applyInk, inkOf, replacePen, usedPens } from '../../src/engine/ink.ts';
import { PEN_PRESETS, penFrom, penLabel, presetFor } from '../../src/engine/pens.ts';
import { drawLayer, layerSignature, placeLayers, planRoute } from '../../src/engine/plot/document.ts';
import { timeline } from '../../src/engine/plot/timeline.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import type { Doc, Layer, LayerBase, Pen, Point, Stroke, TextLayer } from '../../src/engine/types.ts';
import { check } from '../../src/store/check.ts';
import { document as docSchema } from '../../src/store/schema.ts';
import { drawAll, fingerprint, oldDoc, sources } from '../support/reference.ts';

const face = (await loadBuiltinFont('EMSAllure'))!;
const black: Pen = { color: '#000000', width: 0.5, kind: 'fine' };
const red: Pen = { color: '#f54336', width: 1, kind: 'marker', speed: 100 };
const blue: Pen = { color: '#02b0ff', width: 0.3, kind: 'fine' };
const base = (id: string, over: Partial<LayerBase> = {}): LayerBase => ({ id, name: id, visible: true, locked: false, transform: { x: 30, y: 60, scale: 1, rotation: 0 }, pen: black, process: 'draw', ...over });
const text = (id: string, over: Partial<LayerBase & TextLayer> = {}, s = 'Alles Gute Oma'): LayerBase & TextLayer => ({ ...base(id), ...newTextLayer(s, face, { size: 8 }), ...over });
const doc = (...layers: Layer[]): Doc => ({ ...newDoc('d', 'D'), layers });
const place = (d: Doc): PlotGroup[] => placeLayers(d, drawAll(d));

describe('alte Projekte', () => {
  const saved = JSON.parse(readFileSync(new URL('../fixtures/projekt-vor-stiften.json', import.meta.url), 'utf8')) as Doc;
  it('öffnen weiter und zeichnen Punkt für Punkt dasselbe', () => {
    expect(check(docSchema, saved)).toEqual(oldDoc());
    // Seit der weichen Verformung gleicher Buchstaben; ohne sie zeichnet alles wie vor den Stiften.
    expect(fingerprint(check(docSchema, saved))).toBe('8416ecf28e9230cf3c65e0b6bdfaccd8fd64c371dccdc27a95f388ef57d1e04d');
  });
});

describe('Stifte', () => {
  it('kennt die neun Vorlagen der Suite samt Farben', () => {
    expect(PEN_PRESETS.map((p) => p.id)).toEqual(['Fine Point 0.3mm', 'Fine Point 0.5mm', 'Fine Point 0.7mm', 'Gel 0.5mm', 'Gel 1.0mm', 'Marker 1.0mm', 'Marker 2.5mm', 'Water Color 2.0mm', 'Water Color 2.5mm']);
    expect(PEN_PRESETS.map((p) => p.colors.length)).toEqual([30, 30, 30, 12, 12, 30, 30, 30, 30]);
    expect(penLabel(black)).toEqual({ de: 'Fineliner 0,5 mm, Schwarz', en: 'Fine point 0.5 mm, black' });
  });
  const suite = join(homedir(), 'Library/Application Support/Bambu Suite/preset2d/BBL/pen');
  it.skipIf(!existsSync(suite))('stimmt mit den Dateien der Suite für den A2L überein', () => {
    const all = readdirSync(suite).map((f) => JSON.parse(readFileSync(join(suite, f), 'utf8')) as { name: string; pen_width: string; pen_color_name: string[]; pen_color_value: string[]; compatible_printers: string[] });
    const files = all.filter((f) => f.compatible_printers.includes('Bambu Lab A2L'));
    expect(files.map((f) => f.name).sort()).toEqual(PEN_PRESETS.map((p) => p.id).sort());
    for (const f of files) {
      const p = PEN_PRESETS.find((x) => x.id === f.name)!;
      expect(p.width).toBe(Number(f.pen_width));
      expect(p.colors.map((c) => [c.label.en, c.hex])).toEqual(f.pen_color_name.map((n, i) => [n, f.pen_color_value[i]!.toLowerCase()]));
    }
  });
  it('gibt eigenen Stiften die nächstliegende Vorlage', () => {
    const own = (width: number, kind?: Pen['kind']): string => presetFor({ color: '#123456', width, kind }).id;
    expect([own(0.1), own(0.4), own(0.6), own(1.2), own(2.1), own(9), own(0.4, 'gel')]).toEqual(['Fine Point 0.3mm', 'Fine Point 0.5mm', 'Fine Point 0.7mm', 'Marker 1.0mm', 'Water Color 2.0mm', 'Marker 2.5mm', 'Gel 0.5mm']);
    for (const p of PEN_PRESETS) expect(presetFor(penFrom(p, '#000000'))).toBe(p);
  });
  it('überträgt Stift, Stärke und Zweitstrich; Markiertes und Gesperrtes bleibt', () => {
    const second = { kind: 'shadow' as const, pen: blue, dx: 1, dy: 1, distance: 0 };
    const auto = { by: 'word' as const, order: 'cycle' as const, pens: [red, blue] };
    const d = doc(text('a', { pen: red, lineWidth: 3, second, pens: { marks: [], auto } }), text('b', { pens: { marks: [{ from: 0, to: 5, pen: blue }], auto: null } }), { ...base('p'), type: 'path', paths: [] }, text('zu', { locked: true }));
    const n = applyInk(d, null, inkOf(d.layers[0]!));
    expect(n.layers[1]).toMatchObject({ pen: red, lineWidth: 3, second, pens: { marks: [{ from: 0, to: 5, pen: blue }], auto } });
    expect(n.layers[2]).toMatchObject({ pen: red, lineWidth: 3 });
    expect(n.layers[2]).not.toHaveProperty('pens');
    expect(n.layers[3]).toBe(d.layers[3]);
    // Von einer Ebene ohne Text bleibt die Automatik des Ziels stehen.
    expect(applyInk(d, ['a'], inkOf(d.layers[2]!)).layers[0]).toMatchObject({ pen: black, lineWidth: undefined, pens: { auto } });
  });
  it('ersetzt überall: Ebene, Stelle, Automatik, Zweitstrich, eigene Stifte', () => {
    const d: Doc = {
      ...doc(text('a', { pen: red }), text('b', { second: { kind: 'outline', pen: red, dx: 0, dy: 0, distance: 0.5 }, pens: { marks: [{ from: 0, to: 1, pen: { ...red, speed: 20 } }], auto: { by: 'line', order: 'random', pens: [black, red] } } }), text('c')),
      pens: [red],
    };
    const n = replacePen(d, red, blue);
    expect(JSON.stringify(n)).not.toContain(red.color);
    expect(usedPens(n)).toEqual([blue, black]);
    expect(n.layers[2]).toBe(d.layers[2]);
    expect(replacePen(d, { ...red, name: 'anderer' }, blue)).toBe(d);
  });
});

/** Rastert Soll und Ist und liefert Lücken, Überstand und wie oft die Tinte im Schnitt aufträgt. */
function compare(strokes: Stroke[], width: number, pen: number): { gap: number; over: number; ink: number } {
  const res = 14;
  const made = thickenStrokes(strokes, width, pen);
  const b = bbox(strokes)!;
  const pad = width + 1;
  const raster = (list: Stroke[], w: number): Float32Array => {
    const f = field(Math.ceil((b.maxX - b.minX + 2 * pad) * res), Math.ceil((b.maxY - b.minY + 2 * pad) * res));
    for (const s of list) drawLine(f, s.map(([x, y]): Point => [(x - b.minX + pad) * res, (y - b.minY + pad) * res]), w * res);
    return f.data;
  };
  const [want, got] = [raster(strokes, width), raster(made, pen)];
  const sum = (f: (i: number) => number): number => want.reduce((a, _, i) => a + Math.max(0, f(i)), 0);
  const area = sum((i) => want[i]!);
  return { gap: sum((i) => want[i]! - got[i]!) / area, over: sum((i) => got[i]! - want[i]!) / area, ink: (made.reduce((a, s) => a + strokeLength(s), 0) * pen * res * res) / area };
}

describe('Strichstärke', () => {
  const circle = (r: number): Stroke => Array.from({ length: 49 }, (_, i): Point => (i === 48 ? [r, 0] : [r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]));
  const drawn = drawLayer(text('t', { connect: 0.8, size: 12 }), newDoc('x', 'x').paper, sources).groups[0]!.strokes;
  it.each<[string, Stroke[]]>([
    ['Schreibschrift', drawn],
    ['Spitzen, Ecken und ein Punkt', [[[0, 0], [0, 10], [0, 3]], [[5, 0], [10, 10], [15, 0]], [[20, 5], [20.1, 5]]]],
    ['Kreise, auch kleiner als die Breite', [circle(4), circle(0.6).map(([x, y]) => [x + 9, y])]],
  ])('%s ohne Lücken, Überstand und Klumpen', (_, strokes) => {
    for (const [width, pen] of [[0.8, 0.5], [1.5, 0.3], [2.5, 0.5], [4, 0.7]] as const) {
      const r = compare(strokes, width, pen);
      expect(r.gap).toBeLessThan(0.006);
      expect(r.over).toBeLessThan(0.004);
      expect(r.ink).toBeLessThan(2.1);
      expect(thickenStrokes(strokes, width, pen)).toHaveLength(strokes.length);
    }
  });
  it('gilt auf dem Papier, auch bei vergrößerter Ebene und grober Auflösung', () => {
    for (const [scale, resolution] of [[3, 5], [0.5, 5], [1, 1]] as const) {
      const line: Layer = { ...base('l', { lineWidth: 2, transform: { x: 30, y: 100, scale, rotation: 0 } }), type: 'path', paths: [{ kind: 'line', color: null, points: [[0, 0], [30, 0]] }] };
      const b = bbox(place({ ...doc(line), resolution })[0]!.strokes)!;
      expect(b.maxY - b.minY + black.width).toBeCloseTo(2, 1);
    }
  });
  it('Schatten fällt auf dem Papier in dieselbe Richtung, egal wie die Ebene gedreht ist, und läuft nicht unter den Strich', () => {
    const line = (rotation: number): Layer => ({ ...base('l', { transform: { x: 100, y: 150, scale: 2, rotation }, second: { kind: 'shadow', pen: blue, dx: 2, dy: 3, distance: 0 } }), type: 'path', paths: [{ kind: 'line', color: null, points: [[0, 0], [20, 0]] }] });
    for (const angle of [0, 90, 200]) {
      const [shadow, main] = place({ ...doc(line(angle)), resolution: 5 });
      expect(shadow!.penWidth).toBe(0.3);
      const mid = (g: PlotGroup): Point => { const b = bbox(g.strokes)!; return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]; };
      expect(mid(shadow!)[0] - mid(main!)[0]).toBeCloseTo(2, 1);
      expect(mid(shadow!)[1] - mid(main!)[1]).toBeCloseTo(3, 1);
    }
    const [under] = place(doc(text('t', { second: { kind: 'shadow', pen: blue, dx: 0, dy: 0, distance: 0 } })));
    expect(under!.pen).toBe(black);
  });
  it('Kontur umschließt den Strich im gewünschten Abstand', () => {
    const line: Layer = { ...base('l', { lineWidth: 2, second: { kind: 'outline', pen: blue, dx: 0, dy: 0, distance: 1 } }), type: 'path', paths: [{ kind: 'line', color: null, points: [[0, 20], [30, 20]] }] };
    const [outline] = place(doc(line));
    const b = bbox(outline!.strokes)!;
    expect(outline!.strokes).toHaveLength(1);
    // Halbe Strichstärke + Luft + halber Konturstift je Seite.
    expect(b.maxY - b.minY).toBeCloseTo(2 * (1 + 1 + 0.15), 1);
  });
  it('zeichnet nur neu, wenn es davon abhängt', () => {
    const p = newDoc('x', 'x').paper;
    const plain = text('t');
    const bold = text('t', { lineWidth: 2 });
    const wider = { pen: { ...black, width: 1 } };
    expect(layerSignature({ ...plain, ...wider }, p)).toBe(layerSignature(plain, p));
    expect(layerSignature({ ...bold, ...wider }, p)).not.toBe(layerSignature(bold, p));
    expect(layerSignature({ ...bold, pen: { ...black, color: '#ffffff' }, transform: { ...bold.transform, x: 1 } }, p)).toBe(layerSignature(bold, p));
  });
  it('extreme Werte aus fremden Dateien enden schnell', () => {
    const [text, , svg, photo] = oldDoc().layers as [Layer, Layer, Layer, Layer];
    const wild = { pen: { color: '#000000', width: 0.05 }, transform: { x: 0, y: 0, scale: 1000, rotation: 0 } };
    const paper = oldDoc().paper;
    const t0 = performance.now();
    drawLayer({ ...svg, ...wild, params: { mode: 'fill', matchPen: true } } as Layer, paper, sources);
    for (const style of ['hatch', 'squiggle', 'spiral', 'fill']) drawLayer({ ...photo, ...wild, style, params: { matchPen: true } } as Layer, paper, sources);
    expect(() => drawLayer({ ...text, ...wild, onRuling: false, lineWidth: 30 } as Layer, paper, sources)).toThrow(EngineError);
    expect(performance.now() - t0).toBeLessThan(20_000);
  });
  it('Flächen richten sich nach der Stiftbreite, alte Projekte behalten ihren Abstand', () => {
    const rows = (width: number, params: Record<string, string | boolean>): number =>
      drawLayer({ ...base('s', { pen: { ...black, width } }), type: 'svg', source: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', width: 45, params: { mode: 'fill', outline: false, ...params } }, newDoc('x', 'x').paper, sources).groups[0]!.strokes.length;
    expect(rows(1, { matchPen: true })).toBeLessThan(rows(0.5, { matchPen: true }) * 0.55);
    expect(rows(1, {})).toBe(rows(0.5, {}));
  });
});

describe('Ausgabe', () => {
  const line = (y: number): Stroke[] => [[[50, y], [90, y]]];
  const g = (layerId: string, pen: Pen, y: number, process: PlotGroup['process'] = 'draw'): PlotGroup => ({ layerId, name: layerId, color: pen.color, penWidth: pen.width, pen, process, strokes: line(y) });
  const groups = [g('1', black, 100), g('2', red, 110), g('messer', black, 115, 'cut'), g('3', { ...black, speed: 80 }, 120), g('3', black, 130)];
  const read = (zip: Uint8Array): Record<string, unknown> => Object.fromEntries(unzip(zip).map(([k, v]) => [k, /\.json$/.test(k) ? (JSON.parse(v) as unknown) : v]));

  it('sortiert nach Stift, das Messer zuletzt', () => {
    expect(sortByPen(groups).map((x) => [x.layerId, x.pen!.color, x.process])).toEqual([['1', '#000000', 'draw'], ['3', '#000000', 'draw'], ['3', '#000000', 'draw'], ['2', red.color, 'draw'], ['messer', '#000000', 'cut']]);
    expect(timeline(planRoute(groups)).penChanges).toBe(2);
    expect(timeline(groups).penChanges).toBe(3);
    expect(sortByPen([g('1', black, 100), g('1', red, 1), g('1', black, 120)]).map((x) => x.strokes.length)).toEqual([2, 1]);
    const slow = timeline([g('1', { ...black, speed: 10 }, 100)]).duration;
    expect(slow).toBeGreaterThan(timeline([g('1', black, 100)]).duration * 2);
  });
  it('nennt die Stifte vor dem Export und teilt je Stift eine Datei', () => {
    const own: Pen = { color: '#000000', width: 0.45, name: 'Füller' };
    const steps = toolSteps([...groups, g('4', own, 140)]);
    expect(steps.map((s) => [s.label.de, s.preset?.id, s.exact, s.sameInSuite])).toEqual([
      ['Fineliner 0,5 mm, Schwarz', 'Fine Point 0.5mm', true, false],
      ['Marker 1,0 mm, Rot', 'Marker 1.0mm', true, false],
      ['Füller, Schwarz', 'Fine Point 0.5mm', false, true],
      ['Messer', undefined, true, false],
    ]);
    expect(steps[0]!.length).toBeCloseTo(120);
    for (const s of steps) expect(read(buildLac(s.groups))['Metadata2D/project_settings.json']).not.toHaveProperty('canvas_settings.0.making_batch_list.0.making_plate_list.0.plate_settings.drawing_colors');
  });
  it('schreibt Vorlage, Tempo und Farbfolge wie die Suite', () => {
    const z = read(buildLac(planRoute(groups))) as Record<string, Suite>;
    const objects = z['2D/2dmodel.json']!.canvas_list![0]!.obj_list;
    expect(objects.map((o) => o.toolhead_setting)).toEqual(['Fine Point 0.5mm', 'Fine Point 0.5mm', 'Fine Point 0.5mm', 'Marker 1.0mm', undefined]);
    expect(Object.keys(objects[0]!)).toEqual(['color', 'flags', 'is_closed', 'name', 'obj_id', 'path_data', 'toolhead_setting', 'type']);
    const canvas = z['Metadata2D/project_settings.json']!.canvas_settings![0]!;
    expect(canvas.object_settings.map((o) => JSON.stringify(o))).toEqual([
      '{"obj_id":16,"process_type":"KCPenDraw"}',
      '{"KCPenDraw":{"speed":80},"obj_id":17,"process_type":"KCPenDraw"}',
      '{"obj_id":18,"process_type":"KCPenDraw"}',
      '{"KCPenDraw":{"speed":100},"obj_id":19,"process_type":"KCPenDraw"}',
      '{"obj_id":20,"process_type":"KCBasicCut"}',
    ]);
    expect(canvas.making_batch_list[0]!.making_plate_list[0]!.plate_settings).toEqual({ classVersion: 3, drawing_colors: '#000000;#F54336' });
  });

  it('alte Projekte bekommen im Export nur Vorlage und Farbfolge dazu', () => {
    const now = clipToMachine(planRoute(place(oldDoc())));
    const before = now.map((x): PlotGroup => ({ ...x, pen: undefined }));
    const [a, b] = [buildLac(now), buildLac(before)].map((zip) => new Map(unzip(zip)));
    const strip = (json: string): string => json.replace(/\s*"toolhead_setting": ?"Fine Point 0.5mm",/g, '').replace(/,?\s*"drawing_colors": ?"[#0-9A-F;]+"/g, '');
    for (const [name, text] of a!) expect([name, strip(text) === b!.get(name)]).toEqual([name, true]);
    expect(a!.get('2D/2dmodel.json')).toContain('toolhead_setting');
  });

  const projects = join(homedir(), 'Library/Application Support/Bambu Suite/projects/2026_06_10');
  it.skipIf(!existsSync(projects))('hat dieselben Felder und Schreibweisen wie echte Dateien mit toolhead_setting', () => {
    const real = readdirSync(projects).map((d) => join(projects, d, '.lac')).filter((f) => existsSync(f)).map((f) => read(new Uint8Array(readFileSync(f))) as Record<string, Suite>);
    const objects = real.flatMap((r) => r['2D/2dmodel.json']!.canvas_list![0]!.obj_list).filter((o) => o.toolhead_setting);
    expect(objects.length).toBeGreaterThanOrEqual(10);
    for (const o of objects) {
      expect(PEN_PRESETS.map((p) => p.id)).toContain(o.toolhead_setting);
      expect(o.color).toMatch(/^\d+ \d+ \d+ 255$/);
    }
    const ours = read(buildLac(planRoute(groups))) as Record<string, Suite>;
    const path = objects.find((o) => o.type === 'PathObject')!;
    const mine = ours['2D/2dmodel.json']!.canvas_list![0]!.obj_list[0]!;
    expect(Object.keys(mine)).toEqual(Object.keys(path));
    const kinds = (o: object): string[] => Object.values(o).map((v) => typeof v);
    expect(kinds(mine)).toEqual(kinds(path));
    const settings = real.flatMap((r) => r['Metadata2D/project_settings.json']!.canvas_settings![0]!.object_settings).filter((o) => o.KCPenDraw);
    const own = ours['Metadata2D/project_settings.json']!.canvas_settings![0]!.object_settings.find((o) => o.KCPenDraw)!;
    expect(Object.keys(own)).toEqual(Object.keys(settings[0]!));
    expect(Object.keys(own.KCPenDraw!)).toEqual(Object.keys(settings[0]!.KCPenDraw!));
    const plates = real.flatMap((r) => r['Metadata2D/project_settings.json']!.canvas_settings![0]!.making_batch_list.flatMap((b) => b.making_plate_list.map((p) => p.plate_settings)));
    const two = plates.find((p) => p.drawing_colors?.includes(';'))!;
    expect(two.drawing_colors).toMatch(/^#[0-9A-F]{6};#[0-9A-F]{6}$/);
    expect(Object.keys(ours['Metadata2D/project_settings.json']!.canvas_settings![0]!.making_batch_list[0]!.making_plate_list[0]!.plate_settings)).toEqual(Object.keys(two));
  });
  it('SVG trägt echte Breiten und keine Kennung doppelt', () => {
    const svg = toSvg([g('a', black, 100), g('a', red, 110)]);
    expect([...svg.matchAll(/id="([^"]+)" stroke="([^"]+)" stroke-width="([^"]+)"/g)].map((m) => m.slice(1))).toEqual([['a', '#000000', '0.5'], ['a-2', '#f54336', '1']]);
  });
  it('Versatz verschiebt nur die Datei', () => {
    expect(applyOffset([g('a', black, 100)], { dx: -2, dy: 1 })[0]!.strokes).toEqual([[[48, 101], [88, 101]]]);
  });
});

interface Suite {
  canvas_list?: { obj_list: { toolhead_setting?: string; type: string; color: string }[] }[];
  canvas_settings?: { object_settings: { KCPenDraw?: object }[]; making_batch_list: { making_plate_list: { plate_settings: { drawing_colors?: string } }[] }[] }[];
}

function unzip(zip: Uint8Array): [string, string][] {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = zip.length - 22;
  while (v.getUint32(end, true) !== 0x06054b50) end--;
  let at = v.getUint32(end + 16, true);
  return Array.from({ length: v.getUint16(end + 10, true) }, () => {
    const [method, size, name, extra, comment, head] = [v.getUint16(at + 10, true), v.getUint32(at + 20, true), v.getUint16(at + 28, true), v.getUint16(at + 30, true), v.getUint16(at + 32, true), v.getUint32(at + 42, true)];
    const key = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + name));
    const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true);
    const data = zip.subarray(from, from + size);
    at += 46 + name + extra + comment;
    return [key, new TextDecoder().decode(method ? inflateRawSync(data) : data)] as [string, string];
  });
}
