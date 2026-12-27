import { bbox } from '../geometry.ts';
import { components, type Mask } from '../centerline/mask.ts';
import { otsu, shrink, toGray } from '../imaging/image.ts';
import type { Field, Rgba } from '../imaging/raster.ts';
import type { Point } from '../types.ts';

export type Quad = [Point, Point, Point, Point];
export const FULL_QUAD: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]];

/**
 * Sucht ein helles Blatt auf dunklerem Grund. Ecken relativ zum Bild (0..1), oben links zuerst;
 * null, wenn das Blatt das Bild füllt oder nichts Eindeutiges zu sehen ist.
 */
export function detectSheet(img: Rgba): Quad | null {
  const gray = toGray(shrink(img, 480));
  const { w, h } = gray;
  const level = otsu(gray);
  let best = brightQuad(gray, level);
  if (!best) return null;
  // Liegt eine Ecke im Schatten, fehlt sie bei dieser Schwelle. Dunkler suchen gilt, solange das Viereck
  // so voll bleibt wie zuvor; ein heller Streifen auf dem Tisch zöge sonst eine Ecke zu sich.
  for (const k of [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65]) {
    const next = brightQuad(gray, level * k);
    if (!next || next.covered < Math.min(1, best.covered) - 0.01 || next.area > best.area * 1.25) break;
    if (next.area > best.area) best = next;
  }
  const { quad, area } = best;
  const b = bbox([quad])!;
  const fills = b.minX < w * 0.015 && b.minY < h * 0.015 && b.maxX > w * 0.985 && b.maxY > h * 0.985 && area > w * h * 0.95;
  if (fills) return null;
  const start = quad.reduce((m, p, i) => (p[0] + p[1] < quad[m]![0] + quad[m]![1] ? i : m), 0);
  return [0, 1, 2, 3].map((i): Point => {
    const p = quad[(start + i) % 4]!;
    return [(p[0] + 0.5) / w, (p[1] + 0.5) / h];
  }) as Quad;
}

/** Die größte Fläche heller als `level`, wenn sie ein Viereck füllt. */
function brightQuad(gray: Field, level: number): { quad: Quad; area: number; covered: number } | null {
  const { w, h } = gray;
  const mask = { data: Uint8Array.from(gray.data, (v) => (v > level ? 1 : 0)), w, h };
  const sheet = components(mask, 1, 4).sort((a, b) => b.pixels.length - a.pixels.length)[0];
  if (!sheet || sheet.pixels.length < w * h * 0.15) return null;
  const quad = hullQuad(Array.from(sheet.pixels, (p): Point => [p % w, Math.floor(p / w)]));
  const area = Math.abs(quad.reduce((s, p, i) => s + p[0] * quad[(i + 1) % 4]![1] - quad[(i + 1) % 4]![0] * p[1], 0)) / 2;
  // Die Zeichnung reißt Löcher ins Blatt; für „ist es ein Viereck?“ zählt die Fläche samt Löchern.
  const own: Mask = { data: new Uint8Array(w * h), w, h };
  for (const p of sheet.pixels) own.data[p] = 1;
  const holes = components(own, 0, 8).filter((c) => c.minX > 0 && c.minY > 0 && c.maxX < w - 1 && c.maxY < h - 1);
  const covered = (sheet.pixels.length + holes.reduce((s, c) => s + c.pixels.length, 0)) / area;
  return area < w * h * 0.2 || covered < 0.85 ? null : { quad, area, covered };
}

/** Größtes Viereck in der Hülle einer Punktmenge, im Uhrzeigersinn ab oben links. */
export function hullQuad(pts: readonly Point[]): Quad {
  const far = (f: (p: Point) => number): Point => pts.reduce((a, b) => (f(b) > f(a) ? b : a));
  // Größtes Viereck in der Hülle: erst die weitesten Punkte, dann jede Ecke einzeln nach außen ziehen.
  let quad: Quad = [far(([x, y]) => -x - y), far(([x, y]) => x - y), far(([x, y]) => x + y), far(([x, y]) => y - x)];
  const hull = convexHull(pts);
  for (let round = 0; round < 6; round++)
    quad = quad.map((_, i) => {
      // Nur auf der eigenen Seite der Diagonale, sonst springt die Ecke auf die gegenüberliegende.
      const [a, b] = [quad[(i + 3) % 4]!, quad[(i + 1) % 4]!];
      return hull.reduce((m, p) => (cross(a, b, p) < cross(a, b, m) ? p : m), quad[i]!);
    }) as Quad;
  return quad;
}

const cross = (a: Point, b: Point, p: Point): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

function convexHull(input: readonly Point[]): Point[] {
  const pts = [...input].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Point[]): Point[] => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(pts), ...half(pts.reverse())];
}

/** Seitenverhältnis (Höhe durch Breite) des entzerrten Vierecks aus seinen mittleren Kantenlängen. */
export function quadAspect(q: Quad, imageW: number, imageH: number): number {
  const d = (a: Point, b: Point): number => Math.hypot((a[0] - b[0]) * imageW, (a[1] - b[1]) * imageH);
  return (d(q[0], q[3]) + d(q[1], q[2])) / (d(q[0], q[1]) + d(q[3], q[2]));
}
