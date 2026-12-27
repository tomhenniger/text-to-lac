import { simplify, strokeLength } from '../geometry.ts';
import { linkStrokes } from '../linking.ts';
import { gradientNoise } from '../noise.ts';
import { bool, flag, label, num, number, select, str } from '../params.ts';
import { mulberry32 } from '../rng.ts';
import type { Stroke } from '../types.ts';
import { arc, drawing, rectangle, seedParam, sizeParams } from './common.ts';
import type { Generator } from './types.ts';

export const truchet: Generator = {
  id: 'truchet',
  label: label('Truchet-Kacheln', 'Truchet tiles'),
  hint: label('Eine einzige Kachel, zufällig gedreht, ergibt endlose Bänder.', 'A single tile, turned at random, makes endless ribbons.'),
  category: 'pattern',
  params: [
    ...sizeParams(),
    select(
      'tile',
      label('Kachel', 'Tile'),
      [
        ['waves', 'Wellenringe', 'Ripples'],
        ['ribbon', 'Bänder', 'Ribbons'],
        ['weave', 'Geflecht', 'Weave'],
        ['triangle', 'Dreiecke', 'Triangles'],
      ],
      'waves',
    ),
    number('size', label('Kachelgröße', 'Tile size'), 5, 60, 1, 20, 'mm'),
    number('lines', label('Linien je Kachel', 'Lines per tile'), 1, 16, 1, 7),
    number('order', label('Ordnung', 'Order'), 0, 100, 5, 0, '%', { hint: label('Mehr Ordnung lässt größere gleichmäßige Felder entstehen.', 'More order creates larger regular areas.') }),
    bool('frame', label('Rahmen', 'Frame'), false),
    seedParam,
  ],
  presets: [
    { id: 'waves', label: label('Wellenringe', 'Ripples'), values: { tile: 'waves', size: 20, lines: 7 } },
    { id: 'ribbon', label: label('Bänder', 'Ribbons'), values: { tile: 'ribbon', size: 15, lines: 4, seed: 3 } },
    { id: 'weave', label: label('Geflecht', 'Weave'), values: { tile: 'weave', size: 18, lines: 4, seed: 7 } },
    { id: 'original', label: label('Truchet 1704', 'Truchet 1704'), values: { tile: 'triangle', size: 15, lines: 8, order: 45, seed: 2 } },
  ],
  run(v, c) {
    const tile = str(v, 'tile');
    const cols = Math.max(1, Math.round(num(v, 'w') / num(v, 'size')));
    const s = num(v, 'w') / cols;
    const rows = Math.max(1, Math.round(num(v, 'h') / s));
    const [w, h] = [num(v, 'w'), rows * s];
    const r = mulberry32(num(v, 'seed'));
    const drift = gradientNoise(num(v, 'seed') + 9);
    const order = num(v, 'order') / 100;
    const n = Math.min(num(v, 'lines'), Math.floor(s / (c.penWidth * 1.6)));
    const strokes: Stroke[] = [];
    const Q = Math.PI / 2;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const [x, y] = [i * s, j * s];
        const pick = Math.floor((r() * (1 - order) + (drift(i * 0.23 + 0.1, j * 0.23 + 0.1) * 0.9 + 0.5) * order) * 4) & 3;
        // Vier Ecken im Uhrzeigersinn mit dem Winkel, unter dem der Viertelkreis in die Kachel zeigt.
        const corners = [
          [x, y, 0],
          [x + s, y, Q],
          [x + s, y + s, 2 * Q],
          [x, y + s, 3 * Q],
        ] as const;
        const [ax, ay, a0] = corners[pick]!;
        const [bx, by, b0] = corners[(pick + 2) & 3]!;
        if (tile === 'waves') {
          const gap = s / n;
          for (let k = 0; k < n; k++) {
            const q = (k + 0.5) * gap;
            strokes.push(arc(ax, ay, q, a0, a0 + Q));
            // Der zweite Fächer verschwindet hinter dem ersten.
            strokes.push(...outside(arc(bx, by, q, b0, b0 + Q), ax, ay, s - gap * 0.02));
          }
        } else if (tile === 'ribbon') {
          const band = s * 0.42;
          for (let k = 0; k < n; k++) {
            const q = s / 2 + (n === 1 ? 0 : (k / (n - 1) - 0.5) * band);
            strokes.push(arc(ax, ay, q, a0, a0 + Q), arc(bx, by, q, b0, b0 + Q));
          }
        } else if (tile === 'weave') {
          const band = s * 0.4;
          const upright = pick & 1;
          const cross = r() < 0.38;
          for (let k = 0; k < n; k++) {
            const o = n === 1 ? 0 : (k / (n - 1) - 0.5) * band;
            const m = s / 2 + o;
            if (!cross) {
              strokes.push(arc(ax, ay, m, a0, a0 + Q), arc(bx, by, m, b0, b0 + Q));
              continue;
            }
            // Ein Band läuft gerade durch, das andere taucht darunter hindurch.
            const [lo, hi] = [s / 2 - band / 2 - c.penWidth * 1.6, s / 2 + band / 2 + c.penWidth * 1.6];
            const over: Stroke = [
              [m, 0],
              [m, s],
            ];
            const under: Stroke[] = [
              [
                [0, m],
                [lo, m],
              ],
              [
                [hi, m],
                [s, m],
              ],
            ];
            for (const q of [over, ...under]) strokes.push(q.map(([px, py]) => (upright ? [x + px, y + py] : [x + py, y + px])));
          }
        } else {
          // Truchets Original: Die halbe Kachel ist gefüllt, hier mit einer Schraffur parallel zur Diagonale.
          const lines: Stroke[] = [];
          for (let k = 0; k < n; k++) {
            const q = (s * (k + 1)) / n;
            lines.push([
              [0, q],
              [q, 0],
            ]);
          }
          const turn = ([px, py]: readonly [number, number]): [number, number] =>
            pick === 0 ? [x + px, y + py] : pick === 1 ? [x + s - py, y + px] : pick === 2 ? [x + s - px, y + s - py] : [x + py, y + s - px];
          strokes.push(...lines.map((q) => q.map(turn)));
        }
      }
    const joined = linkStrokes(strokes, c.penWidth * 0.2, tile === 'triangle' ? 0.9 : 0.5)
      .filter((q) => strokeLength(q) > c.penWidth * 5)
      .map((q) => simplify(q, 0.01));
    if (flag(v, 'frame')) joined.push(rectangle(0, 0, w, h));
    return drawing(joined, w, h);
  },
};

/** Teile eines Bogens, die nicht im Kreis um (cx, cy) liegen; die Schnittstellen werden genau getroffen. */
function outside(s: Stroke, cx: number, cy: number, r: number): Stroke[] {
  const out: Stroke[] = [];
  let cur: Stroke = [];
  const far = (p: readonly [number, number]): number => Math.hypot(p[0] - cx, p[1] - cy) - r;
  for (let i = 0; i < s.length; i++) {
    const p = s[i]!;
    const d = far(p);
    if (i > 0) {
      const q = s[i - 1]!;
      const e = far(q);
      if (d > 0 !== e > 0) {
        const t = e / (e - d);
        cur.push([q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]);
        if (d <= 0) {
          if (cur.length > 1) out.push(cur);
          cur = [];
        }
      }
    }
    if (d > 0) cur.push(p);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
