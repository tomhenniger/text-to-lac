import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadLegacy } from '../../../tests/support/legacy.ts';
import { A2L_CONFIG } from '../machine/a2l.ts';
import type { Stroke } from '../types.ts';
import { clipToMachine, ExportBlockedError, findViolations, type PlotGroup, shiftIntoMachine } from './guard.ts';
import { buildLac } from './lac.ts';
import { thumbnail, toSvg } from './picture.ts';

const v1 = loadLegacy('configs.js', 'lac.js');
const wave: Stroke = Array.from({ length: 200 }, (_, i) => [20 + i * 0.7123, 120 + Math.sin(i / 7) * 13.37]);
const group = (over: Partial<PlotGroup> = {}): PlotGroup => ({
  layerId: 'l1',
  name: 'Zeile „1“ äöü',
  color: '#16243d',
  penWidth: 0.5,
  process: 'draw',
  strokes: [wave, [[30, 60], [80.12345, 90.98765]]],
  ...over,
});

const reference = (groups: PlotGroup[], thumb: Uint8Array | null): Uint8Array =>
  v1.LacExport.makeLac(
    groups.map((g) => ({
      name: g.name,
      color: `${[1, 3, 5].map((i) => parseInt(g.color.slice(i, i + 2), 16)).join(' ')} 255`,
      processType: { draw: 'KCPenDraw', fill: 'KCPenDrawFill', cut: 'KCBasicCut' }[g.process],
      strokes: g.strokes as [number, number][][],
    })),
    { matW: 300, matH: 300, thumbnail: thumb },
  );

describe('.lac', () => {
  it('ist Byte für Byte gleich der Datei aus v1', async () => {
    const groups = [group(), group({ name: 'Schnitt', color: '#ff0000', process: 'cut' }), group({ process: 'fill' })];
    const thumb = await thumbnail(groups);
    expect(Buffer.from(buildLac(groups, thumb)).equals(Buffer.from(reference(groups, thumb)))).toBe(true);
    expect(Buffer.from(buildLac(groups)).equals(Buffer.from(reference(groups, null)))).toBe(true);
  });

  it('enthält unveränderte Maschinen-Configs', () => {
    const hashes = Object.fromEntries(Object.entries(A2L_CONFIG.files).map(([k, v]) => [k, createHash('sha256').update(JSON.stringify(v)).digest('hex')]));
    expect(hashes).toEqual({
      'Bambu Lab A2L.config': 'fe207b6584d4145aa161e01445fb180b2e7c1aa3e4bdc465ca70f01516639d6f',
      'Generic 80g Printer Paper.config': '75b72e6af53d9929a0defb76ec42ca5142feae25dee7ec3f9c6c209143be399c',
      'Generic 80g Printer Paper Process @BBL A2L.config': 'cb6cfd46401171700bd602b57cab188c8cde2b21e7a04e75d5a9a9432833f9c0',
    });
    expect(JSON.stringify(A2L_CONFIG)).toBe(JSON.stringify(v1.LAC_CONFIGS));
    expect(() => {
      (A2L_CONFIG.files['Bambu Lab A2L.config'] as { ac_start_gcode: string }).ac_start_gcode = 'G28';
    }).toThrow();
  });
});

describe('Exportsperre', () => {
  it.each([NaN, Infinity, -Infinity])('lehnt %s ab', (bad) => {
    expect(() => buildLac([group({ strokes: [[[50, 100], [bad, 100]]] })])).toThrow(ExportBlockedError);
  });

  it('lehnt Überstand ab und nennt Ebene und Strich', () => {
    const g = group({ strokes: [wave, [[10, 44], [10, 80]]] });
    expect(findViolations([g])).toMatchObject([{ layerId: 'l1', strokes: [1], kind: 'outside', shift: [0, 1] }]);
    expect(() => buildLac([g])).toThrow(ExportBlockedError);
    expect(() => buildLac([{ ...g, process: 'cut' }])).not.toThrow();
  });

  it('lässt Beschnittenes und Verschobenes durch', () => {
    const g = group({ strokes: [[[-20, 40], [150, 160], [400, 160]]] });
    const cut = clipToMachine([g]);
    expect(() => buildLac(cut)).not.toThrow();
    expect(cut[0]!.strokes).toHaveLength(1);
    expect(shiftIntoMachine([g])).toBeNull();
    const small = group({ strokes: [[[-5, 10], [20, 30]]] });
    expect(() => buildLac(shiftIntoMachine([small])!)).not.toThrow();
  });

  it('meldet leere Zeichnungen', () => {
    expect(() => buildLac([])).toThrow('nichts zu zeichnen');
  });
});

it('SVG maskiert Namen und Farben', () => {
  const svg = toSvg([group({ name: '</title><script>alert(1)</script>', color: '"/><script>', layerId: '"x' })]);
  expect(svg).not.toMatch(/<script/);
  expect(svg).toContain('width="300mm"');
});
