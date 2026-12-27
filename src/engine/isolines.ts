import { simplify, strokeLength } from './geometry.ts';
import type { Field } from './imaging/raster.ts';
import type { Job } from './job.ts';
import { linkStrokes } from './linking.ts';
import type { Point, Stroke } from './types.ts';

/**
 * Linien gleichen Werts durch ein Gitter von Stützstellen (Abstand `step` mm). `keep` entscheidet je Stück, ob es
 * gezeichnet wird; `slope` ist die Steigung des Feldes je mm, damit lassen sich enge Stellen ausdünnen.
 */
export function* isolines(f: Field, step: number, levels: readonly number[], pen: number, keep: (level: number, slope: number) => boolean = () => true): Job<Stroke[][]> {
  const out: Stroke[][] = [];
  const at = (i: number, j: number): number => f.data[j * f.w + i]!;
  for (let l = 0; l < levels.length; l++) {
    yield l / levels.length;
    // Eine winzige Verschiebung hält die Linie von den Stützstellen fern und spart Sonderfälle.
    const v = levels[l]! + 1.234567e-7;
    const bits: Stroke[] = [];
    for (let j = 0; j + 1 < f.h; j++)
      for (let i = 0; i + 1 < f.w; i++) {
        const a = at(i, j) - v;
        const b = at(i + 1, j) - v;
        const c = at(i + 1, j + 1) - v;
        const d = at(i, j + 1) - v;
        const code = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
        if (code === 0 || code === 15) continue;
        if (!keep(l, Math.hypot(b + c - a - d, c + d - a - b) / 2 / step)) continue;
        const top = (): Point => [(i + a / (a - b)) * step, j * step];
        const right = (): Point => [(i + 1) * step, (j + b / (b - c)) * step];
        const low = (): Point => [(i + d / (d - c)) * step, (j + 1) * step];
        const left = (): Point => [i * step, (j + a / (a - d)) * step];
        switch (code) {
          case 1:
          case 14:
            bits.push([left(), top()]);
            break;
          case 2:
          case 13:
            bits.push([top(), right()]);
            break;
          case 3:
          case 12:
            bits.push([left(), right()]);
            break;
          case 4:
          case 11:
            bits.push([right(), low()]);
            break;
          case 6:
          case 9:
            bits.push([top(), low()]);
            break;
          case 7:
          case 8:
            bits.push([left(), low()]);
            break;
          default: {
            // Sattel: Die Mitte entscheidet, welche Ecken zusammengehören.
            const high = a + b + c + d > 0;
            if ((code === 5) === high) bits.push([left(), low()], [top(), right()]);
            else bits.push([left(), top()], [right(), low()]);
          }
        }
      }
    out.push(
      linkStrokes(bits, 1e-5)
        .filter((s) => strokeLength(s) > pen * 8)
        .map((s) => simplify(s, pen * 0.06)),
    );
  }
  return out;
}
