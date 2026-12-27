import { blankRgba, drawLine, field, paint, type Rgba } from '../../src/engine/imaging/raster.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';

const COLORS: [number, number, number][] = [
  [214, 40, 40],
  [25, 110, 220],
  [10, 150, 80],
  [200, 110, 0],
  [140, 50, 190],
  [0, 150, 170],
];

/** Zeichnet jeden Strich in eigener Farbe mit Punkten an den Enden: Brüche und falsche Verbindungen fallen auf. */
export function drawStrokes(img: Rgba, strokes: Stroke[], map: (p: Point) => Point, width = 1.6, fixed?: [number, number, number]): void {
  strokes.forEach((s, i) => {
    const f = field(img.w, img.h);
    const p = s.map(map);
    drawLine(f, p, width);
    if (!fixed) for (const e of [p[0]!, p[p.length - 1]!]) drawLine(f, [e, [e[0] + 0.01, e[1]]], width * 2.6);
    paint(img, f, fixed ?? COLORS[i % COLORS.length]!);
  });
}

/** Setzt gleich hohe Bilder in ein Raster. */
export function sheet(tiles: Rgba[], columns: number, gap = 6): Rgba {
  const w = Math.max(...tiles.map((t) => t.w)) + gap;
  const h = Math.max(...tiles.map((t) => t.h)) + gap;
  const out = blankRgba(w * columns, h * Math.ceil(tiles.length / columns), [200, 200, 200]);
  tiles.forEach((t, i) => {
    const ox = (i % columns) * w;
    const oy = Math.floor(i / columns) * h;
    for (let y = 0; y < t.h; y++) out.data.set(t.data.subarray(y * t.w * 4, (y + 1) * t.w * 4), ((oy + y) * out.w + ox) * 4);
  });
  return out;
}
