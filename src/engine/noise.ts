import { mulberry32 } from './rng.ts';

export type Noise = (x: number, y: number) => number;

/** Weiches Gradientenrauschen nach Perlin, rund -1..1, Merkmale etwa eine Einheit groß. */
export function gradientNoise(seed: number): Noise {
  const r = mulberry32(seed);
  const perm = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [perm[i], perm[j]] = [perm[j]!, perm[i]!];
  }
  const gx = new Float64Array(256);
  const gy = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const a = r() * 2 * Math.PI;
    gx[i] = Math.cos(a) * 1.5;
    gy[i] = Math.sin(a) * 1.5;
  }
  const at = (ix: number, iy: number, dx: number, dy: number): number => {
    const g = perm[(perm[ix & 255]! + iy) & 255]!;
    return gx[g]! * dx + gy[g]! * dy;
  };
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const dx = x - ix;
    const dy = y - iy;
    const u = fade(dx);
    const v = fade(dy);
    const a = at(ix, iy, dx, dy);
    const b = at(ix + 1, iy, dx - 1, dy);
    const c = at(ix, iy + 1, dx, dy - 1);
    const d = at(ix + 1, iy + 1, dx - 1, dy - 1);
    return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
  };
}

/** Mehrere Lagen Rauschen, jede halb so grob und schwächer als die vorige. */
export function layered(seed: number, octaves: number, gain = 0.5): Noise {
  const layers = Array.from({ length: octaves }, (_, i) => gradientNoise(seed + i * 101));
  const total = layers.reduce((s, _, i) => s + gain ** i, 0);
  return (x, y) => layers.reduce((s, n, i) => s + n(x * 2 ** i + i * 17.3, y * 2 ** i - i * 9.1) * gain ** i, 0) / total;
}
