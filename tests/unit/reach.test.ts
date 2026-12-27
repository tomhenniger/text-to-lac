import { describe, expect, it } from 'vitest';
import { betterPlace } from '../../src/engine/better.ts';
import { type Box, sheetToMat } from '../../src/engine/geometry.ts';
import { findViolations, type Offset, type PlotGroup, reachable } from '../../src/engine/output/guard.ts';
import { newPaper } from '../../src/engine/papers.ts';
import { paperMargins, writableArea } from '../../src/engine/place.ts';
import { boxPoly, limits, reachableBox, unreachable } from '../../src/engine/reach.ts';
import type { Paper, Point, Stroke } from '../../src/engine/types.ts';

const NONE: Offset = { dx: 0, dy: 0 };
const SHIFT: Offset = { dx: 1.5, dy: -0.8 };
const at = (p: Paper, matX: number, matY: number, rotation = 0): Paper => ({ ...p, matX, matY, rotation });
/** Toms Blatt: ragt hinten 21 mm über den Stiftbereich, vorn über die Platte. */
const toms = at(newPaper('A4P'), 54, 24, -0.6);
const group = (paper: Paper, strokes: Stroke[]): PlotGroup => ({ layerId: 'a', name: 'a', color: '#000', penWidth: 0.5, process: 'draw', strokes: strokes.map((s) => s.map(sheetToMat(paper))) });
const blocked = (paper: Paper, p: Point, offset: Offset): boolean => findViolations([group(paper, [[p, p]])], offset).length > 0;

/** Viele Lagen, immer dieselben. */
let seed = 7;
const random = (lo: number, hi: number): number => {
  seed = (seed * 48271) % 2147483647;
  return lo + ((hi - lo) * seed) / 2147483647;
};
const POSES: Paper[] = [
  toms,
  ...(['A4P', 'A4L', 'A5P', 'DL', 'A3P'] as const).flatMap((preset) =>
    [0, -0.6, 3, 45, 90, 177, 270].flatMap((r) => Array.from({ length: 6 }, () => {
      const p = at(newPaper(preset), 0, 0, r);
      const [x, y] = sheetToMat(p)([p.w / 2, p.h / 2]);
      return { ...p, matX: random(90, 210) - x, matY: random(90, 240) - y };
    })),
  ),
];

describe('unerreichbare Fläche', () => {
  it('ist genau das, was der Export sperrt', () => {
    let [dead, live] = [0, 0];
    for (const paper of POSES) for (const offset of [NONE, SHIFT]) {
      const { hatch, zones, share } = unreachable(paper, offset);
      // Jeder Punkt der Schraffur ist gesperrt, bis auf den Rand.
      for (const s of hatch) {
        const [a, b] = [s[0]!, s.at(-1)!];
        for (const t of [0.02, 0.5, 0.98]) {
          const p: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1) expect(blocked(paper, p, offset)).toBe(true);
        }
      }
      // Und jeder gesperrte Punkt des Blatts liegt an der Schraffur.
      const near = ([x, y]: Point): boolean => hatch.some(([a, b]) => {
        const [dx, dy] = [b![0] - a![0], b![1] - a![1]];
        const t = Math.max(0, Math.min(1, ((x - a![0]) * dx + (y - a![1]) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(x - a![0] - t * dx, y - a![1] - t * dy) < 4.1;
      });
      let hits = 0;
      const n = 300;
      for (let i = 0; i < n; i++) {
        const p: Point = [random(0, paper.w), random(0, paper.h)];
        const no = blocked(paper, p, offset);
        if (no) {
          hits++;
          dead++;
          expect(zones.length).toBeGreaterThan(0);
          const clear = limits(paper, offset).some((l) => l.nx * p[0] + l.ny * p[1] - l.at > 4);
          const inner = p[0] > 4 && p[1] > 4 && p[0] < paper.w - 4 && p[1] < paper.h - 4;
          if (clear && inner) expect(near(p)).toBe(true);
        } else live++;
      }
      expect(Math.abs(hits / n - share)).toBeLessThan(0.13);
    }
    expect(Math.min(dead, live)).toBeGreaterThan(1000);
  });

  it('nennt Seite und Maß', () => {
    const plain = unreachable(newPaper('A4P'));
    expect(plain.zones.map((z) => [z.side, Math.round(z.depth), z.even])).toEqual([['back', 44, true]]);
    expect(plain.edges).toHaveLength(1);
    const own = unreachable(toms).zones.map((z) => [z.side, Math.round(z.depth), z.even]);
    expect(own).toEqual([['back', 23, false], ['front', 21, false]]);
    expect(unreachable(at(newPaper('C6'), 80, 80)).hatch).toEqual([]);
  });
});

describe('Platz für Neues', () => {
  const size = (b: Box): number => (b.maxX - b.minX) * (b.maxY - b.minY);

  it('liegt auf jeder Lage im erreichbaren Bereich', () => {
    let some = 0;
    for (const paper of POSES) for (const offset of [NONE, SHIFT]) {
      const b = writableArea(paper, offset);
      const m = paperMargins(paper);
      expect(b.maxX).toBeGreaterThan(b.minX);
      expect(b.maxY).toBeGreaterThan(b.minY);
      const reach = reachableBox({ minX: m.left, minY: m.top, maxX: paper.w - m.right, maxY: paper.h - m.bottom }, limits(paper, offset));
      if (reach.maxX - reach.minX < 10 || reach.maxY - reach.minY < 10) continue;
      some++;
      const poly = boxPoly(b);
      expect(findViolations([group(paper, [[...poly, poly[0]!]])], offset)).toEqual([]);
    }
    expect(some).toBeGreaterThan(300);
  });

  it('ist bei schiefer Lage das größte aufrechte Rechteck', () => {
    for (const paper of POSES.filter((p) => p.rotation % 90 !== 0).slice(0, 60)) {
      const all = limits(paper);
      const box: Box = { minX: 0, minY: 0, maxX: paper.w, maxY: paper.h };
      const best = size(reachableBox(box, all));
      const N = 36;
      let brute = 0;
      for (let i = 0; i < N; i++) for (let j = i + 1; j <= N; j++) {
        const [x0, x1] = [(paper.w * i) / N, (paper.w * j) / N];
        let [y0, y1] = [0, paper.h];
        for (const { nx, ny, at: a } of all) {
          const y = (a - nx * (nx > 0 ? x1 : x0)) / ny;
          if (ny > 0) y1 = Math.min(y1, y);
          else y0 = Math.max(y0, y);
        }
        if (y1 > y0) brute = Math.max(brute, (x1 - x0) * (y1 - y0));
      }
      if (brute) expect(best).toBeGreaterThanOrEqual(brute - 1e-6);
    }
  });
});

describe('bessere Lage', () => {
  it('schiebt oder dreht nur, wenn es hilft', () => {
    const a5 = betterPlace(at(newPaper('A5P'), 60, 10));
    expect(a5).toMatchObject({ kind: 'shift', dx: 0, dy: 35, all: true });
    const a4 = betterPlace(toms);
    expect(a4?.kind).toBe('turn');
    expect(a4?.all).toBe(true);
    expect(betterPlace(at(newPaper('C6'), 80, 80))).toBeNull();
    for (const p of POSES) {
      const w = betterPlace(p);
      if (w) expect(unreachable(w.paper).share).toBeLessThan(unreachable(p).share);
    }
  });
  it('holt wenigstens die Tinte herein', () => {
    const w = betterPlace(newPaper('A4P'), NONE, { minX: 20, minY: 30, maxX: 100, maxY: 60 })!;
    const b = boxPoly({ minX: 20, minY: 30, maxX: 100, maxY: 60 }).map(sheetToMat(w.paper));
    const r = reachable('draw');
    expect(b.every(([x, y]) => x >= r.minX - 1e-6 && y >= r.minY - 1e-6 && x <= r.maxX + 1e-6 && y <= r.maxY + 1e-6)).toBe(true);
  });
});
