import { bbox, mapStrokes, simplify, strokeLength } from '../geometry.ts';
import { layOver, type Shape } from '../overlap.ts';
import { label, num, number, select, str } from '../params.ts';
import { rngAt } from '../rng.ts';
import type { Point, Stroke } from '../types.ts';
import { chaikin, circle, drawing, seedParam } from './common.ts';
import type { Generator } from './types.ts';

interface Species {
  start: string;
  /** Mehrere Ersetzungen je Zeichen: der Zufall wählt, so gleicht keine Pflanze der anderen. */
  rules: Record<string, readonly string[]>;
  rounds: number;
  angle: number;
  /** Jede Generation wird um diesen Faktor kürzer. */
  shrink: number;
  /** Neigung zum Boden (positiv) oder zum Licht. */
  bend: number;
}

/**
 * Zeichen der Pflanzensprache: F = wachsen, + und - = drehen, [ ] = Zweig, L = Blatt, B = Blüte oder Beere,
 * alles andere sind Knospen, die nur ersetzt werden.
 */
const SPECIES: Record<string, Species> = {
  // Doppelt gefiedert, die Fiedern biegen sich zur Spitze.
  fern: { start: 'X', rules: { X: ['F[+Y][-Y]FX'], Y: ['f[+L][-L]Y'] }, rounds: 24, angle: 64, shrink: 0.93, bend: -0.035 },
  branch: { start: 'X', rules: { X: ['F[+Y]F[-L]FX', 'F[-Y]F[+L]FX', 'F[+L]F[-Y]FX'], Y: ['F[+L]F[-L]FY', 'F[-L]F[+L]FY'] }, rounds: 5, angle: 34, shrink: 0.8, bend: -0.02 },
  meadow: { start: 'X', rules: { X: ['FF[+L]F[-Z]FX', 'FF[-L]F[+Z]FX'], Z: ['FF[+B]FF[-B]FFB', 'FFF[-B]FFB'] }, rounds: 5, angle: 24, shrink: 0.88, bend: 0.006 },
};

export const plant: Generator = {
  id: 'plant',
  label: label('Pflanzen', 'Plants'),
  hint: label('Farn, Zweig oder Wiesenblume, nach Wachstumsregeln jedes Mal neu gewachsen.', 'Fern, twig or meadow flower, grown afresh from growth rules every time.'),
  category: 'nature',
  params: [
    number('h', label('Höhe', 'Height'), 40, 255, 1, 200, 'mm'),
    select(
      'species',
      label('Pflanze', 'Plant'),
      [
        ['fern', 'Farn', 'Fern'],
        ['branch', 'Zweig mit Blättern', 'Leafy twig'],
        ['meadow', 'Wiesenblume', 'Meadow flower'],
      ],
      'fern',
    ),
    number('count', label('Anzahl', 'Count'), 1, 7, 1, 1),
    number('wild', label('Wildwuchs', 'Wildness'), 0, 100, 5, 35, '%'),
    number('lean', label('Neigung', 'Lean'), -40, 40, 1, 8, '°'),
    seedParam,
  ],
  presets: [
    { id: 'fern', label: label('Farnwedel', 'Fern frond'), values: { species: 'fern', lean: 8, wild: 25 } },
    { id: 'branch', label: label('Zweig', 'Twig'), values: { species: 'branch', lean: 10, wild: 45, seed: 4 } },
    { id: 'meadow', label: label('Wiesenblumen', 'Meadow flowers'), values: { species: 'meadow', count: 5, wild: 45, lean: 0, seed: 2 } },
  ],
  run(v, c) {
    const kind = SPECIES[str(v, 'species')]!;
    const count = num(v, 'count');
    const seed = num(v, 'seed');
    const height = num(v, 'h') - c.penWidth;
    const shapes: Shape[] = [];
    for (let k = 0; k < count; k++) {
      const r = rngAt(seed, 11, k);
      const side = count === 1 ? 0 : k / (count - 1) - 0.5;
      const raw = grow(kind, r, num(v, 'wild') / 100, num(v, 'lean') + side * 26 + (count > 1 ? (r() - 0.5) * 8 : 0));
      const b = bbox(raw.flatMap((q) => q.lines))!;
      const size = (height / (b.maxY - b.minY)) * (count === 1 ? 1 : 0.68 + 0.32 * r() * (1 - Math.abs(side)) + (Math.abs(side) < 0.15 ? 0.2 : 0));
      const foot = side * height * 0.16 * Math.sqrt(count);
      const place = (q: Stroke): Stroke => q.map(([x, y]) => [foot + x * size, y * size]);
      shapes.push(...raw.map((q) => ({ lines: q.lines.map(place), ...(q.cover && { cover: place(q.cover) }) })));
    }
    const b = bbox(shapes.flatMap((q) => q.lines))!;
    const fit = height / (b.maxY - b.minY);
    // Blätter, die kleiner als ein paar Stiftbreiten sind, würden zu Klecksen.
    const strokes = layOver(
      shapes.filter((q) => !q.cover || strokeLength(q.cover) * fit > c.penWidth * 11),
      c.penWidth / fit,
      (c.penWidth * 3) / fit,
    );
    const done = mapStrokes(strokes, ([x, y]) => [(x - b.minX) * fit + c.penWidth / 2, (y - b.minY) * fit + c.penWidth / 2]);
    return drawing(
      done.map((s) => simplify(s, c.penWidth * 0.04)),
      (b.maxX - b.minX) * fit + c.penWidth,
      height + c.penWidth,
    );
  },
};

/** Regeln anwenden und den Weg abfahren; Boden bei y = 0, Wuchs nach oben (negatives y). */
function grow(k: Species, r: () => number, wild: number, lean: number): Shape[] {
  type Token = [symbol: string, born: number];
  let word: Token[] = [...k.start].map((s): Token => [s, 0]);
  for (let i = 1; i <= k.rounds; i++) {
    const next: Token[] = [];
    for (const t of word) {
      const options = k.rules[t[0]];
      if (!options) next.push(t);
      else for (const s of options[Math.floor(r() * options.length)]!) next.push([s, i]);
    }
    if (next.length > 60_000) break;
    word = next;
  }
  const parts: Shape[] = [];
  const stems: Shape[] = [];
  let line: Stroke = [[0, 0]];
  let x = 0;
  let y = 0;
  let a = (lean * Math.PI) / 180;
  let depth = 0;
  const stack: { x: number; y: number; a: number; line: Stroke }[] = [];
  const turn = (k.angle * Math.PI) / 180;
  const jitter = (): number => (r() - 0.5) * wild;
  const flush = (): void => {
    if (line.length > 1) stems.push({ lines: [line.length > 3 ? chaikin(line, 2, false) : line] });
  };
  for (const [s, born] of word) {
    const size = k.shrink ** born;
    if (s === 'F' || s === 'f') {
      const len = size * (s === 'f' ? 0.8 : 1) * (1 + jitter() * 0.6);
      a += jitter() * 0.22 + k.bend * Math.sin(a) + (depth ? 0 : 0.012);
      x += Math.sin(a) * len;
      y -= Math.cos(a) * len;
      line.push([x, y]);
    } else if (s === '+') a += turn * (1 + jitter() * 0.5);
    else if (s === '-') a -= turn * (1 + jitter() * 0.5);
    else if (s === '[') {
      stack.push({ x, y, a, line });
      line = [[x, y]];
      depth++;
    } else if (s === ']') {
      flush();
      ({ x, y, a, line } = stack.pop()!);
      depth--;
    } else if (s === 'L') parts.push(leaf(x, y, a + jitter() * 0.5, size * (k === SPECIES.fern ? 1 : 2.3), k === SPECIES.fern ? 0.2 : 0.21));
    else if (s === 'B' || ((s === 'X' || s === 'Y') && k === SPECIES.branch)) {
      if (k === SPECIES.branch) parts.push(leaf(x, y, a + jitter(), size * 2.3, 0.21));
      else parts.push(flower(x, y, a, 0.42, r));
    }
  }
  flush();
  return [...parts.reverse(), ...stems];
}

/** Blatt in einem Zug: am Rand hinauf, hinunter und die Mittelrippe hinein. */
function leaf(x: number, y: number, a: number, len: number, width: number): Shape {
  const at = (along: number, side: number): Point => [x + Math.sin(a) * along + Math.cos(a) * side, y - Math.cos(a) * along + Math.sin(a) * side];
  const n = 10;
  const edge = (sign: number): Stroke => Array.from({ length: n + 1 }, (_, i) => at((len * i) / n, sign * len * width * Math.sin(Math.PI * (i / n) ** 0.8)));
  const cover: Stroke = [...edge(1), ...edge(-1).reverse().slice(1)];
  return { lines: [[...cover, at(len * 0.62, 0)]], cover };
}

function flower(x: number, y: number, a: number, size: number, r: () => number): Shape {
  const n = 5 + Math.floor(r() * 3);
  const cx = x + Math.sin(a) * size;
  const cy = y - Math.cos(a) * size;
  const rose: Stroke = Array.from({ length: n * 12 + 1 }, (_, i): Point => {
    const t = (i / 12 / n) * 2 * Math.PI;
    const d = size * (0.42 + 0.58 * Math.abs(Math.sin((t * n) / 2)) ** 0.6);
    return [cx + Math.cos(t + a) * d, cy + Math.sin(t + a) * d];
  });
  return { lines: [rose, circle(cx, cy, size * 0.24)], cover: rose };
}
