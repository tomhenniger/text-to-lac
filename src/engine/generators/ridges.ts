import { bbox, simplify, strokeLength } from '../geometry.ts';
import { gradientNoise } from '../noise.ts';
import { label, num, number, select, str } from '../params.ts';
import type { Stroke } from '../types.ts';
import { drawing, seedParam, sizeParams } from './common.ts';
import type { Generator } from './types.ts';

export const ridges: Generator = {
  id: 'ridges',
  label: label('Gebirgslinien', 'Ridgelines'),
  hint: label('Gestapelte Profile, die einander verdecken, wie auf dem Plattencover „Unknown Pleasures“.', 'Stacked profiles hiding each other, as on the “Unknown Pleasures” record sleeve.'),
  category: 'pattern',
  params: [
    ...sizeParams(150, 190),
    select(
      'shape',
      label('Form', 'Shape'),
      [
        ['pulsar', 'Pulsar', 'Pulsar'],
        ['range', 'Bergketten', 'Mountain ranges'],
        ['sea', 'Seegang', 'Swell'],
      ],
      'pulsar',
    ),
    number('rows', label('Linien', 'Lines'), 10, 150, 1, 58),
    number('height', label('Höhe der Ausschläge', 'Peak height'), 2, 80, 1, 26, 'mm'),
    number('detail', label('Feinheit', 'Detail'), 1, 10, 0.5, 3.5),
    seedParam,
  ],
  presets: [
    { id: 'pulsar', label: label('Pulsar', 'Pulsar'), values: { shape: 'pulsar', rows: 58, height: 26, detail: 3.5 } },
    { id: 'range', label: label('Bergketten', 'Mountain ranges'), values: { shape: 'range', rows: 62, height: 46, detail: 4, w: 190, h: 170, seed: 6 } },
    { id: 'sea', label: label('Seegang', 'Swell'), values: { shape: 'sea', rows: 70, height: 13, detail: 2.5, w: 190, h: 170, seed: 2 } },
  ],
  run(v, c) {
    const [w, h, rows, height, detail, seed] = [num(v, 'w'), num(v, 'h'), num(v, 'rows'), num(v, 'height'), num(v, 'detail'), num(v, 'seed')];
    const shape = str(v, 'shape');
    const a = gradientNoise(seed);
    const b = gradientNoise(seed + 31);
    const step = 0.4;
    const n = Math.ceil(w / step);
    const gap = Math.max(c.penWidth * 1.3, (h - height) / (rows - 1));
    const lift = (x: number, k: number): number => {
      const u = x / w;
      const row = k * 0.35;
      if (shape === 'pulsar') {
        // Ruhige Ränder, in der Mitte überlagerte Zacken; die Mitte wandert leicht von Zeile zu Zeile.
        const mid = 0.5 + a(row * 0.7, 3.3) * 0.12;
        const envelope = Math.exp(-(((u - mid) / 0.17) ** 2));
        const rough = Math.max(0.05, 0.42 + a(u * detail * 3.4 + k * 7.7, k * 1.31) * 0.95) + Math.abs(b(u * detail * 7 + k * 3.1, k * 2.17)) * 0.22;
        return envelope * rough + 0.016 * b(u * 26, k * 5.3);
      }
      if (shape === 'range') {
        // Kämme, die sich über viele Zeilen ziehen; nach hinten werden sie höher.
        const z = row * 0.32;
        const crest = 1 - 1.7 * Math.hypot(a(u * detail * 0.55 + 0.4 * b(u * 2, z), z), 0.05);
        return Math.max(0.02, crest) ** 1.6 * (0.55 + 0.45 * b(u * detail * 0.4 + 5, z * 0.7)) * (1.25 - (0.8 * k) / rows) * 1.25 + 0.07 * a(u * detail * 3.5, z * 4 + 40);
      }
      return 0.5 + 0.5 * Math.sin(u * detail * 5 + row * 1.7 + 3.4 * a(u * 2.2, row * 0.33)) * (0.55 + 0.9 * b(u * 2.6 + 9, row * 0.4));
    };
    // Von vorn nach hinten: Was unter dem Horizont der vorderen Zeilen liegt, ist verdeckt.
    const horizon = new Float64Array(n + 1).fill(Infinity);
    const strokes: Stroke[] = [];
    for (let k = rows - 1; k >= 0; k--) {
      const base = height + k * gap;
      let cur: Stroke = [];
      const flush = (): void => {
        if (strokeLength(cur) > c.penWidth * 4) strokes.push(simplify(cur, c.penWidth * 0.06));
        cur = [];
      };
      let before = 0;
      for (let i = 0; i <= n; i++) {
        const x = (i / n) * w;
        const y = Math.max(0, base - lift(x, k) * height);
        // Ein Spalt zur vorderen Linie hält die Tinte auseinander.
        const above = horizon[i]! - c.penWidth * 1.15 - y;
        if (above > 0) {
          if (!cur.length && i > 0 && before < 0) {
            const t = before / (before - above);
            const [px, py] = [((i - 1) / n) * w, Math.max(0, base - lift(((i - 1) / n) * w, k) * height)];
            cur.push([px + (x - px) * t, py + (y - py) * t]);
          }
          cur.push([x, y]);
        } else flush();
        before = above;
        horizon[i] = Math.min(horizon[i]!, y);
      }
      flush();
    }
    // Senken der vordersten Zeile reichen etwas unter ihre Grundlinie.
    return drawing(strokes.reverse(), w, Math.max(height + (rows - 1) * gap, bbox(strokes)?.maxY ?? 0));
  },
};
