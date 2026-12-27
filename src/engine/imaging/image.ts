import type { Point } from '../types.ts';
import { applyH, type Homography } from './homography.ts';
import { blankRgba, type Field, field, type Rgba } from './raster.ts';

/** Verkleinert durch Flächenmittel und legt Durchsichtiges auf Weiß. Vergrößert nie. */
export function shrink(img: Rgba, longest: number): Rgba {
  const k = Math.min(1, longest / Math.max(img.w, img.h));
  const w = Math.max(1, Math.round(img.w * k));
  const h = Math.max(1, Math.round(img.h * k));
  const out = blankRgba(w, h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * img.h) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.h) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.w) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.w) / w));
      let r = 0;
      let g = 0;
      let b = 0;
      for (let v = y0; v < y1; v++)
        for (let u = x0; u < x1; u++) {
          const i = (v * img.w + u) * 4;
          const a = img.data[i + 3]! / 255;
          r += img.data[i]! * a + 255 * (1 - a);
          g += img.data[i + 1]! * a + 255 * (1 - a);
          b += img.data[i + 2]! * a + 255 * (1 - a);
        }
      const n = (y1 - y0) * (x1 - x0);
      out.data.set([r / n, g / n, b / n], (y * w + x) * 4);
    }
  }
  return out;
}

/** Helligkeit 0..1, auf Weiß gelegt. */
export function toGray(img: Rgba): Field {
  const out = field(img.w, img.h);
  for (let i = 0; i < out.data.length; i++) {
    const a = img.data[i * 4 + 3]! / 255;
    out.data[i] = ((0.2126 * img.data[i * 4]! + 0.7152 * img.data[i * 4 + 1]! + 0.0722 * img.data[i * 4 + 2]!) / 255) * a + 1 - a;
  }
  return out;
}

/** Bilinear mit gehaltenem Rand, x und y in Pixeln, Pixelmitte bei +0,5. */
export function sample(f: Field, x: number, y: number): number {
  const u = Math.max(0, Math.min(f.w - 1, x - 0.5));
  const v = Math.max(0, Math.min(f.h - 1, y - 0.5));
  const x0 = Math.min(f.w - 1, Math.floor(u));
  const y0 = Math.min(f.h - 1, Math.floor(v));
  const x1 = Math.min(f.w - 1, x0 + 1);
  const y1 = Math.min(f.h - 1, y0 + 1);
  const a = u - x0;
  const b = v - y0;
  const d = f.data;
  return (d[y0 * f.w + x0]! * (1 - a) + d[y0 * f.w + x1]! * a) * (1 - b) + (d[y1 * f.w + x0]! * (1 - a) + d[y1 * f.w + x1]! * a) * b;
}

/** Tiefpass vor dem Verkleinern: Mittel über n×n Pixel, sonst rissen dünne Linien ab. */
export function boxDown(img: Rgba, n: number): Rgba {
  return n <= 1 ? img : shrink(img, Math.max(img.w, img.h) / n);
}

/** Entzerrt ein Viereck des Bilds auf w×h Pixel. */
export function unwarp(img: Rgba, toImage: Homography, w: number, h: number): Rgba {
  const out = blankRgba(w, h);
  const at = (x: number, y: number): Point => applyH(toImage, [x, y]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [sx, sy] = at(x + 0.5, y + 0.5);
      const u = Math.max(0, Math.min(img.w - 1.001, sx - 0.5));
      const v = Math.max(0, Math.min(img.h - 1.001, sy - 0.5));
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const a = u - x0;
      const b = v - y0;
      const i = (y0 * img.w + x0) * 4;
      const s = img.w * 4;
      for (let c = 0; c < 3; c++)
        out.data[(y * w + x) * 4 + c] = (img.data[i + c]! * (1 - a) + img.data[i + 4 + c]! * a) * (1 - b) + (img.data[i + s + c]! * (1 - a) + img.data[i + s + 4 + c]! * a) * b;
    }
  return out;
}

export function otsu(f: Field): number {
  const hist = new Float64Array(256);
  for (const v of f.data) hist[Math.max(0, Math.min(255, Math.round(v * 255)))]!++;
  let sum = 0;
  hist.forEach((n, i) => (sum += i * n));
  let below = 0;
  let sumB = 0;
  let best = -1;
  let at = 128;
  let plateau = 128;
  for (let i = 0; i < 255; i++) {
    below += hist[i]!;
    sumB += i * hist[i]!;
    const above = f.data.length - below;
    if (!below || !above) continue;
    const d = sumB / below - (sum - sumB) / above;
    const v = below * above * d * d;
    if (v > best) {
      best = v;
      at = plateau = i;
    } else if (v === best) plateau = i;
  }
  // Zwischen zwei klaren Farben ist die Trennung auf ganzer Strecke gleich gut; die Mitte verträgt weiche Kanten.
  return ((at + plateau) / 2 + 0.5) / 255;
}
