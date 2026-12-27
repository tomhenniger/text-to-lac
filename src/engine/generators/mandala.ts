import { simplify } from '../geometry.ts';
import { layOver, type Shape } from '../overlap.ts';
import { bool, flag, label, num, number, select, str } from '../params.ts';
import { rngAt } from '../rng.ts';
import type { Point, Stroke } from '../types.ts';
import { circle, drawing, seedParam } from './common.ts';
import type { Generator } from './types.ts';

/** Zeichnet einen Ring aus lauter gleichen Teilen: Koordinaten u = 0..1 über das Teil, r = 0..1 vom Innen- zum Außenrand. */
type Motif = (count: number, ro: number, ri: number, pen: number) => { u: number; r: number }[][];

const wave = (f: (u: number) => number, n = 40): { u: number; r: number }[] => Array.from({ length: n + 1 }, (_, i) => ({ u: i / n, r: f(i / n) }));
/** Blatt mit Spitze außen: Breite über die Höhe, gespiegelt um die Mitte. */
const petal = (width: number, bottom: number, top: number, sharp: number): { u: number; r: number }[] => {
  const n = 28;
  const side = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return { u: (width / 2) * Math.sin(Math.PI * t ** sharp) ** 0.9, r: bottom + (top - bottom) * t };
  });
  return [...side.map((p) => ({ u: 0.5 - p.u, r: p.r })), ...side.toReversed().map((p) => ({ u: 0.5 + p.u, r: p.r }))];
};
const drop = (cu: number, cr: number, ru: number, rr: number): { u: number; r: number }[] =>
  Array.from({ length: 33 }, (_, i) => ({ u: cu + ru * Math.cos((i / 32) * 2 * Math.PI), r: cr + rr * Math.sin((i / 32) * 2 * Math.PI) }));

const MOTIFS: Record<string, Motif> = {
  lotus: () => [petal(0.98, 0, 1, 0.75), petal(0.66, 0.02, 0.74, 0.75), petal(0.34, 0.04, 0.46, 0.75)],
  tips: () => [petal(0.94, 0, 0.98, 0.62), [{ u: 0.5, r: 0.06 }, { u: 0.5, r: 0.7 }]],
  arches: () => [
    wave((u) => 0.95 * Math.sin(Math.PI * u) ** 0.55),
    wave((u) => 0.68 * Math.sin(Math.PI * u) ** 0.55).map((p) => ({ u: 0.14 + p.u * 0.72, r: p.r })),
    wave((u) => 0.4 * Math.sin(Math.PI * u) ** 0.55).map((p) => ({ u: 0.28 + p.u * 0.44, r: p.r })),
  ],
  braid: () => [wave((u) => 0.5 + 0.42 * Math.cos(2 * Math.PI * u)), wave((u) => 0.5 - 0.42 * Math.cos(2 * Math.PI * u))],
  pearls: (count, ro, ri) => {
    const mid = (ro + ri) / 2;
    const size = Math.min(0.4, ((ro - ri) * 0.4) / ((2 * Math.PI * mid) / count));
    const high = (size * ((2 * Math.PI * mid) / count)) / (ro - ri);
    return [drop(0.5, 0.5, size, high), drop(0.5, 0.5, size * 0.45, high * 0.45)];
  },
  rays: () => [
    [
      { u: 0, r: 0.05 },
      { u: 0.5, r: 0.95 },
      { u: 1, r: 0.05 },
    ],
    [
      { u: 0.2, r: 0.05 },
      { u: 0.5, r: 0.6 },
      { u: 0.8, r: 0.05 },
    ],
  ],
  scallops: () => [wave((u) => 0.08 + 0.84 * Math.abs(Math.sin(Math.PI * u)) ** 0.7), drop(0.5, 0.42, 0.13, 0.16)],
};
/** Schmale Ringe tragen Bordüren, breite tragen Blüten. */
const NARROW = ['braid', 'pearls', 'rays', 'scallops'] as const;
const WIDE = ['lotus', 'arches', 'tips'] as const;

export const mandala: Generator = {
  id: 'mandala',
  label: label('Mandala', 'Mandala'),
  hint: label('Ringe aus Blüten, Bögen und Perlen, auch zum Ausmalen.', 'Rings of petals, arches and pearls, good for colouring in too.'),
  category: 'pattern',
  params: [
    number('size', label('Durchmesser', 'Diameter'), 40, 250, 1, 180, 'mm'),
    number('folds', label('Teilung', 'Symmetry'), 5, 24, 1, 12),
    number('rings', label('Ringe', 'Rings'), 3, 12, 1, 8),
    select(
      'mood',
      label('Art', 'Kind'),
      [
        ['mixed', 'Gemischt', 'Mixed'],
        ['flower', 'Blüte', 'Blossom'],
        ['lace', 'Spitzendecke', 'Lace'],
      ],
      'mixed',
    ),
    bool('lines', label('Kreise zwischen den Ringen', 'Circles between rings'), true, { visibleIf: { key: 'mood', in: ['mixed', 'lace'] } }),
    seedParam,
  ],
  presets: [
    { id: 'classic', label: label('Klassisch', 'Classic'), values: { folds: 12, rings: 8, mood: 'mixed', seed: 1 } },
    { id: 'blossom', label: label('Lotusblüte', 'Lotus'), values: { folds: 10, rings: 6, mood: 'flower', seed: 3 } },
    { id: 'lace', label: label('Spitzendecke', 'Lace'), values: { folds: 16, rings: 10, mood: 'lace', seed: 5 } },
    { id: 'colour', label: label('Zum Ausmalen', 'For colouring'), values: { folds: 8, rings: 5, mood: 'mixed', seed: 7 } },
  ],
  run(v, c) {
    const R = num(v, 'size') / 2 - c.penWidth / 2;
    const folds = num(v, 'folds');
    const n = num(v, 'rings');
    const mood = str(v, 'mood');
    const r = rngAt(num(v, 'seed'), 3);
    const centre = num(v, 'size') / 2;
    const strokes: Stroke[] = [];
    // Breite und schmale Ringe wechseln sich ab, nach außen wird alles etwas größer.
    if (mood === 'flower') return drawing(blossom(centre, R, folds, n, c.penWidth, r), num(v, 'size'), num(v, 'size'));
    const start = R * 0.13;
    const weights = Array.from({ length: n }, (_, k) => {
      const wide = mood === 'mixed' && k % 2 === 0;
      return { wide, size: (wide ? 1.9 : 0.75) * (0.8 + 0.4 * r()) * (0.75 + (0.6 * k) / n) };
    });
    const total = weights.reduce((s, q) => s + q.size, 0);
    const polar = (angle: number, radius: number): Point => [centre + Math.sin(angle) * radius, centre - Math.cos(angle) * radius];
    // Mitte: kleine Blüte.
    strokes.push(circle(centre, centre, start * 0.36));
    let ri = start * 0.42;
    let last = '';
    for (let k = -1; k < n; k++) {
      const first = k < 0;
      const q = first ? { wide: true, size: 0 } : weights[k]!;
      const ro = first ? start : ri + ((R - start) * q.size) / total;
      const pool = (first ? ['tips'] : q.wide ? WIDE : NARROW).filter((m) => m !== last);
      const name = pool[Math.floor(r() * pool.length)]!;
      last = name;
      // Bordüren brauchen etwa quadratische Teile, sonst wirken sie gequetscht.
      const ideal = (2 * Math.PI * (ri + ro)) / 2 / ((ro - ri) * (name === 'braid' ? 1.6 : 1.05));
      const count = q.wide ? folds * (ri > R * 0.62 ? 2 : 1) : Math.max(1, Math.round(ideal / folds)) * folds;
      const turn = q.wide && k % 4 === 0 ? 0.5 : 0;
      const air = flag(v, 'lines') ? c.penWidth * 1.4 : 0;
      const [lo, hi] = [ri + air, ro - air];
      const cell = (2 * Math.PI) / count;
      // Blütenblätter greifen unter den inneren Ring, dadurch wächst die Blüte.
      const parts = MOTIFS[name]!(count, hi, lo, c.penWidth).filter((p) => fits(p, cell * ((lo + hi) / 2), hi - lo, c.penWidth));
      for (const part of parts) {
        const ends = [part[0]!, part[part.length - 1]!];
        const runs = ends[0]!.u === 0 && ends[1]!.u === 1;
        const make = (j: number): Stroke => part.map((p) => polar((j + p.u - 0.5 + turn) * cell, lo + (hi - lo) * p.r));
        const all = Array.from({ length: count }, (_, j) => make(j));
        // Umlaufende Muster sind ein einziger Strich.
        if (runs) strokes.push(all.flatMap((s, j) => (j ? s.slice(1) : s)));
        else strokes.push(...all);
      }
      if (flag(v, 'lines') || k === n - 1) strokes.push(circle(centre, centre, ro));
      ri = ro;
    }
    return drawing(
      strokes.map((s) => simplify(s, c.penWidth * 0.03)),
      num(v, 'size'),
      num(v, 'size'),
    );
  },
};

/** Eine Blüte aus Blattkränzen: Jeder Kranz liegt hinter dem inneren und zeigt in dessen Lücken. */
function blossom(centre: number, R: number, folds: number, rows: number, pen: number, r: () => number): Stroke[] {
  const shapes: Shape[] = [];
  const core = R * 0.11;
  shapes.push({ lines: [circle(centre, centre, core), circle(centre, centre, core * 0.55)], cover: circle(centre, centre, core) });
  for (let k = 0; k < rows; k++) {
    const t = (k + 1) / rows;
    const top = core + (R - core) * t ** 1.15;
    // Außen dürfen es doppelt so viele Blätter sein, sonst werden sie plump.
    const count = folds * (t > 0.7 && folds < 14 ? 2 : 1);
    const width = Math.min(top * 0.62, ((2 * Math.PI * top) / count) * 0.74);
    const veins = r() < 0.5 ? 3 : 2;
    for (let j = 0; j < count; j++) {
      const a = ((j + (count === folds ? (k % 2) / 2 : 0.5 * ((k + 1) % 2))) / count) * 2 * Math.PI;
      const outline = (scale: number): Stroke => {
        const base = top * 0.18;
        const n = 30;
        const side = (s: number): Stroke =>
          Array.from({ length: n + 1 }, (_, i): Point => {
            const u = i / n;
            const along = base + (top * (0.55 + 0.45 * scale) - base) * u;
            // Bauchig in der oberen Hälfte, mit kleiner Spitze.
            const across = s * scale * width * 0.5 * Math.sin(Math.PI * u ** 1.5) ** 0.75;
            return [centre + Math.sin(a) * along + Math.cos(a) * across, centre - Math.cos(a) * along + Math.sin(a) * across];
          });
        return [...side(1), ...side(-1).reverse().slice(1)];
      };
      const lines = [outline(1)];
      for (let q = 1; q < veins; q++) if (width * (0.32 / q) > pen * 1.6) lines.push(outline(1 - 0.32 * q));
      shapes.push({ lines, cover: outline(1) });
    }
  }
  return layOver(shapes, pen, pen * 4).map((s) => simplify(s, pen * 0.03));
}

/** Teile, die mit dieser Stiftbreite zulaufen würden, fallen weg. */
function fits(part: readonly { u: number; r: number }[], width: number, height: number, pen: number): boolean {
  const us = part.map((p) => p.u);
  const rs = part.map((p) => p.r);
  const w = (Math.max(...us) - Math.min(...us)) * width;
  const h = (Math.max(...rs) - Math.min(...rs)) * height;
  return Math.max(w, h) > pen * 4 && (w > pen * 2.5 || w < 1e-9);
}
