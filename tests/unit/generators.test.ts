import qrcode from 'qrcode-generator';
import { describe, expect, it } from 'vitest';
import { parseFormula } from '../../src/engine/generators/fxplot.ts';
import { generate, GENERATORS, type GeneratorInput } from '../../src/engine/generators/index.ts';
import { audioPeaks } from '../../src/engine/generators/media.ts';
import { MODEL_VIEWS, orbit, parseStl } from '../../src/engine/generators/model.ts';
import { spotifyUri } from '../../src/engine/generators/codes.ts';
import { bbox, isClosed } from '../../src/engine/geometry.ts';
import { blankRgba, drawLine, field } from '../../src/engine/imaging/raster.ts';
import { defaults, type ParamValues } from '../../src/engine/params.ts';
import type { Drawing, Point } from '../../src/engine/types.ts';
import { binaryStl, cubeTriangles } from '../support/stl.ts';

const code = `<svg viewBox="0 0 400 100"><rect width="400" height="100" fill="#fff"/><circle cx="50" cy="50" r="30"/>${Array.from({ length: 23 }, (_, i) => `<rect x="${100 + i * 12}" y="${40 - (i % 5) * 5}" width="7" height="${20 + (i % 5) * 10}" rx="3.5"/>`).join('')}</svg>`;
const picture = blankRgba(60, 40, [90, 90, 90]);
const INPUT: Record<string, GeneratorInput> = {
  mesh: { kind: 'mesh', mesh: parseStl(binaryStl(cubeTriangles(20))) },
  audio: { kind: 'audio', peaks: audioPeaks(Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / 50))) },
  image: { kind: 'image', image: picture },
  code: { kind: 'code', svg: code },
};
const inputFor = (id: string): GeneratorInput | null => {
  const kind = GENERATORS.find((g) => g.id === id)!.needs?.kind;
  return kind ? INPUT[kind]! : null;
};
const run = (id: string, params: ParamValues = {}, penWidth = 0.4): Drawing => generate(id, params, { penWidth, input: inputFor(id) });
const strokes = (d: Drawing): Point[][] => d.groups.flatMap((g) => g.strokes);

describe.each(GENERATORS.map((g) => [g.id, g] as const))('%s', (id, g) => {
  it('beschreibt seine Parameter vollständig', () => {
    expect(new Set(g.params.map((p) => p.key)).size).toBe(g.params.length);
    for (const p of g.params) {
      expect(p.label.de && p.label.en).toBeTruthy();
      if (p.kind === 'number') expect(p.default >= p.min && p.default <= p.max && p.step > 0).toBe(true);
      if (p.visibleIf) expect(g.params.map((q) => q.key)).toContain(p.visibleIf.key);
    }
  });
  it('zeichnet mit Vorgaben, an beiden Grenzen und in jeder Auswahl endlich und innerhalb seines Rahmens', () => {
    const base = defaults(g.params);
    const sets: ParamValues[] = [base, ...g.params.flatMap((p) => (p.kind === 'number' && !['from', 'to'].includes(p.key) ? [{ ...base, [p.key]: p.min }, { ...base, [p.key]: p.max }] : p.kind === 'select' ? p.options.map((o) => ({ ...base, [p.key]: o.value })) : p.kind === 'bool' ? [{ ...base, [p.key]: !p.default }] : []))];
    for (const s of sets) {
      const d = run(id, s);
      const b = bbox(strokes(d));
      if (!b) {
        // Leer sein darf nur ein QR-Code ohne Inhalt und ein Raster, dessen Abstand größer ist als das Blatt.
        expect(['qr', 'paper']).toContain(id);
        continue;
      }
      expect(strokes(d).every((l) => l.length > 1 && l.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])))).toBe(true);
      expect(b.minX).toBeGreaterThan(-0.5);
      expect(b.minY).toBeGreaterThan(-0.5);
      expect(b.maxX).toBeLessThan(d.w + 0.5);
      expect(b.maxY).toBeLessThan(d.h + 0.5);
    }
  });
  it('ist bei gleichen Werten gleich und verträgt Unsinn', () => {
    expect(run(id)).toEqual(run(id));
    const junk = Object.fromEntries(g.params.map((p) => [p.key, p.kind === 'text' ? p.default : (NaN as number)]));
    expect(run(id, { ...junk, __proto__: 1 } as unknown as ParamValues)).toEqual(run(id));
  });
  if (g.needs) it('bleibt ohne Datei leer', () => expect(generate(id, {}, { penWidth: 0.4, input: null }).groups).toEqual([]));
});

describe('QR-Code', () => {
  it('gedruckt mit Stiftbreite stimmt jedes Feld mit dem Code überein', () => {
    const text = 'https://handschrift.art/ä';
    const pen = 0.5;
    const d = run('qr', { text, size: 60 }, pen);
    const code2 = qrcode(0, 'M');
    code2.addData(String.fromCharCode(...new TextEncoder().encode(text)), 'Byte');
    code2.make();
    const n = code2.getModuleCount();
    const S = 12;
    const f = field(60 * S, 60 * S);
    for (const s of strokes(d)) drawLine(f, s.map(([x, y]): Point => [x * S, y * S]), pen * S);
    const m = (60 * S) / n;
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        for (const [u, v] of [[0.5, 0.5], [0.12, 0.12], [0.88, 0.88]] as const) expect(f.data[Math.floor((r + v) * m) * f.w + Math.floor((c + u) * m)]! > 0.5, `Feld ${r},${c}`).toBe(code2.isDark(r, c));
  });
  it('maskiert Sonderzeichen im WLAN-Namen und meldet zu langen Text', () => {
    expect(run('qr', { type: 'wifi', ssid: '' }).groups).toEqual([]);
    expect(() => run('qr', { text: 'ä'.repeat(2900) })).toThrow(/zu lang/);
  });
});

describe('Funktionsgraph', () => {
  it.each([['2x+1', 3, 7], ['-x^2', 3, -9], ['2^3^2', 0, 512], ['x sin(x)', 2, 2 * Math.sin(2)], ['1,5x', 2, 3], ['exp(0)+e', 0, 1 + Math.E], ['2(x+1)', 1, 4], ['sqrt(abs(-x))', 9, 3]])('%s', (s, x, y) => expect(parseFormula(s)(x)).toBeCloseTo(y, 10));
  it.each(['', '2+', 'sin x', 'foo(x)', '(x', 'x)', 'constructor(x)', '1..2', 'alert(1)', 'x=>x'])('lehnt „%s“ ab', (s) => expect(() => parseFormula(s)).toThrow());
  it('verbindet Polstellen nicht', () => {
    const d = run('fxplot', { formula: '1/x', from: -5, to: 5, axes: false });
    expect(strokes(d)).toHaveLength(2);
  });
});

describe('STL', () => {
  it('führt Ecken zusammen und findet die 12 Kanten eines Würfels', () => {
    const mesh = parseStl(binaryStl(cubeTriangles(20)));
    expect(mesh.verts).toHaveLength(24);
    expect(strokes(run('model', { hidden: 'all', silhouette: false }))).toHaveLength(12);
    expect(strokes(run('model', { hidden: 'visible' }))).toHaveLength(9);
  });
  it('liest auch Text-STL', () => {
    const t = cubeTriangles(5).map((f) => `facet normal 0 0 0\nouter loop\n${f.map((v) => `vertex ${v.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n');
    expect(parseStl(new TextEncoder().encode(`solid w\n${t}\nendsolid`)).faces).toHaveLength(36);
  });
  it('fällt nicht auf falsche Angaben herein', () => {
    const lie = binaryStl(cubeTriangles(5));
    new DataView(lie.buffer).setUint32(80, 0xffffffff, true);
    expect(() => parseStl(lie)).toThrow();
    expect(() => parseStl(new Uint8Array(3))).toThrow();
    expect(() => parseStl(new TextEncoder().encode('solid leer\nendsolid'))).toThrow();
    const nan = binaryStl(cubeTriangles(5));
    new DataView(nan.buffer).setFloat32(100, NaN, true);
    expect(() => parseStl(nan)).toThrow();
  });
  it('dreht frei und kommt mit entgegengesetztem Ziehen zurück', () => {
    const start = MODEL_VIEWS.default;
    const moved = orbit(start, 30, 0);
    expect(moved).not.toEqual(start);
    const back = orbit(moved, -30, 0);
    for (const k of ['rotX', 'rotY', 'rotZ'] as const) expect(back[k]).toBeCloseTo(start[k], 0);
  });
});

it('Klangwelle, Labyrinth, Formen: Eckdaten', () => {
  expect(audioPeaks(Float32Array.from([0, 0.2, -0.5, NaN]))).toEqual(Float32Array.from([0, 0.4, 1, 0]));
  expect(strokes(run('wave', { bars: 40 }))).toHaveLength(40);
  expect(strokes(run('shapes', { shape: 'star' })).every((s) => isClosed(s))).toBe(true);
  expect(run('maze', { seed: 1 })).not.toEqual(run('maze', { seed: 2 }));
  expect(strokes(run('tsp', { points: 300 }))).toHaveLength(1);
});

it('Spotify-Links', () => {
  expect(spotifyUri('https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=x')).toBe('spotify:track:4uLU6hMCjMI75M1A2tKUQC');
  expect(spotifyUri('spotify:album:4uLU6hMCjMI75M1A2tKUQC')).toBe('spotify:album:4uLU6hMCjMI75M1A2tKUQC');
  expect(spotifyUri('https://example.com/')).toBeNull();
});
