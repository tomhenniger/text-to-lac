import { expect, test } from 'vitest';
import type { PlateSheet } from '../../src/engine/plate/index.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { sheetToMat, transformer } from '../../src/engine/geometry.ts';
import { newPaper } from '../../src/engine/papers.ts';
import { paperFrom } from '../../src/engine/plate/index.ts';
import { carry, follow, inOrder, sized, textOn } from '../../src/features/plate/reading.ts';

const sheet = (matX: number, matY: number, rotation: number, w = 148, h = 210, over: Partial<PlateSheet> = {}): PlateSheet => ({ pose: { preset: 'custom', w, h, matX, matY, rotation }, corners: [[0, 0], [0, 0], [0, 0], [0, 0]], error: 0.3, doubts: [], places: [], ruling: null, ...over });
const no = { dx: 0, dy: 0 };

test('Dieselbe Stelle auf der Matte, von zwei Blättern aus gesehen', () => {
  const [a, b] = [sheet(20, 30, -3).pose, sheet(180, 60, 12).pose];
  const t = { x: 40, y: 50, scale: 1.5, rotation: 5 };
  const u = carry(t, a, b);
  const [p, q] = [sheetToMat(a)(transformer(t)([10, 7])), sheetToMat(b)(transformer(u)([10, 7]))];
  expect(q[0]).toBeCloseTo(p[0], 6);
  expect(q[1]).toBeCloseTo(p[1], 6);
  const back = carry(u, b, a);
  expect(back.x).toBeCloseTo(40, 6);
  expect(back.rotation).toBeCloseTo(5, 6);
});

test('Auf einem anderen linierten Blatt sitzt der Text auf dessen Linien', async () => {
  const face = (await loadBuiltinFont('EMSReadability'))!;
  const lined = sheet(20, 60, -4, 148, 210, { ruling: { ruling: 'lined', rulingSpacing: 9.5, rulingTop: 30 } });
  const mat = newPaper('none');
  const { content, transform } = textOn(lined, null, 'abc', face, mat, no);
  const onSheet = carry(transform, mat, lined.pose);
  const line = (onSheet.y + content.size - 30) / 9.5;
  expect(line).toBeCloseTo(Math.round(line), 6);
  expect(content.lineHeight * content.size).toBeCloseTo(9.5, 6);
  expect(onSheet.rotation).toBeCloseTo(0, 6);
  // Ist es das Blatt des Dokuments, hält die Ebene sich selbst an die Linien.
  expect(textOn(lined, null, 'abc', face, paperFrom(lined, mat), no).content.onRuling).toBe(true);
});

test('Neues Foto: gleiche Größe, dann die Nähe; Größe vorgeben behält Mitte und Richtung', () => {
  const old = [sheet(10, 10, 0), sheet(170, 10, 0, 105, 148)];
  expect(follow(old, [sheet(165, 20, 3, 105, 148), sheet(12, 18, 2)])).toEqual([1, 0]);
  expect(follow(old, [sheet(12, 18, 2)])).toEqual([0, null]);
  const [a, , c] = sized(sheet(50, 50, 0, 100, 200), 160, 120);
  expect([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]).toEqual([100, 150]);
  expect(c[0] - a[0]).toBe(120);
});

test('Felder zählen Zeile für Zeile', () => {
  const at = (x: number, y: number) => ({ kind: 'box' as const, x, y, w: 30, h: 10, baseline: null });
  expect(inOrder(sheet(0, 0, 0, 148, 210, { places: [at(60, 40), at(10, 41), at(10, 20)] })).places.map((p) => [p.x, p.y])).toEqual([[10, 20], [10, 41], [60, 40]]);
});
