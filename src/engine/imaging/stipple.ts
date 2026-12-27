import type { Rng } from '../rng.ts';
import type { Point } from '../types.ts';
import type { Field } from './raster.ts';

/**
 * Verteilt Punkte so dicht, wie das Bild dunkel ist (gewichtete Voronoi-Zellen nach Lloyd). `dark` 0..1,
 * Ergebnis in Pixeln.
 */
export function stipple(dark: Field, count: number, rng: Rng, rounds: number): Point[] {
  const { w, h, data } = dark;
  const sum = new Float64Array(data.length + 1);
  for (let i = 0; i < data.length; i++) sum[i + 1] = sum[i]! + data[i]!;
  const total = sum[data.length]!;
  if (!(total > 0) || count < 1) return [];
  let pts: Point[] = Array.from({ length: count }, (_, k): Point => {
    // Gleichmäßig über die Masse gezogen: konvergiert schneller als freier Zufall.
    const t = ((k + rng()) / count) * total;
    let lo = 0;
    let hi = data.length;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (sum[mid]! <= t) lo = mid;
      else hi = mid;
    }
    return [(lo % w) + rng(), Math.floor(lo / w) + rng()];
  });
  const cell = Math.max(1, Math.sqrt((w * h) / count));
  const gw = Math.ceil(w / cell);
  const gh = Math.ceil(h / cell);
  for (let round = 0; round < rounds; round++) {
    const grid: number[][] = Array.from({ length: gw * gh }, () => []);
    pts.forEach(([x, y], i) => grid[Math.min(gh - 1, Math.floor(y / cell)) * gw + Math.min(gw - 1, Math.floor(x / cell))]!.push(i));
    const acc = new Float64Array(pts.length * 3);
    let guess = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const m = data[y * w + x]!;
        if (m <= 0) continue;
        const px = x + 0.5;
        const py = y + 0.5;
        // Der Punkt des Nachbarpixels begrenzt die Suche fast immer auf wenige Rasterfelder.
        let best = guess;
        let bd = (pts[guess]![0] - px) ** 2 + (pts[guess]![1] - py) ** 2;
        const cx = Math.floor(px / cell);
        const cy = Math.floor(py / cell);
        for (let r = 0; r <= Math.max(gw, gh); r++) {
          if (r > 0 && ((r - 1) * cell) ** 2 > bd) break;
          for (let j = cy - r; j <= cy + r; j++) {
            if (j < 0 || j >= gh) continue;
            const edge = j === cy - r || j === cy + r;
            for (let i = cx - r; i <= cx + r; i += edge ? 1 : Math.max(1, 2 * r)) {
              if (i < 0 || i >= gw) continue;
              for (const k of grid[j * gw + i]!) {
                const d = (pts[k]![0] - px) ** 2 + (pts[k]![1] - py) ** 2;
                if (d < bd) {
                  bd = d;
                  best = k;
                }
              }
            }
          }
        }
        guess = best;
        acc[best * 3]! += m * px;
        acc[best * 3 + 1]! += m * py;
        acc[best * 3 + 2]! += m;
      }
    pts = pts.map((p, i): Point => (acc[i * 3 + 2]! > 0 ? [acc[i * 3]! / acc[i * 3 + 2]!, acc[i * 3 + 1]! / acc[i * 3 + 2]!] : p));
  }
  return pts;
}
