import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bbox } from '../../src/engine/geometry.ts';
import { GENERATORS, type Generator, runGenerator } from '../../src/engine/generators/index.ts';
import { runAsync, runSync } from '../../src/engine/job.ts';
import { plainLettering } from '../../src/engine/lettering.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import type { ParamValues } from '../../src/engine/params.ts';
import type { Drawing, Stroke } from '../../src/engine/types.ts';
import { stats } from '../support/plot.ts';

const winkel = await loadModel(new Uint8Array(readFileSync(new URL('../fixtures/winkel.3mf', import.meta.url))), 'winkel.3mf');
const make = (g: Generator, values: ParamValues, pen = 0.4): Drawing =>
  runSync(runGenerator(g, values, { pen, lang: 'de', lettering: plainLettering, quality: 'full', ...(g.needs === 'model' && { model: winkel }) }));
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
      for (const pen of [0.2, 1]) checkFrame(make(g, values, pen));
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
  const g = GENERATORS.find((x) => x.id === 'contours')!;
  const signal = { aborted: false };
  const run = runAsync(runGenerator(g, { w: 300, h: 255 }, { pen: 0.3, lang: 'de', lettering: plainLettering, quality: 'full' }), {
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
