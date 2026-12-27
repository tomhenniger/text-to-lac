import { type Box, hatchPolygons, simplify } from '../geometry.ts';
import { type Job, part } from '../job.ts';
import { thicken } from '../linking.ts';
import { crossHatch, dots, hatchTone, MAX_COVER, stipplePoints } from '../tone.ts';
import type { Point, Stroke } from '../types.ts';
import { type Camera, projectPoints } from './camera.ts';
import { dashStroke, InkMap } from './dash.ts';
import type { Mesh } from './mesh.ts';
import { visibleParts } from './occluder.ts';
import { makeScene, type Scene, traceLines } from './scene.ts';
import { cut, type Section } from './section.ts';
import { type Light, shade, surfaceLines } from './shade.ts';

export type Shading = 'none' | 'hatch' | 'cross' | 'surface' | 'stipple';

export interface ViewStyle {
  outline: boolean;
  /** Züge der Außenkontur nebeneinander, 1 bis 3. */
  outlineWeight: number;
  edges: boolean;
  crease: number;
  hidden: 'visible' | 'dashed' | 'all';
  shading: Shading;
  light: Light;
  contrast: number;
  /** 0,5 = locker, 2 = dicht. */
  density: number;
  shadow: boolean;
  /** Richtung der Schraffur in Grad. */
  angle: number;
  seed: number;
  /** Grob rechnen, für die Vorschau beim Drehen. */
  draft?: boolean;
}

export interface SectionPlane {
  axis: 0 | 1 | 2;
  /** Lage zwischen den Grenzen des Modells, 0..1. */
  at: number;
}

export interface ViewResult {
  strokes: Stroke[];
  /** Rahmen des Modells ohne Schatten, Mitte des Modells im Ursprung. */
  box: Box;
}

/** Zeichnet eine Ansicht. Koordinaten in mm auf dem Papier, y nach unten, Mitte des Modells im Ursprung. */
export function* renderView(mesh: Mesh, camera: Camera, scale: number, style: ViewStyle, pen: number, plane: SectionPlane | null = null): Job<ViewResult> {
  let section: Section | null = null;
  if (plane) {
    const { axis } = plane;
    // Weg kommt immer die Hälfte zum Betrachter hin.
    section = yield* part(cut(mesh, axis, mesh.min[axis] + (mesh.max[axis] - mesh.min[axis]) * plane.at, camera.toward[axis] >= 0), 0, 0.2);
  }
  const scene = yield* part(makeScene(section?.mesh ?? mesh, camera, scale), 0.2, 0.25);
  const lines = yield* part(traceLines(scene, { crease: style.crease, outline: style.outline, edges: style.edges, hidden: style.hidden !== 'visible', pen }), 0.25, 0.5);
  const strokes: Stroke[] = [...thicken(lines.contour, style.outlineWeight, pen), ...lines.inner];
  if (lines.hidden.length) {
    const ink = new InkMap(pen * 0.8);
    for (const s of strokes) ink.add(s);
    for (const s of lines.hidden)
      for (const f of ink.fresh(s, pen * 2)) {
        const line = simplify(f, pen * 0.04);
        ink.add(line);
        strokes.push(...(style.hidden === 'dashed' ? dashStroke(line, [Math.max(2, pen * 6), Math.max(1, pen * 3)]) : [line]));
      }
  }
  if (section) strokes.push(...capHatch(scene, section, pen));
  if (style.shading !== 'none') strokes.push(...(yield* part(shading(scene, style, pen, section !== null), 0.5, 1)));
  return { strokes, box: bboxOf(mesh, camera, scale) };
}

export const bboxOf = (mesh: Mesh, camera: Camera, scale: number): Box => {
  const p = projectPoints(mesh.pos, [(mesh.min[0] + mesh.max[0]) / 2, (mesh.min[1] + mesh.max[1]) / 2, (mesh.min[2] + mesh.max[2]) / 2], camera, mesh.size, scale);
  const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i < p.length; i += 3) {
    box.minX = Math.min(box.minX, p[i]!);
    box.maxX = Math.max(box.maxX, p[i]!);
    box.minY = Math.min(box.minY, p[i + 1]!);
    box.maxY = Math.max(box.maxY, p[i + 1]!);
  }
  return box;
};

function* shading(scene: Scene, style: ViewStyle, pen: number, isCut: boolean): Job<Stroke[]> {
  const { tone, ground } = yield* part(
    shade(scene, { light: style.light, contrast: style.contrast, shadow: style.shadow, crease: Math.max(20, style.crease), pen, grain: style.draft ? 1 : 0.35, skipFrom: isCut ? scene.mesh.edge.faces : Infinity }),
    0,
    0.6,
  );
  const out: Stroke[] = [];
  // Enger und zugleich mehr Deckung: Nur eins von beidem gliche `neededRank` wieder aus, und der Regler täte nichts.
  const { density } = style;
  // Die Vorschau spart Linien, nicht Ton.
  const spacing = (pen * 1.7) / (style.draft ? Math.min(0.7, density) : density);
  const body: Record<Exclude<Shading, 'none'>, () => Job<Stroke[]>> = {
    hatch: () => hatchTone(tone, { pen, spacing, angle: style.angle, levels: 4, cover: (d) => d * MAX_COVER * density }),
    cross: () => crossHatch(tone, pen, spacing * 1.25, [style.angle, style.angle + 90], density),
    surface: () => surfaceLines(scene, tone, pen, spacing, density),
    *stipple() {
      return dots(yield* stipplePoints(tone, { pen, max: Math.round(9000 * density), cover: 0.5 * density, seed: style.seed }), pen);
    },
  };
  if (style.shading !== 'none') out.push(...(yield* part(body[style.shading](), 0.6, 0.95)));
  if (ground) out.push(...(yield* hatchTone(ground, { pen, spacing: Math.max(spacing * 1.4, pen * 1.5), angle: 0, levels: 0, cover: (d) => (d > 0 ? Infinity : 0) })));
  return out;
}

/** Schnittfläche mit gleichmäßiger Schraffur unter 45°, wie in technischen Zeichnungen. */
function capHatch(s: Scene, section: Section, pen: number): Stroke[] {
  const rings = section.rings.map((r) => projectPoints(r, s.center, s.camera, s.mesh.size, s.scale));
  const flat = rings.map((r) => Array.from({ length: r.length / 3 }, (_, i): Point => [r[i * 3]!, r[i * 3 + 1]!]));
  // Auch in der Perspektive ist die Tiefe über der Ebene linear in x und y; drei Punkte legen sie fest.
  const cap = s.mesh.edge.faces * 3;
  let best = 0;
  let plane: [number, number, number] | null = null;
  for (let t = cap; t < s.mesh.tri.length; t += 3) {
    const [a, b, c] = [s.mesh.tri[t]! * 3, s.mesh.tri[t + 1]! * 3, s.mesh.tri[t + 2]! * 3];
    const { p } = s;
    const [ux, uy, ud] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vd] = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const det = ux * vy - uy * vx;
    if (Math.abs(det) <= best) continue;
    best = Math.abs(det);
    const gx = (ud * vy - uy * vd) / det;
    const gy = (ux * vd - ud * vx) / det;
    plane = [gx, gy, p[a + 2]! - gx * p[a]! - gy * p[a + 1]!];
  }
  if (!plane || best < pen * pen * 0.01) return [];
  const [gx, gy, d0] = plane;
  const depth = ([x, y]: Point): number => gx * x + gy * y + d0 + s.eps * 4;
  return hatchPolygons(flat, Math.max(1.6, pen * 4), 45).flatMap(([a, b]) =>
    visibleParts(s.occluder.hidden(a![0], a![1], depth(a!), b![0], b![1], depth(b!))).flatMap(([f, t]): Stroke[] => {
      const q = (k: number): Point => [a![0] + (b![0] - a![0]) * k, a![1] + (b![1] - a![1]) * k];
      return Math.hypot(b![0] - a![0], b![1] - a![1]) * (t - f) > pen ? [[q(f), q(t)]] : [];
    }),
  );
}
