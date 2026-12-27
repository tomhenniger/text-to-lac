import { bbox, strokeLength, simplify } from '../geometry.ts';
import type { Job } from '../job.ts';
import { gradientNoise } from '../noise.ts';
import { label, num, number, select, str } from '../params.ts';
import { mulberry32 } from '../rng.ts';
import type { Drawing, Point, Stroke } from '../types.ts';
import { circle, drawing, seedParam, sizeParams } from './common.ts';
import type { Generator } from './types.ts';

/** Merkt sich Linienpunkte und beantwortet: Ist hier noch Platz? */
class Spacing {
  readonly #cells = new Map<number, number[]>();
  readonly #size: number;
  constructor(size: number) {
    this.#size = size;
  }
  add([x, y]: Point): void {
    const k = Math.floor(x / this.#size) * 8192 + Math.floor(y / this.#size);
    const c = this.#cells.get(k);
    if (c) c.push(x, y);
    else this.#cells.set(k, [x, y]);
  }
  free([x, y]: Point, d: number): boolean {
    const cx = Math.floor(x / this.#size);
    const cy = Math.floor(y / this.#size);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cy - 1; j <= cy + 1; j++) {
        const c = this.#cells.get(i * 8192 + j);
        if (c) for (let k = 0; k < c.length; k += 2) if ((c[k]! - x) ** 2 + (c[k + 1]! - y) ** 2 < d * d) return false;
      }
    return true;
  }
}

/** Gleichmäßig verteilte Stromlinien nach Jobard und Lefer: Jede neue Linie beginnt im richtigen Abstand neben einer alten. */
export function* streamlines(
  angle: (x: number, y: number) => number,
  spacing: (x: number, y: number) => number,
  inside: (x: number, y: number) => boolean,
  start: readonly Point[],
  widest: number,
  least: number,
): Job<Stroke[]> {
  const taken = new Spacing(widest);
  const out: Stroke[] = [];
  const queue: Point[] = [...start];
  const trace = (from: Point): Stroke => {
    const half = (dir: 1 | -1): Stroke => {
      const line: Stroke = [];
      let [x, y] = from;
      for (let n = 0; n < 20_000; n++) {
        const step = Math.min(0.7, spacing(x, y) * 0.4);
        const a = angle(x, y);
        const mx = x + Math.cos(a) * step * 0.5 * dir;
        const my = y + Math.sin(a) * step * 0.5 * dir;
        const b = angle(mx, my);
        x += Math.cos(b) * step * dir;
        y += Math.sin(b) * step * dir;
        if (!inside(x, y) || !taken.free([x, y], spacing(x, y) * 0.62)) break;
        // In einem Wirbel läuft die Linie irgendwann auf sich selbst zu.
        if (n > 20 && line.length > 20 && selfHit(line, x, y, spacing(x, y) * 0.5)) break;
        line.push([x, y]);
      }
      return line;
    };
    return [...half(-1).reverse(), from, ...half(1)];
  };
  for (let n = 0; queue.length; n++) {
    if ((n & 63) === 0) yield Math.min(0.99, n / (n + queue.length + 1));
    const p = queue.shift()!;
    if (!inside(p[0], p[1]) || !taken.free(p, spacing(p[0], p[1]) * 0.98)) continue;
    const line = trace(p);
    // Ganz innen im Wirbel bliebe nur ein Klecks.
    const b = bbox([line])!;
    const gap = spacing(p[0], p[1]);
    const ring = Math.hypot(line[0]![0] - line.at(-1)![0], line[0]![1] - line.at(-1)![1]) < gap * 2;
    if (strokeLength(line) < least || (ring && Math.min(b.maxX - b.minX, b.maxY - b.minY) < gap * 1.6)) continue;
    for (const q of line) taken.add(q);
    out.push(line);
    for (let i = 0; i < line.length; i += 3) {
      const [x, y] = line[i]!;
      const a = angle(x, y) + Math.PI / 2;
      const d = spacing(x, y);
      queue.push([x + Math.cos(a) * d, y + Math.sin(a) * d], [x - Math.cos(a) * d, y - Math.sin(a) * d]);
    }
  }
  return out;
}

function selfHit(line: Stroke, x: number, y: number, d: number): boolean {
  for (let i = 0; i < line.length - 16; i += 2) if ((line[i]![0] - x) ** 2 + (line[i]![1] - y) ** 2 < d * d) return true;
  return false;
}

export const flow: Generator = {
  id: 'flow',
  label: label('Strömungsfeld', 'Flow field'),
  hint: label('Lange Linien, die wie Wasser oder Wind einem unsichtbaren Feld folgen.', 'Long lines that follow an invisible field like water or wind.'),
  category: 'pattern',
  params: [
    ...sizeParams(),
    select(
      'field',
      label('Strömung', 'Flow'),
      [
        ['wind', 'Wind', 'Wind'],
        ['curl', 'Wirbel', 'Swirls'],
        ['dunes', 'Dünen', 'Dunes'],
        ['planet', 'Planet', 'Planet'],
      ],
      'curl',
    ),
    number('scale', label('Größe der Formen', 'Feature size'), 20, 250, 5, 95, 'mm'),
    number('spacing', label('Linienabstand', 'Line spacing'), 0.6, 8, 0.1, 1.8, 'mm'),
    number('variation', label('Helle und dunkle Stellen', 'Light and dark areas'), 0, 100, 5, 60, '%'),
    number('least', label('Kürzeste Linie', 'Shortest line'), 2, 60, 1, 12, 'mm'),
    seedParam,
  ],
  presets: [
    { id: 'swirls', label: label('Wirbel', 'Swirls'), values: { field: 'curl', spacing: 1.8, variation: 60, scale: 95 } },
    { id: 'wind', label: label('Wind', 'Wind'), values: { field: 'wind', spacing: 2, variation: 80, scale: 120, seed: 5 } },
    { id: 'dunes', label: label('Dünen', 'Dunes'), values: { field: 'dunes', spacing: 1.6, variation: 30, scale: 140, seed: 2, least: 25 } },
    { id: 'planet', label: label('Planet', 'Planet'), values: { field: 'planet', spacing: 1.5, variation: 50, scale: 70, seed: 3 } },
  ],
  *run(v, c): Job<Drawing> {
    const [w, h, scale, seed] = [num(v, 'w'), num(v, 'h'), num(v, 'scale'), num(v, 'seed')];
    const kind = str(v, 'field');
    const n = gradientNoise(seed);
    const shade = gradientNoise(seed + 55);
    const near = Math.max(c.penWidth * 1.5, num(v, 'spacing'));
    const swing = num(v, 'variation') / 100;
    const cloudy = (x: number, y: number): number => near * (1 + swing * 2.4 * Math.max(0, Math.min(1, 0.35 + shade(x / scale / 0.8 + 9, y / scale / 0.8) * 1.2)) ** 1.5);
    const r = Math.min(w, h) / 2 - c.penWidth / 2;
    // Breite und Länge auf der Kugel, dazu das Licht von links oben.
    const globe = (x: number, y: number): [number, number, number] => {
      const [dx, dy] = [(x - w / 2) / r, (y - h / 2) / r];
      const z = Math.sqrt(Math.max(0.02, 1 - dx * dx - dy * dy));
      return [Math.atan2(dx, z), Math.asin(Math.max(-1, Math.min(1, dy * 0.94 - z * 0.34))), Math.max(0, -0.55 * dx - 0.5 * dy + 0.67 * z)];
    };
    const bands = (x: number, y: number): number => {
      const [lon, lat] = globe(x, y);
      return lat * 3 + n(lon * 1.4 * (70 / scale), lat * 6 + 3) * 0.32 + n(lon * 3 * (70 / scale) + 9, lat * 11) * 0.1;
    };
    const field: Record<string, (x: number, y: number) => number> = {
      wind: (x, y) => 0.25 + n(x / scale, y / scale) * 1.5 + n(x / scale / 0.35 + 7, y / scale / 0.35) * 0.35,
      dunes: (x, y) => n(x / scale / 1.6, y / scale / 0.5) * 1.1,
      // Senkrecht zur Steigung des Rauschens: Die Linien schließen sich zu Wirbeln.
      curl: (x, y) => Math.atan2(n((x + 0.5) / scale, y / scale) - n((x - 0.5) / scale, y / scale), -(n(x / scale, (y + 0.5) / scale) - n(x / scale, (y - 0.5) / scale))) + Math.PI,
      planet: (x, y) => Math.atan2(bands(x + 0.3, y) - bands(x - 0.3, y), -(bands(x, y + 0.3) - bands(x, y - 0.3))) + Math.PI,
    };
    const angle = field[kind]!;
    const inside =
      kind === 'planet' ? (x: number, y: number): boolean => Math.hypot(x - w / 2, y - h / 2) < r : (x: number, y: number): boolean => x >= 0 && y >= 0 && x <= w && y <= h;
    const spacing = kind === 'planet' ? (x: number, y: number): number => near * (0.85 + swing * 3.2 * globe(x, y)[2] ** 2.2) : cloudy;
    const rnd = mulberry32(seed);
    const start: Point[] = [[w / 2, h / 2], ...Array.from({ length: 60 }, (): Point => [rnd() * w, rnd() * h])];
    const lines = yield* streamlines(angle, spacing, inside, start, near * (1 + swing * 3.2), num(v, 'least'));
    if (kind === 'planet') lines.push(circle(w / 2, h / 2, r));
    return drawing(
      lines.map((s) => simplify(s, c.penWidth * 0.05)),
      w,
      h,
    );
  },
};
