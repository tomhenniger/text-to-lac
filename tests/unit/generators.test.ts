import qrcode from 'qrcode-generator';
import { describe, expect, it } from 'vitest';
import { EngineError } from '../../src/engine/errors.ts';
import { bbox, isClosed, strokeLength } from '../../src/engine/geometry.ts';
import { spotifyUri } from '../../src/engine/generators/codes.ts';
import { parseFormula } from '../../src/engine/generators/fxplot.ts';
import { audioPeaks } from '../../src/engine/generators/media.ts';
import { drawLine, field } from '../../src/engine/imaging/raster.ts';
import { generate, generateJob, GENERATORS, type Generator, startValues } from '../../src/engine/generators/index.ts';
import { runAsync, runSync } from '../../src/engine/job.ts';
import type { Lettering } from '../../src/engine/lettering.ts';
import { cameraAt, orbit, viewFromEuler } from '../../src/engine/model3d/camera.ts';
import { buildMesh } from '../../src/engine/model3d/mesh.ts';
import { parseStl } from '../../src/engine/model3d/stl.ts';
import { defaults, type ParamValues } from '../../src/engine/params.ts';
import type { Drawing, Point, Stroke } from '../../src/engine/types.ts';
import { inputFor } from '../support/inputs.ts';
import { binaryStl, cubeTriangles } from '../support/stl.ts';
import { stats } from '../support/plot.ts';

const make = (g: Generator, values: ParamValues, penWidth = 0.4): Drawing => generate(g.id, values, { penWidth, input: inputFor(g.needs?.kind) });
const lines = (d: Drawing): Stroke[] => d.groups.flatMap((q) => q.strokes);

function checkFrame(d: Drawing): void {
  const b = bbox(lines(d));
  expect(b).not.toBeNull();
  expect(b!.minX).toBeGreaterThan(-0.5);
  expect(b!.minY).toBeGreaterThan(-0.5);
  expect(b!.maxX).toBeLessThan(d.w + 0.5);
  expect(b!.maxY).toBeLessThan(d.h + 0.5);
}

describe('Verzeichnis', () => {
  it('hat eindeutige Kennungen, zwei bis vier Voreinstellungen und nur gültige Werte darin', () => {
    expect(new Set(GENERATORS.map((g) => g.id)).size).toBe(GENERATORS.length);
    for (const g of GENERATORS) {
      expect(g.presets.length, g.id).toBeGreaterThanOrEqual(2);
      expect(g.presets.length, g.id).toBeLessThanOrEqual(4);
      for (const p of g.presets)
        for (const [key, value] of Object.entries(p.values)) {
          const q = g.params.find((x) => x.key === key);
          expect(q, `${g.id}/${p.id}: ${key}`).toBeDefined();
          if (q!.kind === 'number') {
            expect(value, `${g.id}/${p.id}: ${key}`).toBeGreaterThanOrEqual(q!.min);
            expect(value, `${g.id}/${p.id}: ${key}`).toBeLessThanOrEqual(q!.max);
          }
          if (q!.kind === 'select') expect(q!.options.map((o) => o.value)).toContain(value);
        }
    }
  });
});

for (const g of GENERATORS) {
  describe(g.label.de, () => {
    for (const p of g.presets) {
      it(`${p.label.de}: wiederholbar, im Rahmen, mit vertretbarem Aufwand`, () => {
        const d = make(g, p.values);
        expect(make(g, p.values)).toEqual(d);
        checkFrame(d);
        const s = stats(lines(d));
        // Ein Punktraster besteht nur aus Punkten: viele Striche, und der Weg dazwischen ist länger als sie selbst.
        if (p.values.type === 'dots') return expect(s.strokes).toBeLessThan(1500);
        expect(s.strokes).toBeLessThan(1500);
        // Leerfahrten bleiben kürzer als die gezeichnete Strecke.
        expect(s.travel).toBeLessThan(s.drawn);
      });
    }
    // Text fällt hier bewusst auf die Vorgabe zurück.
    it.each([
      ['kleinste', 'min'],
      ['größte', 'max'],
    ] as const)('%s Werte aller Regler', (_, edge) => {
      const values = Object.fromEntries(g.params.flatMap((p) => (p.kind === 'number' ? [[p.key, p[edge]]] : [])));
      for (const pen of [0.2, 1])
        try {
          checkFrame(make(g, values, pen));
        } catch (e) {
          // Zu klein für den Stift, „bis“ nicht größer als „von“, Kurve ohne Ausdehnung: Das wird gesagt statt falsch gezeichnet.
          if (!(e instanceof EngineError) || !['qr', 'fxplot', 'spiro'].includes(g.id)) throw e;
        }
    });
    const seed = g.params.find((p) => p.key === 'seed');
    // Beim Modell und bei Karten wirkt der Startwert nur auf einzelne Verzierungen.
    if (seed && g.id !== 'letter' && g.id !== 'model')
      it('anderer Startwert, anderes Bild', () => {
        expect(make(g, { seed: 2 })).not.toEqual(make(g, { seed: 3 }));
      });
  });
}

it('ein laufender Generator lässt sich abbrechen', async () => {
  const signal = { aborted: false };
  const run = runAsync(generateJob('contours', { w: 300, h: 255 }, { penWidth: 0.3, input: null }), {
    signal,
    slice: 1,
    onProgress: () => (signal.aborted = true),
  });
  await expect(run).rejects.toMatchObject({ code: 'aborted' });
});

describe('Umschläge und Karten', () => {
  const letter = GENERATORS.find((g) => g.id === 'letter')!;
  const LONG = 'Donaudampfschifffahrtsgesellschaft mbH & Co. KG\nAbteilung Wareneingang\nz. Hd. Erika Mustermann\nMusterstraße 1234a\n12345 Musterstadt am See';
  it.each(['dl', 'c6', 'c5'])('%s: Marke und Strichcode-Zone bleiben frei, auch mit langer Anschrift', (format) => {
    const d = make(letter, { format, to: LONG, from: LONG, cap: 12, decor: 'twig' });
    for (const [x, y] of lines(d).flat()) {
      expect(x > d.w - 74 && y < 40, `Marke bei ${x},${y}`).toBe(false);
      expect(y, 'Strichcode-Zone').toBeLessThan(d.h - 15);
    }
  });
});

describe('3D-Modell aus alten Projekten', () => {
  it('übernimmt die Drehung aus v1', () => {
    // v1 drehte mit Rx · Ry · Rz und y nach oben. Die Zeilen der Matrix sind rechts, oben und zum Betrachter hin.
    const mul = (p: number[][], q: number[][]): number[][] => p.map((r) => [0, 1, 2].map((j) => r.reduce((t, v, k) => t + v * q[k]![j]!, 0)));
    const turn = (deg: number): [number, number] => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    for (const [x, y, z] of [[0, 0, 0], [25.7, 36, 0], [35.3, 45, 0], [90, 0, 0], [-90, 30, 0], [12, -140, 75], [170, 20, -60]] as const) {
      const [[a, b], [c, d], [e, f]] = [turn(x), turn(y), turn(z)];
      const r = mul(mul([[1, 0, 0], [0, a, -b], [0, b, a]], [[c, 0, d], [0, 1, 0], [-d, 0, c]]), [[e, -f, 0], [f, e, 0], [0, 0, 1]]);
      const v = viewFromEuler(x, y, z);
      const cam = cameraAt(v.yaw, v.pitch, v.roll);
      for (const [row, axis] of [[r[0]!, cam.right], [r[1]!, cam.up], [r[2]!, cam.toward]] as const)
        [row[0]!, -row[2]!, row[1]!].forEach((want, i) => expect(axis[i], `${x}/${y}/${z}`).toBeCloseTo(want, 3));
    }
    expect(viewFromEuler(35.3, 45, 0).pitch).toBeCloseTo(35.3, 1);
    const d = make(GENERATORS.find((g) => g.id === 'model')!, { rotX: 25.7, rotY: 36, rotZ: 0, hidden: 'dashed', crease: 30, size: 120 });
    expect([d.w, d.h]).toEqual([120, 120]);
  });
  it('dreht mit der Maus um die Achsen des Bildschirms', () => {
    const start = { yaw: 20, pitch: 30, roll: 0 };
    expect(orbit({ yaw: 0, pitch: 0, roll: 0 }, 0, 30)).toMatchObject({ pitch: 30, yaw: 0 });
    const there = orbit(start, 25, 0);
    const back = orbit(there, -25, 0);
    for (const k of ['yaw', 'pitch', 'roll'] as const) expect(back[k]).toBeCloseTo(start[k], 1);
  });
});

const run = (id: string, params: ParamValues = {}, penWidth = 0.4): Drawing => generate(id, params, { penWidth, input: inputFor(GENERATORS.find((g) => g.id === id)?.needs?.kind) });
const strokes = lines;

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
    const base = { ...defaults(g.params), ...(g.id === 'model' ? { shading: 'none' } : {}) };
    const sets: ParamValues[] = [base, ...g.params.flatMap((p) => (p.kind === 'number' && !['from', 'to'].includes(p.key) ? [{ ...base, [p.key]: p.min }, { ...base, [p.key]: p.max }] : p.kind === 'select' ? p.options.map((o) => ({ ...base, [p.key]: o.value })) : p.kind === 'bool' ? [{ ...base, [p.key]: !p.default }] : []))];
    for (const s of sets) {
      // 10 mm sind für diesen Link und Stift zu klein; das sagt eine eigene Meldung.
      if (id === 'qr' && s.size === 10) continue;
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

describe('Würfel aus einer STL', () => {
  const cube = runSync(buildMesh(runSync(parseStl(binaryStl(cubeTriangles(20))))));
  it('schreibt das Schriftfeld in der Sprache, die in den Werten steht', () => {
    const words = (lang: string): string[] => {
      const said: string[] = [];
      const lettering: Lettering = (text) => (said.push(text), { strokes: [], width: 1 });
      generate('model', { layout: 'technical', author: 'T', lang }, { penWidth: 0.4, input: { kind: 'mesh', mesh: cube }, lettering });
      return said;
    };
    expect(words('de')).toEqual(expect.arrayContaining(['Gezeichnet', 'Datum']));
    expect(words('en')).toEqual(expect.arrayContaining(['Drawn by', 'Date']));
  });
  const draw = (params: ParamValues): Drawing => generate('model', { rotX: 25.7, rotY: 36, rotZ: 0, ...params }, { penWidth: 0.4, input: { kind: 'mesh', mesh: cube } });
  const count = (d: Drawing): number => strokes(d).reduce((n, s) => n + s.length - 1, 0);
  it('kennt den Umriss-Schalter unter seinem alten Namen', () => {
    expect(draw({ edges: false, silhouette: false })).toEqual(draw({ edges: false, outline: false }));
    expect(draw({ edges: false, silhouette: false })).not.toEqual(draw({ edges: false }));
  });
  it('hat 12 Kanten, davon 9 sichtbar', () => {
    const visible = draw({ hidden: 'visible' });
    expect(count(visible)).toBe(9);
    // Je drei von vier gleich langen Kanten sind sichtbar. Verdeckte setzen an Kreuzungen und Enden kurz aus.
    const ink = (d: Drawing): number => strokes(d).reduce((n, q) => n + strokeLength(q), 0);
    const ratio = ink(draw({ hidden: 'all' })) / ink(visible);
    expect(ratio).toBeGreaterThan((12 / 9) * 0.97);
    expect(ratio).toBeLessThan((12 / 9) * 1.001);
  });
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

it('Stifttest und Funktion schreiben Zahlen in der Schreibsprache, alte Projekte weiter mit Komma', () => {
  const words = (id: string, lang?: 'de' | 'en'): string[] => {
    const seen: string[] = [];
    const lettering: Lettering = (t) => (seen.push(t), { strokes: [], width: 0 });
    const g = GENERATORS.find((x) => x.id === id)!;
    generate(id, lang ? startValues(g, lang, id === 'fxplot' ? { from: -1, to: 1 } : {}) : id === 'fxplot' ? { from: -1, to: 1 } : {}, { penWidth: 0.4, input: null, lettering });
    return seen;
  };
  for (const id of ['pentest', 'fxplot']) {
    expect(words(id, 'en').join(' ')).toMatch(/0\.\d/);
    expect(words(id, 'en').join(' ')).not.toContain(',');
    expect(words(id, 'de').join(' ')).toMatch(/0,\d/);
    expect(words(id).join(' ')).toMatch(/0,\d/);
  }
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
