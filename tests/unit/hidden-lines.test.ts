import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { strokeLength } from '../../src/engine/geometry.ts';
import { runSync } from '../../src/engine/job.ts';
import { cameraAt } from '../../src/engine/model3d/camera.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { buildMesh, type Mesh } from '../../src/engine/model3d/mesh.ts';
import { makeScene, traceLines } from '../../src/engine/model3d/scene.ts';
import { mulberry32 } from '../../src/engine/rng.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { box, dog, join, soup, sphere, torus, wreck } from '../support/models.ts';
import { RayCaster } from '../support/raycast.ts';
import { circle, extrude, rect } from '../support/solids.ts';

const models: Record<string, () => Promise<Mesh> | Mesh> = {
  winkel: () => loadModel(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../fixtures/winkel.3mf'))), 'winkel.3mf'),
  ineinander: () => runSync(buildMesh(join(box(40, 30, 20), box(12, 50, 34, 9, -8, 5), torus(16, 4, 40, 16)))),
  kugel: () => runSync(buildMesh(sphere(20, 48))),
  hund: () => runSync(buildMesh(dog(3))),
  kaputt: () => runSync(buildMesh(wreck(dog(3.4)))),
};
const views = [cameraAt(35, 28), cameraAt(-112, -17, 12), cameraAt(20, 40, 0, 1.6), cameraAt(0, 0)];

/** Abstand eines Punkts zur nächsten gezeichneten Linie, über ein Raster. */
function inkDistance(strokes: readonly Stroke[], reach: number): (p: Point) => number {
  const cells = new Map<string, [Point, Point][]>();
  for (const s of strokes)
    for (let i = 1; i < s.length; i++) {
      const [a, b] = [s[i - 1]!, s[i]!];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / reach) + 1;
      const seen = new Set<string>();
      for (let k = 0; k <= steps; k++) {
        const x = Math.floor((a[0] + ((b[0] - a[0]) * k) / steps) / reach);
        const y = Math.floor((a[1] + ((b[1] - a[1]) * k) / steps) / reach);
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) seen.add(`${x + u},${y + v}`);
      }
      for (const c of seen) cells.set(c, [...(cells.get(c) ?? []), [a, b]]);
    }
  return ([x, y]) => {
    let best = Infinity;
    for (const [a, b] of cells.get(`${Math.floor(x / reach)},${Math.floor(y / reach)}`) ?? []) {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
    }
    return best;
  };
}

describe('Verdeckte Linien gegen einen Strahltest', () => {
  for (const [name, make] of Object.entries(models))
    it(name, async () => {
      const mesh = await make();
      const r = mulberry32(5);
      let checked = 0;
      let wrong = 0;
      let drawnChecked = 0;
      let missing = 0;
      let drawn = 0;
      let phantom = 0;
      for (const camera of views) {
        const scale = 100 / mesh.size;
        const scene = runSync(makeScene(mesh, camera, scale));
        const cast = new RayCaster(mesh, camera);
        const { a, b, bend } = mesh.edge;
        const lines = runSync(traceLines(scene, { crease: 40, outline: true, edges: true, hidden: false, pen: 0.4 }));
        const ink = inkDistance([...lines.contour, ...lines.inner], 0.6);
        const tol = 0.02;
        for (let n = 0; n < 500; n++) {
          const e = Math.floor(r() * a.length);
          const t = r();
          const pa = cast.vertex(a[e]!);
          const pb = cast.vertex(b[e]!);
          const at = (u: number): [number, number, number] => [pa[0] + (pb[0] - pa[0]) * u, pa[1] + (pb[1] - pa[1]) * u, pa[2] + (pb[2] - pa[2]) * u];
          // Anteil im Bild und im Raum unterscheiden sich nur in der Perspektive.
          const p = scene.p;
          const wa = camera.distance === null ? 1 : 1 / (p[a[e]! * 3 + 2]! / (camera.distance * mesh.size * scale) + 1);
          const wb = camera.distance === null ? 1 : 1 / (p[b[e]! * 3 + 2]! / (camera.distance * mesh.size * scale) + 1);
          const inSpace = (u: number): number => (u / wb) / ((1 - u) / wa + u / wb);
          const owner = (q: number): boolean => {
            const v = [0, 1, 2].map((k) => mesh.tri[q * 3 + k]!);
            return v.includes(a[e]!) && v.includes(b[e]!);
          };
          const [ia, ib] = [a[e]! * 3, b[e]! * 3];
          const length = Math.hypot(p[ib]! - p[ia]!, p[ib + 1]! - p[ia + 1]!);
          if (length < 0.05) continue;
          const gone = scene.occluder.hidden(p[ia]!, p[ia + 1]!, p[ia + 2]!, p[ib]!, p[ib + 1]!, p[ib + 2]!, a[e], b[e]);
          if (gone.some((g) => g.some((u) => Math.abs(u - t) * length < tol)) || Math.min(t, 1 - t) * length < tol) continue;
          const depth = cast.covered(at(inSpace(t)), owner);
          // Berührungen liegen innerhalb der Toleranz beider Verfahren.
          if (depth > 0 && depth < mesh.size * 1e-4) continue;
          // Kante genau auf dem Rand einer Fläche, die auf der Schneide steht: Haaresbreite daneben ist sie verdeckt.
          const nudged = (dx: number, dy: number): number =>
            cast.covered(at(inSpace(t)).map((v, k) => v + (camera.right[k]! * dx + camera.up[k]! * dy) * mesh.size * 1e-4) as [number, number, number], owner);
          if (!depth && [nudged(1, 0), nudged(-1, 0), nudged(0, 1), nudged(0, -1)].some((d) => d > mesh.size * 1e-3)) continue;
          const says = gone.some(([from, to]) => from < t && t < to);
          checked++;
          if (says !== depth > 0) wrong++;
          // Jede sichtbare scharfe Kante muss auch wirklich auf dem Blatt sein.
          if (name !== 'winkel' && name !== 'ineinander') continue;
          if (bend[e]! < 40 || depth > 0) continue;
          drawnChecked++;
          if (ink([p[ia]! + (p[ib]! - p[ia]!) * t, p[ia + 1]! + (p[ib + 1]! - p[ia + 1]!) * t]) > 0.1) missing++;
        }
        // Umgekehrt: Unter jedem gezeichneten Punkt liegt eine Modellkante, die der Strahl sieht.
        const all = [...lines.contour, ...lines.inner];
        for (let n = 0; n < 120; n++) {
          const s = all[Math.floor(r() * all.length)]!;
          const i = 1 + Math.floor(r() * (s.length - 1));
          const u = r();
          const q: Point = [s[i - 1]![0] + (s[i]![0] - s[i - 1]![0]) * u, s[i - 1]![1] + (s[i]![1] - s[i - 1]![1]) * u];
          drawn++;
          if (!onVisibleEdge(q, 0.3)) phantom++;
        }
        function onVisibleEdge(q: Point, near: number): boolean {
          const p = scene.p;
          const eye = camera.distance === null ? 0 : camera.distance * mesh.size * scale;
          for (let e = 0; e < a.length; e++) {
            const [i, j] = [a[e]! * 3, b[e]! * 3];
            const [ax, ay, bx, by] = [p[i]!, p[i + 1]!, p[j]!, p[j + 1]!];
            if (Math.min(ax, bx) > q[0] + near || Math.max(ax, bx) < q[0] - near || Math.min(ay, by) > q[1] + near || Math.max(ay, by) < q[1] - near) continue;
            const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
            const t = l2 ? Math.max(0, Math.min(1, ((q[0] - ax) * (bx - ax) + (q[1] - ay) * (by - ay)) / l2)) : 0;
            if (Math.hypot(ax + (bx - ax) * t - q[0], ay + (by - ay) * t - q[1]) > near) continue;
            const [wa, wb] = eye ? [1 / (p[i + 2]! / eye + 1), 1 / (p[j + 2]! / eye + 1)] : [1, 1];
            const v = t / wb / ((1 - t) / wa + t / wb);
            const [pa, pb] = [cast.vertex(a[e]!), cast.vertex(b[e]!)];
            const at = pa.map((x, k) => x + (pb[k]! - x) * v) as [number, number, number];
            if (!cast.covered(at, (f) => [0, 1, 2].some((k) => mesh.tri[f * 3 + k] === a[e]) && [0, 1, 2].some((k) => mesh.tri[f * 3 + k] === b[e]))) return true;
          }
          return false;
        }
      }
      console.log(`${name}: ${checked} Proben, ${wrong} abweichend; ${drawnChecked} sichtbare Knicke, ${missing} fehlen; ${drawn} Punkte der Zeichnung, ${phantom} ohne sichtbare Kante`);
      expect(checked).toBeGreaterThan(400);
      expect(wrong / checked).toBeLessThan(0.001);
      expect(missing).toBe(0);
      expect(phantom / drawn).toBeLessThan(0.01);
    });
});

describe('Weiche Umrisse unter der Oberfläche', () => {
  const hidden = (mesh: Mesh, camera: ReturnType<typeof cameraAt>): Stroke[] =>
    runSync(traceLines(runSync(makeScene(mesh, camera, 1)), { crease: 40, outline: true, edges: true, hidden: true, pen: 0.5 })).hidden;
  const size = (s: Stroke, d: 0 | 1): number => Math.max(...s.map((p) => p[d])) - Math.min(...s.map((p) => p[d]));

  it('eine unruhige Freiform zeigt ihren Umriss, aber keine einzelnen Krümel', () => {
    const r = mulberry32(3);
    const ball = sphere(20, 96);
    const rough = { ...ball, pos: ball.pos.map((v) => v * (1 + (r() - 0.5) * 0.004)) };
    const lines = hidden(runSync(buildMesh(join(box(60, 60, 50, -30, -30, -25), rough))), cameraAt(0, 0));
    expect(lines.some((s) => size(s, 0) > 15 && size(s, 1) > 15 && size(s, 0) < 41)).toBe(true);
    const ends = (s: Stroke): [Point, Point] => [s[0]!, s[s.length - 1]!];
    const alone = lines.filter((s) => Math.hypot(size(s, 0), size(s, 1)) < 6 && !lines.some((o) => o !== s && ends(s).some((p) => ends(o).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3))));
    expect(alone).toEqual([]);
  });

  it('der kurze Mantel einer Bohrung bleibt', () => {
    const lines = hidden(runSync(buildMesh(extrude(rect(-20, -10, 40, 20), 0, 4, [circle(0, 0, 3)]))), cameraAt(0, 0));
    for (const x of [-3, 3]) expect(lines.some((s) => s.every((p) => Math.abs(p[0] - x) < 0.05) && size(s, 1) > 3.8)).toBe(true);
  });
});

it('Mulde, die stellenweise flach ausläuft: Ihr Rand bleibt trotzdem ganz', () => {
  // Trichter mit Spitze neben der Mitte: Der Knick am Rand geht von 11° bis 37°.
  const n = 72;
  const ring = (r: number): number[] => Array.from({ length: n }, (_, i) => [r * Math.cos((i / n) * 2 * Math.PI), r * Math.sin((i / n) * 2 * Math.PI), 0]).flat();
  const tri = Array.from({ length: n }, (_, i) => {
    const k = (i + 1) % n;
    return [i, k, 2 * n, n + i, n + k, k, n + i, k, i];
  }).flat();
  const mesh = runSync(buildMesh(soup([...ring(10), ...ring(20), 6, 0, -3], tri)));
  const { inner } = runSync(traceLines(runSync(makeScene(mesh, cameraAt(0, 90), 1)), { crease: 30, outline: true, edges: true, hidden: false, pen: 0.5 }));
  const rim = inner.filter((s) => s.every((p) => Math.abs(Math.hypot(...p) - 10) < 0.1));
  expect(rim.reduce((sum, s) => sum + strokeLength(s), 0)).toBeGreaterThan(2 * Math.PI * 10 * 0.99);
});
