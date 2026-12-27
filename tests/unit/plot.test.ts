import { describe, expect, it } from 'vitest';
import { erase, hitStroke, joinStrokes, smoothStroke, strokesIn, toBezier, itemStroke } from '../../src/engine/edit.ts';
import { dist, strokeLength, simplify } from '../../src/engine/geometry.ts';
import type { PlotGroup } from '../../src/engine/output/guard.ts';
import { drawLayer, layerSignature, placeLayers, planRoute, type Sources } from '../../src/engine/plot/document.ts';
import { chain, orderStrokes } from '../../src/engine/plot/order.ts';
import { timeline } from '../../src/engine/plot/timeline.ts';
import { rngAt } from '../../src/engine/rng.ts';
import type { Doc, Layer, Point, Stroke } from '../../src/engine/types.ts';

const group = (strokes: Stroke[], over: Partial<PlotGroup> = {}): PlotGroup => ({ layerId: 'a', name: '', color: '#000000', penWidth: 0.4, process: 'draw', strokes, ...over });
const travel = (s: Stroke[]): number => timeline([group(s)]).travelLength;

const random = (n: number, seed: number): Stroke[] => {
  const r = rngAt(seed);
  return Array.from({ length: n }, (): Stroke => {
    const p: Point = [r() * 200, 50 + r() * 200];
    return [p, [p[0] + r() * 8 - 4, p[1] + r() * 8 - 4], [p[0] + r() * 8 - 4, p[1] + r() * 8 - 4]];
  });
};
const canonical = (list: Stroke[]): string[] => list.map((s) => [JSON.stringify(s), JSON.stringify(s.slice().reverse())].sort()[0]!).sort();

describe('Reihenfolge', () => {
  it('behält jeden Strich und spart mindestens 85 % Leerweg', () => {
    const s = random(600, 1);
    const o = orderStrokes(s, [0, 0]);
    expect(canonical(o)).toEqual(canonical(s));
    expect(travel(o)).toBeLessThan(travel(s) * 0.15);
    expect(orderStrokes(s, [0, 0])).toEqual(o);
  });
  it('findet bei wenigen Strichen den kürzesten Weg fast immer', () => {
    let ours = 0;
    let best = 0;
    for (let seed = 0; seed < 15; seed++) {
      const s = random(6, 100 + seed);
      ours += travel(orderStrokes(s, [0, 0]));
      let min = Infinity;
      const walk = (at: Point, rest: Stroke[], sum: number): void => {
        if (sum >= min) return;
        if (!rest.length) min = sum;
        rest.forEach((x, i) => {
          const others = rest.filter((_, k) => k !== i);
          const [a, b] = [x[0]!, x[x.length - 1]!];
          walk(b, others, sum + dist(at, a));
          walk(a, others, sum + dist(at, b));
        });
      };
      walk([0, 0], s, 0);
      best += min;
    }
    expect(ours).toBeLessThan(best * 1.05);
  });
  it('verträgt leere Listen, Einzelpunkte und gleiche Punkte', () => {
    expect(orderStrokes([], [0, 0])).toEqual([]);
    expect(orderStrokes([[[1, 1], [2, 2]]], [3, 3])).toEqual([[[2, 2], [1, 1]]]);
    expect(orderStrokes(Array.from({ length: 50 }, (): Stroke => [[5, 5]]), [0, 0])).toHaveLength(50);
  });
  it('hängt aneinanderstoßende Striche zusammen', () => {
    expect(chain([[[0, 0], [1, 0]], [[1, 0], [2, 0]], [[3, 0], [4, 0]]])).toEqual([[[0, 0], [1, 0], [2, 0]], [[3, 0], [4, 0]]]);
  });
});

describe('Dauer und Simulation', () => {
  it('eine lange Gerade dauert Länge durch Tempo', () => {
    const t = timeline([group([[[0, 100], [200, 100]]])], [0, 100]);
    expect(t.drawLength).toBe(200);
    // 200 mm mit 50 mm/s, dazu Absenken und Anheben.
    expect(t.duration).toBeGreaterThan(4);
    expect(t.duration).toBeLessThan(4.5);
  });
  it('Knicke kosten Zeit, Unterteilen einer Geraden nicht', () => {
    const line: Stroke = [[0, 100], [100, 100]];
    const fine: Stroke = Array.from({ length: 401 }, (_, i): Point => [i / 4, 100]);
    const zigzag: Stroke = Array.from({ length: 401 }, (_, i): Point => [i / 8, 100 + (i % 2) * Math.sqrt(3) / 8]);
    const time = (s: Stroke): number => timeline([group([s])], s[0]).duration;
    expect(time(fine)).toBeCloseTo(time(line), 3);
    expect(strokeLength(zigzag)).toBeCloseTo(100, 6);
    expect(time(zigzag)).toBeGreaterThan(time(line) * 1.1);
  });
  it('die Lage folgt der Zeit stetig bis zum Ende', () => {
    const groups = [group(random(20, 3)), group(random(20, 4), { color: '#ff0000' })];
    const t = timeline(groups);
    expect(t.penChanges).toBe(1);
    expect(t.lifts).toBe(40);
    expect(t.groupEnds[1]).toBe(t.duration);
    let last = t.at(0);
    for (let s = 0; s <= t.duration; s += 0.01) {
      const now = t.at(s);
      expect(dist([last.x, last.y], [now.x, now.y])).toBeLessThan(1.1);
      last = now;
    }
    const end = t.at(t.duration);
    expect([end.group, end.stroke, end.point]).toEqual([1, 19, 2]);
    expect([end.x, end.y]).toEqual(groups[1]!.strokes[19]![2]);
    expect(t.at(1e9).down).toBe(false);
  });
  it('ein leerer Plot dauert nichts', () => expect(timeline([]).duration).toBe(0));
});

const base = { name: 'E', visible: true, locked: false, pen: { color: '#112233', width: 0.4 }, process: 'draw' as const, transform: { x: 10, y: 20, scale: 2, rotation: 90 } };
const doc = (layers: Layer[]): Doc => ({ format: 'handschrift-doc', version: 2, id: 'd', name: '', machine: 'A2L', resolution: 5, underlay: null, layers, paper: { preset: 'A5P', w: 148, h: 210, ruling: 'none', rulingSpacing: 8, rulingTop: 20, matX: 76, matY: 45, rotation: 0 } });
const none: Sources = { font: () => undefined, image: () => undefined, asset: () => undefined };

describe('Dokument', () => {
  const path: Layer = { ...base, id: 'p', type: 'path', paths: [{ kind: 'line', points: [[0, 0], [10, 0]], color: null }, { kind: 'line', points: [[0, 0], [0, 5]], color: '#ff0000' }] };
  it('setzt Ebenen auf die Matte und trennt nach Stift', () => {
    const d = doc([path]);
    const g = placeLayers(d, new Map([['p', drawLayer(path, d.paper, none)]]));
    expect(g.map((x) => x.color)).toEqual(['#112233', '#ff0000']);
    const [a, b] = g[0]!.strokes[0]!;
    expect(a).toEqual([86, 65]);
    expect(b![0]).toBeCloseTo(86, 9);
    expect(b![1]).toBeCloseTo(85, 9);
    expect(planRoute(g)).toHaveLength(2);
    expect(placeLayers(doc([{ ...path, visible: false }]), new Map([['p', drawLayer(path, d.paper, none)]]))).toEqual([]);
  });
  it('meldet fehlende Quellen, statt zu scheitern', () => {
    const p = doc([]).paper;
    expect(drawLayer({ ...base, id: 'x', type: 'image', imageId: 'weg', width: 100, style: 'hatch', params: {}, palette: [], fontId: null }, p, none).unavailable).toBe('image');
    expect(drawLayer({ ...base, id: 'x', type: 'generator', generator: 'model', params: {}, assetId: 'weg' }, p, none).unavailable).toBe('asset');
  });
  it('Verschieben ändert die Signatur nicht, Inhalt schon', () => {
    const p = doc([]).paper;
    const sig = layerSignature(path, p);
    expect(layerSignature({ ...path, name: 'neu', transform: { ...path.transform, x: 99 } }, p)).toBe(sig);
    expect(layerSignature({ ...path, paths: [] }, p)).not.toBe(sig);
  });
});

describe('Bearbeiten', () => {
  const line: Stroke = [[0, 0], [100, 0]];
  it('trifft und wählt', () => {
    expect(hitStroke([line, [[0, 5], [100, 5]]], [50, 3], 4)).toBe(1);
    expect(hitStroke([line], [50, 5], 4)).toBeNull();
    expect(strokesIn([line, [[0, 50], [1, 50]]], { minX: 40, minY: -1, maxX: 41, maxY: 1 })).toEqual([0]);
  });
  it('radiert eine Lücke genau in Radiergröße', () => {
    const out = erase([line, [[0, 50], [10, 50]]], [[50, -10], [50, 10]], 5);
    expect(out).toHaveLength(3);
    expect(out[0]![1]![0]).toBeCloseTo(45, 0);
    expect(out[1]![0]![0]).toBeCloseTo(55, 0);
    expect(erase([line], [[50, 0]], 200)).toEqual([]);
    expect(erase([line], [[50, 20]], 5)[0]).toBe(line);
  });
  it('glättet Zittern, lässt Ecken stehen und verbindet Enden', () => {
    const r = rngAt(5);
    const shaky: Stroke = [...Array.from({ length: 100 }, (_, i): Point => [i / 4, (r() - 0.5) * 0.3]), ...Array.from({ length: 100 }, (_, i): Point => [25 + (r() - 0.5) * 0.3, i / 4])];
    const s = smoothStroke(shaky, 0.4);
    expect(strokeLength(s)).toBeLessThan(strokeLength(shaky) * 0.95);
    expect(Math.min(...s.map((p) => dist(p, [25, 0])))).toBeLessThan(0.7);
    expect(joinStrokes([[[0, 0], [1, 0]], [[2, 0], [1.1, 0]]], 0.2)).toHaveLength(1);
  });
  it('wandelt in Bézier und zurück', () => {
    const circle: Stroke = Array.from({ length: 181 }, (_, i): Point => [20 * Math.cos((i * Math.PI) / 90), 20 * Math.sin((i * Math.PI) / 90)]);
    circle[180] = [...circle[0]!];
    const b = toBezier(circle, null);
    expect(b.kind === 'bezier' && b.closed && b.anchors.length).toBeLessThan(14);
    for (const p of itemStroke(b)) expect(Math.abs(Math.hypot(...p) - 20)).toBeLessThan(0.15);
  });
});

it('Vereinfachen behält die Spitze eines Strichs, der auf sich selbst umkehrt', () => {
  expect(simplify([[0, 0], [0, 10], [0, 5]], 0.01)).toEqual([[0, 0], [0, 10], [0, 5]]);
  expect(simplify([[0, 0], [0, 4], [0, 10]], 0.01)).toEqual([[0, 0], [0, 10]]);
});
