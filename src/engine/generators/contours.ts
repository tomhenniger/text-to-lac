import { isClosed, strokeLength } from '../geometry.ts';
import { field } from '../imaging/raster.ts';
import { isolines } from '../isolines.ts';
import type { Job } from '../job.ts';
import { gradientNoise, layered } from '../noise.ts';
import { bool, flag, label, num, number, select, str } from '../params.ts';
import type { Drawing } from '../types.ts';
import { mulberry32 } from '../rng.ts';
import { rank } from '../tone.ts';
import { drawing, rectangle, seedParam, sizeParams } from './common.ts';
import type { Generator } from './types.ts';

export const contours: Generator = {
  id: 'contours',
  label: label('Höhenlinien', 'Contour lines'),
  hint: label('Eine erfundene Landschaft als Wanderkarte.', 'An invented landscape as a hiking map.'),
  category: 'nature',
  params: [
    ...sizeParams(),
    select(
      'terrain',
      label('Gelände', 'Terrain'),
      [
        ['mountains', 'Bergland', 'Mountains'],
        ['island', 'Insel', 'Island'],
        ['hills', 'Sanfte Hügel', 'Soft hills'],
        ['grain', 'Holzmaserung', 'Wood grain'],
      ],
      'mountains',
    ),
    number('scale', label('Größe der Formen', 'Feature size'), 20, 200, 5, 85, 'mm'),
    number('levels', label('Anzahl Linien', 'Number of lines'), 5, 60, 1, 28),
    number('major', label('Jede wievielte kräftiger', 'Emphasise every'), 0, 10, 1, 5, '', { hint: label('0 = alle gleich', '0 = all the same') }),
    bool('frame', label('Rahmen', 'Frame'), true),
    seedParam,
  ],
  presets: [
    { id: 'map', label: label('Wanderkarte', 'Hiking map'), values: { terrain: 'mountains', levels: 28, major: 5, scale: 85 } },
    { id: 'island', label: label('Insel', 'Island'), values: { terrain: 'island', levels: 24, major: 4, scale: 70, frame: false, seed: 4 } },
    { id: 'calm', label: label('Sanfte Hügel', 'Soft hills'), values: { terrain: 'hills', levels: 20, major: 0, scale: 120, seed: 3 } },
    { id: 'wood', label: label('Holzmaserung', 'Wood grain'), values: { terrain: 'grain', levels: 48, major: 0, scale: 90, seed: 2 } },
  ],
  *run(v, c): Job<Drawing> {
    const [w, h, scale, levels, major] = [num(v, 'w'), num(v, 'h'), num(v, 'scale'), num(v, 'levels'), num(v, 'major')];
    const kind = str(v, 'terrain');
    const seed = num(v, 'seed');
    const inset = flag(v, 'frame') ? c.penWidth : 0;
    const step = Math.max(0.6, Math.sqrt((w * h) / 90_000));
    const cols = Math.ceil((w - 2 * inset) / step) + 1;
    const rows = Math.ceil((h - 2 * inset) / step) + 1;
    const sx = (w - 2 * inset) / (cols - 1);
    const sy = (h - 2 * inset) / (rows - 1);
    const base = layered(seed, kind === 'mountains' ? 4 : kind === 'island' ? 5 : 2, 0.4);
    const bend = gradientNoise(seed + 777);
    const f = field(cols, rows);
    // Äste: Jeder drückt die Fasern zur Seite, innen bleiben geschlossene Ringe stehen.
    const r = mulberry32(seed);
    const knots = Array.from({ length: kind === 'grain' ? Math.max(1, Math.round((w * h) / scale ** 2 / 1.1)) : 0 }, (_, i) => {
      const size = scale * (0.1 + 0.09 * r());
      return { x: w * r(), y: h * r(), size, push: size * (2.4 + r()) * (i % 2 ? 1 : -1) };
    });
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j < rows; j++) {
      if ((j & 15) === 0) yield (0.3 * j) / rows;
      for (let i = 0; i < cols; i++) {
        const x = (i * sx) / scale;
        const y = (j * sy) / scale;
        // Die Lage selbst verbiegen: aus Kuppen werden Kämme und Täler.
        const k = kind === 'mountains' ? 0.35 : kind === 'hills' ? 0.25 : 0.5;
        const [ax, ay] = [x + bend(x + 5.2, y + 1.3) * k, y + bend(x - 3.7, y + 8.1) * k];
        let z = base(ax, ay);
        if (kind === 'mountains') z = z * 0.65 + (0.5 - Math.hypot(base(ax * 0.7 + 40, ay * 0.7), 0.09)) * 0.7;
        if (kind === 'grain') {
          z = i * sx + bend(x * 1.1, y * 0.35) * scale * 0.3 + base(x * 3, y * 0.5) * scale * 0.05;
          for (const q of knots) z += q.push * Math.exp(-(((i * sx - q.x) / q.size) ** 2) - ((j * sy - q.y) / q.size / 1.7) ** 2);
        }
        if (kind === 'island') {
          const [dx, dy] = [(i / (cols - 1)) * 2 - 1, (j / (rows - 1)) * 2 - 1];
          z = z * 0.75 + 0.62 - 1.15 * Math.hypot(dx, dy) ** 1.6;
        }
        f.data[j * cols + i] = z;
        if (z < lo) lo = z;
        if (z > hi) hi = z;
      }
    }
    if (kind === 'island') lo = 0;
    const gap = (hi - lo) / (levels + 1);
    const heights = Array.from({ length: levels }, (_, i) => lo + gap * (i + (kind === 'island' ? 0.02 : 1)));
    // Wo es zu steil wird, fallen Zwischenlinien weg, bevor sie zusammenlaufen.
    const sets = yield* isolines(f, 1, heights, c.penWidth / step, (l, slope) => {
      const spacing = (gap / slope) * step;
      const need = Math.log2((c.penWidth * 1.9) / spacing);
      return need <= 0 || rank(l, 4) >= need;
    });
    const strokes = sets.flatMap((s, l) =>
      s.flatMap((q) => {
        const p = q.map(([x, y]): [number, number] => [inset + x * sx, inset + y * sy]);
        // Winzige Kuppen wären nur Kleckse.
        if (isClosed(q) && strokeLength(p) < c.penWidth * 16) return [];
        const heavy = kind === 'island' && l === 0 ? 3 : major > 0 && l % major === 0 ? 2 : 1;
        if (heavy === 1) return [p];
        // Kräftige Linie: gleich noch einmal zurück, um eine halbe Stiftbreite versetzt.
        const back = p.map(([x, y]): [number, number] => [x + c.penWidth * 0.45, y + c.penWidth * 0.45]).reverse();
        return heavy === 2 ? [[...p, ...back]] : [[...p, ...back, ...p.map(([x, y]): [number, number] => [x - c.penWidth * 0.45, y - c.penWidth * 0.45])]];
      }),
    );
    if (flag(v, 'frame')) strokes.push(rectangle(0, 0, w, h));
    return drawing(strokes, w, h);
  },
};
