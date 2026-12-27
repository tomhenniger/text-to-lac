import { describe, expect, test } from 'vitest';
import { transformer } from '../../src/engine/geometry.ts';
import type { Transform } from '../../src/engine/types.ts';
import { ACTUAL, fit, keepVisible, nextStop, toSheet, zoomAt } from '../../src/ui/canvas/camera.ts';
import { around, compose, invert, near } from '../../src/ui/canvas/geometry.ts';
import { snapBox, snapLines } from '../../src/ui/canvas/snap.ts';

const none = { left: 0, top: 0, right: 0, bottom: 0 };
const [a, b]: [Transform, Transform] = [{ x: 3, y: -7, scale: 1.7, rotation: 33 }, { x: 12, y: 5, scale: 0.4, rotation: -80 }];

test('Lagen lassen sich verketten und umkehren', () => {
  const [p, q] = [transformer(compose(a, b))([4, 9]), transformer(a)(transformer(b)([4, 9]))];
  expect(p[0]).toBeCloseTo(q[0]);
  expect(p[1]).toBeCloseTo(q[1]);
  expect(near(compose(a, invert(a)), { x: 0, y: 0, scale: 1, rotation: 0 }, 1e-9)).toBe(true);
  expect(transformer(around([10, 20], 3, 45))([10, 20]).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([10, 20]);
});

describe('Kamera', () => {
  test('eingepasst wie im Entwurf: A4 quer im Pro-Modus 85 %, A5 im einfachen 90 %', () => {
    expect(fit({ minX: 0, minY: 0, maxX: 297, maxY: 210 }, 1440, 900, { left: 63, top: 95, right: 289, bottom: 27 }).scale / ACTUAL).toBeCloseTo(0.85);
    expect(fit({ minX: 0, minY: 0, maxX: 148, maxY: 210 }, 1440, 900, { left: 0, top: 60, right: 368, bottom: 60 }).scale / ACTUAL).toBeCloseTo(0.9);
  });
  test('Zoom hält den Punkt und bleibt in Grenzen', () => {
    const c = { x: 40, y: 60, scale: 3 };
    const [before, after] = [toSheet(c, [300, 200]), toSheet(zoomAt(c, 9, [300, 200]), [300, 200])];
    expect(after[0]).toBeCloseTo(before[0]);
    expect(zoomAt(c, 1e9, [0, 0]).scale).toBeCloseTo(64 * ACTUAL);
  });
  test('das Blatt geht nie verloren', () => {
    expect(keepVisible({ x: 9999, y: -9999, scale: 2 }, { w: 100, h: 100 }, 800, 600, none)).toEqual({ x: 736, y: -136, scale: 2 });
  });
  test('Stufen gehen auf runde Werte', () => {
    expect(nextStop(0.85 * ACTUAL, true) / ACTUAL).toBeCloseTo(1);
    expect(nextStop(0.85 * ACTUAL, false) / ACTUAL).toBeCloseTo(0.75);
  });
});

test('Einrasten nimmt je Achse die nächste Linie in Reichweite', () => {
  const lines = snapLines({ w: 200, h: 100 }, [{ minX: 20, minY: 10, maxX: 60, maxY: 30 }], { x: [150], y: [] });
  expect(snapBox({ minX: 21, minY: 40, maxX: 41, maxY: 44 }, lines, 2)).toMatchObject({ dx: -1, dy: 0, y: null });
  expect(snapBox({ minX: 89.5, minY: 47, maxX: 109.5, maxY: 52 }, lines, 2)).toMatchObject({ dx: 0.5, dy: 0.5 });
  expect(snapBox({ minX: 125, minY: 80, maxX: 148.6, maxY: 85 }, lines, 2).x?.at).toBe(150);
});
