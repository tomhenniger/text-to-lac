import type { Rgba } from './raster.ts';
import { shrink } from './image.ts';

type Rgb = [number, number, number];
export const rgbToHex = (c: readonly number[]): string => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

const distance = (a: ArrayLike<number>, b: ArrayLike<number>): number => (a[0]! - b[0]!) ** 2 + (a[1]! - b[1]!) ** 2 + (a[2]! - b[2]!) ** 2;

/** K-Means mit festem Start (am weitesten auseinander), damit dasselbe Bild dieselbe Palette ergibt. */
export function cluster(points: readonly Rgb[], count: number): { centres: Rgb[]; label: number[] } {
  if (!points.length) return { centres: [], label: [] };
  const centres: Rgb[] = [points.reduce<Rgb>((a, p) => [a[0] + p[0] / points.length, a[1] + p[1] / points.length, a[2] + p[2] / points.length], [0, 0, 0])];
  const near = points.map((p) => distance(p, centres[0]!));
  centres.length = 0;
  while (centres.length < count) {
    let far = 0;
    near.forEach((d, i) => {
      if (d > near[far]!) far = i;
    });
    if (centres.length && near[far]! < 1e-9) break;
    const c: Rgb = [...points[far]!];
    centres.push(c);
    points.forEach((p, i) => (near[i] = centres.length === 1 ? distance(p, c) : Math.min(near[i]!, distance(p, c))));
  }
  let label: number[] = [];
  for (let round = 0; round < 24; round++) {
    const next = points.map((p) => nearest(p, centres));
    if (round && next.every((v, i) => v === label[i])) break;
    label = next;
    const sum = centres.map(() => [0, 0, 0, 0]);
    points.forEach((p, i) => {
      const s = sum[label[i]!]!;
      for (let c = 0; c < 3; c++) s[c]! += p[c]!;
      s[3]!++;
    });
    sum.forEach((s, i) => {
      if (s[3]) centres[i] = [s[0]! / s[3], s[1]! / s[3], s[2]! / s[3]];
    });
  }
  return { centres, label };
}

export function nearest(p: ArrayLike<number>, centres: readonly ArrayLike<number>[]): number {
  let best = 0;
  let bd = Infinity;
  for (let k = 0; k < centres.length; k++) {
    const d = distance(p, centres[k]!);
    if (d < bd) {
      bd = d;
      best = k;
    }
  }
  return best;
}

/** Die `count` wichtigsten Farben ohne den fast weißen Grund, dunkelste zuerst. */
export function extractPalette(img: Rgba, count: number): string[] {
  const small = shrink(img, 160);
  const px: Rgb[] = [];
  for (let i = 0; i < small.data.length; i += 4) {
    const p: Rgb = [small.data[i]!, small.data[i + 1]!, small.data[i + 2]!];
    if (Math.min(...p) < 235) px.push(p);
  }
  return cluster(px, count)
    .centres.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])
    .map(rgbToHex);
}
