import type { Rgba } from '../../src/engine/imaging/raster.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { rngAt, spread } from '../../src/engine/rng.ts';
import { type Camera, type Ink, photograph, project, SCANNER } from './synth.ts';

const curve = (f: (t: number) => Point, from: number, to: number, n = 120): Stroke => Array.from({ length: n + 1 }, (_, i) => f(from + ((to - from) * i) / n));
const circle = (x: number, y: number, r: number, squash = 1): Stroke => curve((t) => [x + r * Math.cos(t), y + r * squash * Math.sin(t)], 0, Math.PI * 2);
/** Gerade mit dem leichten Schwung einer Hand. */
const line = (a: Point, b: Point, sway = 0.4): Stroke => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n: Point = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  return curve((t) => [a[0] + (b[0] - a[0]) * t + n[0] * sway * Math.sin(t * Math.PI), a[1] + (b[1] - a[1]) * t + n[1] * sway * Math.sin(t * Math.PI)], 0, 1, 24);
};

const W = 150;
const H = 110;
type Layer = { strokes: Stroke[]; ink: Ink };
const BLACK: Ink['rgb'] = [35, 35, 38];

const shapes = (): Stroke[] => [
  circle(35, 30, 17),
  circle(52, 30, 17),
  curve((t) => [30 + t * 9, 80 + 9 * Math.sin(t * 2.4) - 9 * Math.cos(t * 2.4)], 0, 6.5),
  // Schlaufenband: eine Linie, die sich immer wieder selbst kreuzt.
  curve((t) => [88 + t * 5.2 - 6 * Math.sin(t * 2), 24 - 8 * Math.cos(t * 2)], 0, 3 * Math.PI, 260),
  line([85, 50], [140, 95]),
  line([85, 95], [140, 50]),
  line([112, 45], [113, 100]),
  [[20, 62], [30, 48], [40, 62], [50, 48], [60, 62]],
];
const hatching = (): Stroke[] => {
  const r = rngAt(3);
  const out: Stroke[] = [];
  const j = (): number => spread(r) * 0.12;
  for (let x = 12; x < 62; x += 2) out.push(line([x + j(), 14 + j()], [x + j(), 54 + j()], 0.15));
  for (let y = 16; y < 54; y += 2) out.push(line([10 + j(), y + j()], [64 + j(), y + j()], 0.15));
  for (let k = 0; k < 26; k++) out.push(line([80 + k * 2 + j(), 54], [92 + k * 2 + j(), 14], 0.15));
  for (let k = 0; k < 26; k++) out.push(line([80 + k * 2 + j(), 14], [92 + k * 2 + j(), 54], 0.15));
  for (let k = 0; k < 40; k++) out.push(line([12 + k * 3, 64 + 4 * Math.sin(k / 4)], [18 + k * 3, 98 + 4 * Math.cos(k / 5)], 0.5));
  return out;
};

export interface DrawingScene {
  id: string;
  title: string;
  w: number;
  h: number;
  layers: Layer[];
  cam: Partial<Camera>;
}

const phone: Partial<Camera> = { pxPerMm: 13, rotation: 2, tiltX: 0.05, tiltY: 0.08, blurPx: 0.9, noise: 4, light: [1, 0.85, 0.7, 0.86], paper: [236, 232, 222] };

export const DRAWINGS: DrawingScene[] = [
  { id: 'formen', title: 'Kreise, Schlaufen, Kreuzungen (0,5 mm, Scan)', w: W, h: H, layers: [{ strokes: shapes(), ink: { rgb: BLACK, width: 0.5 } }], cam: {} },
  { id: 'schraffur', title: 'Kreuzschraffur im 2-mm-Raster (0,4 mm, Foto)', w: W, h: H, layers: [{ strokes: hatching(), ink: { rgb: BLACK, width: 0.4 } }], cam: phone },
  {
    id: 'dickduenn',
    title: 'Dicke und dünne Linien (0,2 bis 1,4 mm, Foto)',
    w: W,
    h: H,
    layers: [
      { strokes: shapes().slice(0, 3), ink: { rgb: BLACK, width: 1.4 } },
      { strokes: shapes().slice(3, 5), ink: { rgb: BLACK, width: 0.2 } },
      { strokes: shapes().slice(5), ink: { rgb: BLACK, width: 0.7 } },
    ],
    cam: phone,
  },
  {
    id: 'farben',
    title: 'Drei Stifte: schwarz, rot, blau (Foto)',
    w: W,
    h: H,
    layers: [
      { strokes: shapes().slice(0, 3), ink: { rgb: BLACK, width: 0.5 } },
      { strokes: shapes().slice(3, 5), ink: { rgb: [200, 40, 45], width: 0.5 } },
      { strokes: shapes().slice(5), ink: { rgb: [40, 75, 180], width: 0.5 } },
    ],
    cam: phone,
  },
];

/** Bild der Zeichnung samt wahrer Lage der Blattecken (0..1). */
export function renderDrawing(s: DrawingScene, seed = 1, table?: Camera['table']): { image: Rgba; corners: [Point, Point, Point, Point] } {
  const cam: Camera = { ...SCANNER, ...s.cam, ...(table ? { table } : {}) };
  const image = photograph({ w: s.w, h: s.h, rects: [], lines: [], texts: [] }, s.layers, cam, seed);
  const { map } = project(cam, s.w, s.h);
  const corners = ([[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]] as Point[]).map(map).map(([x, y]): Point => [x / image.w, y / image.h]) as [Point, Point, Point, Point];
  return { image, corners };
}
