import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSync } from '../../src/engine/job.ts';
import { features, type Round } from '../../src/engine/model3d/features.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { buildMesh, type Soup } from '../../src/engine/model3d/mesh.ts';
import { dog, lantern, sphere, toStl, torus, vase, wreck } from '../support/models.ts';
import { moulding, oval, plate, shaft, turned } from '../support/solids.ts';

const rounds = (s: Soup): Round[] => runSync(features(runSync(buildMesh(s)))).rounds;
/** Kurzform zum Vergleichen: Art, innen oder außen, Halbmesser, Länge, Winkel. */
const brief = (list: readonly Round[]): string[] =>
  list
    .map((r) => `${r.kind} ${r.hollow ? 'innen' : 'außen'} ${[r.r, r.r2].map((v) => +v.toFixed(2)).join('/')} ${+(r.to - r.from).toFixed(2)} ${Math.round(r.sweep)}`)
    .sort();
const PLATE = [
  ...Array<string>(4).fill('cone außen 8/7 1 90'),
  'cone innen 3.3/6 2.7 360',
  ...Array<string>(4).fill('cylinder außen 8/8 9 90'),
  'cylinder innen 3.3/3.3 7.3 360',
  ...Array<string>(4).fill('cylinder innen 3/3 10 360'),
  ...Array<string>(2).fill('cylinder innen 4/4 10 180'),
  'cylinder innen 4/4 6 360',
];

describe('Formen erkennen', () => {
  it('Platte: Bohrungen, Sackloch, Senkung, Langloch, runde Ecken und Fase, grob wie fein vernetzt', () => {
    for (const n of [24, 48, 96, 200]) expect(brief(rounds(plate(n))), String(n)).toEqual(PLATE);
  });

  it('die Werte stimmen auf 0,01 mm, auch gedreht und als STL', async () => {
    for (const s of [plate(), turned(plate(), 30, 20), turned(plate(), -75, 200)]) {
      const found = rounds(s);
      // Gekippt liegt die Achse je nach Richtung andersherum; die Halbmesser eines Kegels tauschen dann die Plätze.
      expect(found.map((r) => `${r.kind} ${[r.r, r.r2].map((v) => v.toFixed(2)).sort().join('/')}`).sort()).toEqual(rounds(plate()).map((r) => `${r.kind} ${[r.r, r.r2].map((v) => v.toFixed(2)).sort().join('/')}`).sort());
      const stl = runSync(features(await loadModel(toStl(s), 'p.stl'))).rounds;
      expect(stl.length).toBe(found.length);
      for (const [i, r] of brief(stl).entries()) expect(r).toBe(brief(found)[i]);
    }
  });

  it('offene und geschlossene Enden', () => {
    const found = rounds(plate());
    const at = (r: number, length: number): Round => found.find((o) => o.kind === 'cylinder' && o.hollow && Math.abs(o.r - r) < 0.01 && Math.abs(o.to - o.from - length) < 0.01)!;
    expect(at(3, 10).open).toEqual([true, true]);
    expect(at(4, 6).open).toEqual([false, true]);
  });

  it('Viertelrund, Hohlkehle, Fasen und Absätze einer Welle', () => {
    expect(brief(rounds(moulding()))).toEqual(['cylinder außen 6/6 80 90']);
    expect(brief(rounds(shaft()))).toEqual(['cone außen 19/20 1 360', 'cone außen 9/10 1 360', 'cylinder außen 10/10 29 360', 'cylinder außen 20/20 17 360', 'torus innen 2/12 0 360']);
  });

  it('Ring und Kugel haben genau einen Halbmesser', () => {
    expect(brief(rounds(torus(30, 8, 96, 48)))).toEqual(['torus außen 8/30 0 360']);
    expect(brief(rounds(sphere(20, 96)))).toEqual(['torus außen 20/0 0 360']);
  });

  it('freie Formen bekommen keinen Halbmesser', () => {
    for (const s of [oval(), vase(), dog(2), lantern(2)]) expect(rounds(s)).toEqual([]);
  });

  it('unregelmäßig vernetzt: der Winkel', async () => {
    const m = await loadModel(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../fixtures/winkel.3mf'))), 'w.3mf');
    expect(brief(runSync(features(m)).rounds)).toEqual([
      'cylinder außen 14/14 10 90', 'cylinder außen 17/17 8 360', 'cylinder außen 8/8 8 90', 'cylinder außen 8/8 8 90', 'cylinder innen 10/10 18 360',
      'cylinder innen 2.75/2.75 4 360', 'cylinder innen 2.75/2.75 4 360', 'cylinder innen 4.5/4.5 10 360', 'cylinder innen 5/5 4 360', 'cylinder innen 5/5 4 360',
    ]);
  });

  it('kaputte und sehr feine Netze: kein Absturz, schnell', () => {
    expect(brief(rounds(wreck(plate())))).toEqual(expect.arrayContaining(['cylinder innen 3/3 10 360', 'cylinder außen 8/8 9 90']));
    rounds(wreck(vase(), 3));
    const mesh = runSync(buildMesh(torus(30, 8, 500, 200)));
    expect(mesh.tri.length / 3).toBe(200_000);
    const before = performance.now();
    expect(brief(runSync(features(mesh)).rounds)).toEqual(['torus außen 8/30 0 360']);
    expect(performance.now() - before).toBeLessThan(15_000);
  });
});
