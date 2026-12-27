import { describe, expect, it } from 'vitest';
import { drawLine, field, type Field } from '../../src/engine/imaging/raster.ts';
import { findLattices } from '../../src/engine/plate/lattice.ts';
import { rngAt } from '../../src/engine/rng.ts';
import type { Point } from '../../src/engine/types.ts';

/** Kreuze auf unruhigem Grund, dessen Helligkeit quer durchs Bild stark wechselt; `covered` bleibt leer. */
function crosses(place: (i: number, j: number) => Point, covered: (i: number, j: number) => boolean): Field {
  const f = field(1000, 1100);
  const ink = field(f.w, f.h);
  for (let j = 0; j <= 20; j++)
    for (let i = 0; i <= 20; i++) {
      if (covered(i, j)) continue;
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (i + u < 0 || i + u > 20 || j + v < 0 || j + v > 20) continue;
        const [a, b] = [place(i, j), place(i + u, j + v)];
        drawLine(ink, [a, [a[0] + (b[0] - a[0]) * 0.14, a[1] + (b[1] - a[1]) * 0.14]], 1.6);
      }
    }
  const rng = rngAt(5, 1);
  // Links fast schwarz, rechts so hell wie Papier: Ein fester Grenzwert fände nur die eine Hälfte.
  for (let i = 0; i < f.data.length; i++) f.data[i] = ((i % f.w) / f.w < 0.4 ? 0.05 : 0.62) + 0.14 * ink.data[i]! + 0.012 * (rng() - 0.5);
  return f;
}

describe('Raster aus Kreuzen', () => {
  const tilted = (i: number, j: number): Point => {
    const w = 1 + 0.008 * j;
    return [(120 + 40 * i + 2 * j) / w, (110 + 1.5 * i + 46 * j) / w];
  };

  it('findet alle sichtbaren Kreuze trotz Spiegelung, Perspektive und verdeckter Mitte', () => {
    const hidden = (i: number, j: number): boolean => i > 4 && i < 17 && j > 1;
    const [best] = findLattices(crosses(tilted, hidden));
    expect(best).toMatchObject({ cols: 21, rows: 21 });
    // Die vier Ecken haben nur zwei Arme und dürfen fehlen.
    expect(best!.nodes.length).toBeGreaterThan(21 * 21 - 12 * 19 - 10);
    for (const n of best!.nodes) {
      const [x, y] = tilted(n.i, n.j);
      expect(Math.hypot(n.at[0] - x, n.at[1] - y)).toBeLessThan(1.6);
    }
  });

  it('hält bei schräg liegender Platte nicht jedes zweite Kreuz für das Raster', () => {
    const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    const turned = (i: number, j: number): Point => [500 + 34 * ((i - 10) * c - (j - 10) * s), 550 + 34 * ((i - 10) * s + (j - 10) * c)];
    expect(findLattices(crosses(turned, () => false))[0]).toMatchObject({ cols: 21, rows: 21 });
  });

  it('erfindet in bloßem Rauschen kein Raster', () => {
    expect(findLattices(crosses(tilted, () => true)).every((l) => l.nodes.length < 25)).toBe(true);
  });
});
