import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { bbox, strokeLength } from '../../src/engine/geometry.ts';
import { generate } from '../../src/engine/generators/index.ts';
import { model } from '../../src/engine/generators/model.ts';
import { runSync } from '../../src/engine/job.ts';
import { plainLettering } from '../../src/engine/lettering.ts';
import { cameraAt } from '../../src/engine/model3d/camera.ts';
import { dashStroke } from '../../src/engine/model3d/dash.ts';
import { loadModel } from '../../src/engine/model3d/load.ts';
import { buildMesh, type Mesh } from '../../src/engine/model3d/mesh.ts';
import { renderView, type ViewStyle } from '../../src/engine/model3d/render.ts';
import { cut } from '../../src/engine/model3d/section.ts';
import { dimension, type SheetResult, type TechnicalSheet, technicalSheet } from '../../src/engine/model3d/sheet.ts';
import type { Stroke } from '../../src/engine/types.ts';
import { box, torus, vase } from '../support/models.ts';

const PEN = 0.4;
const line: ViewStyle = {
  outline: true,
  outlineWeight: 1,
  edges: true,
  crease: 30,
  hidden: 'visible',
  shading: 'none',
  light: { yaw: -40, pitch: 45 },
  contrast: 1,
  density: 1,
  shadow: false,
  angle: -45,
  seed: 1,
};
const base: TechnicalSheet = {
  w: 277,
  h: 190,
  scale: null,
  method: 'first',
  dimensions: false,
  frame: false,
  titleBlock: false,
  section: null,
  ortho: line,
  iso: line,
  text: { title: 'Winkel', author: 'T', date: '27.12.2026' },
};

let winkel: Mesh;
beforeAll(async () => {
  winkel = await loadModel(new Uint8Array(readFileSync(resolve(import.meta.dirname, '../fixtures/winkel.3mf'))), 'w.3mf');
});

const texts: string[] = [];
const spy = (t: string, h: number): ReturnType<typeof plainLettering> => {
  texts.push(t);
  return plainLettering(t, h);
};
const sheet = (o: Partial<TechnicalSheet>, m = winkel): SheetResult => {
  texts.length = 0;
  return runSync(technicalSheet(m, { ...base, ...o }, PEN, 'de', spy));
};
/** Tinte im Umkreis einer Ansicht. */
const inkOf = (r: SheetResult, name: string, w: number, h: number): Stroke[] => {
  const v = r.views.find((q) => q.name === name)!;
  return r.strokes.filter((s) => s.every(([x, y]) => Math.abs(x - v.x) < (w * r.scale) / 2 + 1 && Math.abs(y - v.y) < (h * r.scale) / 2 + 1));
};

describe('Ansichtenblatt', () => {
  for (const method of ['first', 'third'] as const)
    it(`${method}: Maßstab stimmt und die Ansichten fluchten`, () => {
      const r = sheet({ method, dimensions: true, frame: true, titleBlock: true });
      expect(r.scale).toBe(1);
      const front = bbox(inkOf(r, 'front', 80, 52))!;
      const side = bbox(inkOf(r, 'side', 50, 52))!;
      const top = bbox(inkOf(r, 'top', 80, 50))!;
      const near = (a: number, b: number): void => expect(Math.abs(a - b)).toBeLessThan(0.02);
      near(front.maxX - front.minX, 80);
      near(front.maxY - front.minY, 52);
      near(side.maxX - side.minX, 50);
      near(side.maxY - side.minY, 52);
      near(top.maxX - top.minX, 80);
      near(top.maxY - top.minY, 50);
      near(front.minX, top.minX);
      near(front.maxX, top.maxX);
      near(front.minY, side.minY);
      near(front.maxY, side.maxY);
      expect(side.minX).toBeGreaterThan(front.maxX);
      if (method === 'first') expect(top.minY).toBeGreaterThan(front.maxY);
      else expect(top.maxY).toBeLessThan(front.minY);
      const all = bbox(r.strokes)!;
      expect(Math.min(all.minX, all.minY)).toBeGreaterThanOrEqual(0);
      expect(all.maxX).toBeLessThanOrEqual(277);
      expect(all.maxY).toBeLessThanOrEqual(190);
    });

  it('zeigt die richtige Seite: kein Spiegelbild', () => {
    // Die Rückwand (y = 40..50) ist als Einzige 52 mm hoch.
    const high = (r: SheetResult): number => {
      const v = r.views.find((q) => q.name === 'side')!;
      const top = inkOf(r, 'side', 50, 52).flat().filter(([, y]) => y < v.y - 26 + 0.1);
      return top.reduce((a, [x]) => a + x - v.x, 0) / top.length;
    };
    // Methode 1: Ansicht von links, die Rückseite liegt links. Methode 3: Ansicht von rechts, sie liegt rechts.
    expect(high(sheet({}))).toBeLessThan(-15);
    expect(high(sheet({ method: 'third' }))).toBeGreaterThan(15);
    // Die Abrundung der Rückwand sitzt vorn gesehen oben rechts, die Ecke oben links ist scharf.
    const r = sheet({});
    const v = r.views.find((q) => q.name === 'front')!;
    const ink = inkOf(r, 'front', 80, 52).flat();
    const corner = (sx: number): number => Math.min(...ink.map(([x, y]) => Math.hypot(x - v.x - sx * 40, y - v.y + 26)));
    expect(corner(-1)).toBeLessThan(0.05);
    expect(corner(1)).toBeGreaterThan(4);
  });

  it('beschriftet mit echten Maßen und genormtem Maßstab', () => {
    sheet({ dimensions: true, titleBlock: true });
    expect(texts).toEqual(expect.arrayContaining(['80', '52', '50', '1:1', 'Winkel', 'T', '27.12.2026']));
    const small = runSync(buildMesh(box(12.5, 7.25, 3)));
    expect(sheet({ dimensions: true, titleBlock: true }, small).scale).toBe(10);
    expect(texts).toEqual(expect.arrayContaining(['12,5', '7,25', '3', '10:1']));
    const large = runSync(buildMesh(box(900, 300, 400)));
    expect(sheet({ dimensions: true, titleBlock: true }, large).scale).toBe(0.2);
    expect(texts).toEqual(expect.arrayContaining(['900', '1:5']));
  });

  it('Maßlinien sind so lang wie das Maß', () => {
    const s = dimension([10, 50], [90, 50], 8, '80', PEN, plainLettering);
    expect(s[2]).toEqual([
      [10, 58],
      [90, 58],
    ]);
    expect(bbox([s[0]!, s[1]!])).toEqual({ minX: 10, maxX: 90, minY: 51, maxY: 59.5 });
  });

  it('schneidet durch die Bohrung: Loch bleibt frei, Material ist schraffiert', () => {
    const r = sheet({ section: 26 / 80 });
    const v = r.views.find((q) => q.name === 'side')!;
    const hatch = inkOf(r, 'side', 50, 52).filter((s) => {
      const [a, b] = [s[0]!, s[s.length - 1]!];
      return s.length === 2 && Math.abs(Math.abs(b[0] - a[0]) - Math.abs(b[1] - a[1])) < 1e-6 && Math.abs(b[0] - a[0]) > 0.3;
    });
    expect(hatch.length).toBeGreaterThan(8);
    // Bohrung: Mitte 31 mm hoch, Durchmesser 20. In Blattkoordinaten y = v.y + 26 - z.
    const [y0, y1] = [v.y + 26 - 41, v.y + 26 - 21];
    for (const s of hatch) for (const [, y] of s) expect(y < y0 + 0.05 || y > y1 - 0.05).toBe(true);
  });

  it('läuft über den Generator mit allen Voreinstellungen, gleiche Eingabe gleiche Ausgabe', () => {
    for (const p of model.presets) {
      const go = (): unknown => generate('model', p.values, { penWidth: PEN, input: { kind: 'mesh', mesh: winkel } });
      expect(go()).toEqual(go());
    }
  });
});

describe('Schnitt', () => {
  const area = (m: Mesh, from: number): number => {
    let a = 0;
    for (let t = from; t < m.tri.length; t += 3) {
      const p = (k: number): [number, number, number] => [0, 1, 2].map((c) => m.pos[m.tri[t + k]! * 3 + c]!) as [number, number, number];
      const [o, u, v] = [p(0), p(1), p(2)];
      const [a1, a2, a3, b1, b2, b3] = [u[0] - o[0], u[1] - o[1], u[2] - o[2], v[0] - o[0], v[1] - o[1], v[2] - o[2]];
      a += Math.hypot(a2 * b3 - a3 * b2, a3 * b1 - a1 * b3, a1 * b2 - a2 * b1) / 2;
    }
    return a;
  };
  it('die Schnittfläche hat den richtigen Inhalt, auch mit Loch', () => {
    const ring = runSync(cut(runSync(buildMesh(torus(20, 5, 200, 120))), 2, 0, true))!;
    expect(ring.rings).toHaveLength(2);
    expect(area(ring.mesh, ring.mesh.edge.faces * 3)).toBeCloseTo(Math.PI * (25 ** 2 - 15 ** 2), -1);
    const two = runSync(cut(runSync(buildMesh(torus(20, 5, 200, 120))), 0, 0, true))!;
    expect(area(two.mesh, two.mesh.edge.faces * 3) / (2 * Math.PI * 25)).toBeCloseTo(1, 2);
  });
  it('außerhalb des Modells gibt es nichts zu schneiden', () => {
    expect(runSync(cut(runSync(buildMesh(box(1, 1, 1))), 0, 5, true))).toBeNull();
  });
  it('zeigt das Innere der Vase', () => {
    const m = runSync(buildMesh(vase(60, 40)));
    const camera = cameraAt(-60, 15);
    const closed = runSync(renderView(m, camera, 1, line, PEN));
    const open = runSync(renderView(m, camera, 1, line, PEN, { axis: 0, at: 0.5 }));
    expect(open.strokes.length).toBeGreaterThan(closed.strokes.length + 20);
  });
});

describe('Strichlinie', () => {
  it('beginnt und endet mit einem Strich und lässt Lücken', () => {
    const d = dashStroke(
      [
        [0, 0],
        [40, 0],
      ],
      [3, 1.5],
    );
    expect(d.length).toBeGreaterThan(5);
    expect(d[0]![0]).toEqual([0, 0]);
    expect(d[d.length - 1]!.at(-1)![0]).toBeCloseTo(40, 6);
  });
});

describe('Dichte der Schattierung', () => {
  const turned = runSync(buildMesh(vase(60, 40)));
  const ink = (o: Partial<ViewStyle>): number =>
    runSync(renderView(turned, cameraAt(35, 25, 0, null), 100 / turned.size, { ...line, outline: false, edges: false, ...o }, PEN)).strokes.reduce((sum, s) => sum + strokeLength(s), 0);

  for (const shading of ['hatch', 'cross', 'surface', 'stipple'] as const)
    it(`${shading}: Der Regler ändert die Tinte im selben Verhältnis`, () => {
      const middle = ink({ shading });
      for (const density of [0.4, 0.7, 1.4, 2]) {
        const share = ink({ shading, density }) / middle / density;
        expect(share, `Dichte ${density}`).toBeGreaterThan(0.85);
        expect(share, `Dichte ${density}`).toBeLessThan(1.15);
      }
    });

  it('der Schlagschatten bleibt auch bei höchster Dichte', () => {
    const shadow = (density: number): number => ink({ shading: 'hatch', density, shadow: true }) - ink({ shading: 'hatch', density });
    expect(shadow(2)).toBeGreaterThan(shadow(1));
  });

  it('Vorschau und fertiges Bild liegen an derselben Stelle', () => {
    for (const mesh of [winkel, turned])
      for (const yaw of [35, 160]) {
        const middle = (quality: 'preview' | 'full'): number => generate('model', { yaw }, { penWidth: PEN, quality, input: { kind: 'mesh', mesh } }).w / 2;
        expect(Math.abs(middle('preview') - middle('full'))).toBeLessThan(1.5);
      }
  });

  it('beim Drehen bleibt der Ton, nur die Linien werden weniger', () => {
    for (const shading of ['hatch', 'cross', 'surface'] as const) expect(ink({ shading, draft: true }) / ink({ shading })).toBeGreaterThan(0.8);
  });
});
