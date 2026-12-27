import { describe, expect, it } from 'vitest';
import { captureGlyph, newFont, openTasks, putGlyph } from '../../src/engine/font/build.ts';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { proofOf } from '../../src/engine/font/proof.ts';
import { bbox } from '../../src/engine/geometry.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { cellSize, filledCells, inkOf, pagesOf, shapeOf } from '../../src/features/capture/cells.ts';
import { slotsOf } from '../../src/features/capture/session.ts';

const A: Stroke[] = [[[0.4, 0], [0.7, -0.68], [1, 0]]];

describe('Übungsblatt', () => {
  it('passt sich an: iPad quer, Telefon', () => {
    expect(cellSize('narrow', 814, 670)).toMatchObject({ w: 98, h: 134, cols: 8, rows: 4 });
    const phone = cellSize('narrow', 366, 440);
    expect(phone.cols).toBe(4);
    expect(phone.cols * phone.w).toBeLessThanOrEqual(366);
  });
  it('mischt schmale und breite Kästchen nie und verliert keines', () => {
    const slots = slotsOf('detailed', 'de', '');
    const size = (s: Parameters<typeof cellSize>[0]) => cellSize(s, 814, 670);
    const pages = pagesOf(slots, size);
    expect(pages.reduce((n, p) => n + p.to - p.from, 0)).toBe(slots.length);
    for (const p of pages) expect(new Set(slots.slice(p.from, p.to).map(shapeOf)).size).toBe(1);
  });
  it('zeigt eine gespeicherte Form an derselben Stelle über der Grundlinie wieder', () => {
    const glyph = captureGlyph({ strokes: A as Stroke[], baseline: 0, cap: 1 }, 'x')!;
    const box = bbox(inkOf(glyph, { w: 98, cap: 48 }).strokes)!;
    expect(box.minY).toBeCloseTo(-0.68, 1);
    expect(box.maxY).toBeCloseTo(0, 1);
    expect((box.minX + box.maxX) / 2).toBeCloseTo(98 / 48 / 2, 1);
    const font = putGlyph(newFont('f', 'f', 'basic', ''), 'a', glyph, '');
    const tasks = openTasks(newFont('g', 'g', 'basic', ''), 'minimum', 'de', false);
    expect([...filledCells(font, tasks, () => ({ w: 98, cap: 48 })).keys()]).toEqual([tasks.findIndex((t) => t.key === 'a')]);
  });
});

it('der Probetext trennt Eigenes von Ergänztem', async () => {
  const hand = (await loadBuiltinFont('EMSFelix'))!;
  let font = newFont('f', 'f', 'basic', '');
  for (const k of 'abn') font = putGlyph(font, k, { ...hand.glyphs.get(k)![0]!, id: k, source: 'screen' }, '');
  const proof = proofOf({ font, text: 'Bann', size: 5, width: null }, [hand]);
  const count = Object.fromEntries(proof.groups.map((g) => [g.origin, g.strokes.length]));
  expect(count.own).toBeGreaterThan(0);
  expect(count.borrowed! + count.derived!).toBeGreaterThan(0);
  expect(proof.filled.map((x) => x.key)).toContain('ä');
  expect(proof.filled.map((x) => x.key)).not.toContain('a');
  expect(proof.groups.flatMap((g) => g.strokes.flat()).every((p: Point) => p.every(Number.isFinite))).toBe(true);
});
