import { simplify } from '../geometry.ts';
import type { Job } from '../job.ts';
import { linkStrokes } from '../linking.ts';
import { gradientNoise } from '../noise.ts';
import { bool, flag, label, num, number, select, str } from '../params.ts';
import { mulberry32 } from '../rng.ts';
import type { Drawing, Point, Stroke } from '../types.ts';
import { chaikin, drawing, rectangle, seedParam, sizeParams } from './common.ts';
import type { Generator } from './types.ts';

/** Teil eines konvexen Vielecks, auf dem (p - o) · n <= 0 gilt. */
function halfPlane(poly: readonly Point[], ox: number, oy: number, nx: number, ny: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const da = (a[0] - ox) * nx + (a[1] - oy) * ny;
    const db = (b[0] - ox) * nx + (b[1] - oy) * ny;
    if (da <= 0) out.push(a);
    if (da < 0 !== db < 0 && da !== db) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

function areaAndCentre(poly: readonly Point[]): { area: number; c: Point } {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const k = p[0] * q[1] - q[0] * p[1];
    a += k;
    x += (p[0] + q[0]) * k;
    y += (p[1] + q[1]) * k;
  }
  return { area: a / 2, c: a ? [x / 3 / a, y / 3 / a] : (poly[0] ?? [0, 0]) };
}

/** Zellen um die Punkte, auf das Rechteck beschnitten. Nachbarn kommen aus einem Raster, ringweise von innen nach außen. */
export function voronoiCells(points: readonly Point[], w: number, h: number): Point[][] {
  const size = Math.max(0.5, Math.sqrt((w * h) / Math.max(1, points.length)));
  const gw = Math.ceil(w / size);
  const gh = Math.ceil(h / size);
  const grid: number[][] = Array.from({ length: gw * gh }, () => []);
  const cell = (p: Point): [number, number] => [Math.min(gw - 1, Math.max(0, Math.floor(p[0] / size))), Math.min(gh - 1, Math.max(0, Math.floor(p[1] / size)))];
  points.forEach((p, i) => {
    const [cx, cy] = cell(p);
    grid[cy * gw + cx]!.push(i);
  });
  return points.map((p, i) => {
    let poly: Point[] = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    const [cx, cy] = cell(p);
    for (let ring = 0; ring <= Math.max(gw, gh); ring++) {
      const far = Math.max(...poly.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
      if ((ring - 1) * size > 2 * far) break;
      for (let y = Math.max(0, cy - ring); y <= Math.min(gh - 1, cy + ring); y++)
        for (let x = Math.max(0, cx - ring); x <= Math.min(gw - 1, cx + ring); x++) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== ring) continue;
          for (const j of grid[y * gw + x]!) {
            if (j === i) continue;
            const q = points[j]!;
            poly = halfPlane(poly, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, q[0] - p[0], q[1] - p[1]);
            if (poly.length < 3) return [];
          }
        }
    }
    return poly;
  });
}

/** Konvexes Vieleck ringsum um `d` verkleinern. */
function inset(poly: readonly Point[], d: number): Point[] {
  const sign = areaAndCentre(poly).area > 0 ? 1 : -1;
  let out: Point[] = [...poly];
  for (let i = 0; i < poly.length && out.length > 2; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-9) continue;
    const nx = ((b[1] - a[1]) / l) * sign;
    const ny = (-(b[0] - a[0]) / l) * sign;
    out = halfPlane(out, a[0] - nx * d, a[1] - ny * d, nx, ny);
  }
  // Fast gleiche Ecken stören beim Abrunden.
  return out.filter((p, i) => Math.hypot(p[0] - out[(i + 1) % out.length]![0], p[1] - out[(i + 1) % out.length]![1]) > 1e-6);
}

export const voronoi: Generator = {
  id: 'voronoi',
  label: label('Voronoi-Zellen', 'Voronoi cells'),
  hint: label('Zellen wie auf einem Blattflügel, in Giraffenfell oder trockener Erde.', 'Cells as in a dragonfly wing, giraffe skin or dry earth.'),
  category: 'pattern',
  params: [
    ...sizeParams(),
    select(
      'style',
      label('Füllung', 'Fill'),
      [
        ['stones', 'Kiesel', 'Pebbles'],
        ['rings', 'Ringe', 'Rings'],
        ['facets', 'Schraffierte Facetten', 'Hatched facets'],
        ['net', 'Nur Netz', 'Net only'],
      ],
      'rings',
    ),
    number('cells', label('Anzahl Zellen', 'Number of cells'), 5, 600, 5, 110),
    number('even', label('Gleichmäßigkeit', 'Evenness'), 0, 10, 1, 3, '', { hint: label('0 = wild gestreut, 10 = fast wie Waben', '0 = scattered, 10 = almost honeycomb') }),
    number('gradient', label('Größenunterschiede', 'Size variation'), 0, 100, 5, 60, '%'),
    number('gap', label('Fuge', 'Gap'), 0.5, 8, 0.1, 1.6, 'mm', { visibleIf: { key: 'style', in: ['stones', 'rings', 'facets'] } }),
    number('spacing', label('Linienabstand', 'Line spacing'), 0.5, 6, 0.1, 1.5, 'mm', { visibleIf: { key: 'style', in: ['rings', 'facets'] } }),
    bool('frame', label('Rahmen', 'Frame'), false),
    seedParam,
  ],
  presets: [
    { id: 'rings', label: label('Achatscheiben', 'Agate slices'), values: { style: 'rings', cells: 110, even: 3, gradient: 60 } },
    { id: 'stones', label: label('Kieselstrand', 'Pebble beach'), values: { style: 'stones', cells: 260, even: 3, gradient: 85, gap: 1.4, seed: 4 } },
    { id: 'facets', label: label('Facetten', 'Facets'), values: { style: 'facets', cells: 70, even: 2, gradient: 40, gap: 0.9, spacing: 1.3, seed: 6 } },
    { id: 'wing', label: label('Libellenflügel', 'Dragonfly wing'), values: { style: 'net', cells: 380, even: 4, gradient: 90, frame: true, seed: 9 } },
  ],
  *run(v, c): Job<Drawing> {
    const [w, h, seed] = [num(v, 'w'), num(v, 'h'), num(v, 'seed')];
    const style = str(v, 'style');
    const r = mulberry32(seed);
    const cloud = gradientNoise(seed + 5);
    const uneven = num(v, 'gradient') / 100;
    const near = Math.max(w, h) * 0.55;
    const density = (x: number, y: number): number => Math.max(0.04, 1 - uneven + uneven * Math.max(0, Math.min(1, 0.45 + cloud(x / near, y / near) * 1.3)) ** 2.2);
    let points: Point[] = [];
    while (points.length < num(v, 'cells')) {
      const p: Point = [r() * w, r() * h];
      if (r() < density(p[0], p[1])) points.push(p);
    }
    let cells = voronoiCells(points, w, h);
    for (let k = 0; k < num(v, 'even'); k++) {
      yield k / 12;
      points = cells.map((q, i) => (q.length > 2 ? areaAndCentre(q).c : points[i]!));
      cells = voronoiCells(points, w, h);
    }
    const strokes: Stroke[] = [];
    const close = (q: readonly Point[]): Stroke => [...q.map((p): Point => [...p]), [...q[0]!]];
    const round = (q: readonly Point[]): Stroke => simplify(chaikin(close(q), 4, true), c.penWidth * 0.04);
    if (style === 'net') {
      // Jede Kante gehört zwei Zellen, gezeichnet wird sie einmal.
      const seen = new Set<string>();
      const key = (p: Point): string => `${Math.round(p[0] * 200)},${Math.round(p[1] * 200)}`;
      const onEdge = (a: Point, b: Point): boolean => (a[0] === b[0] && (a[0] === 0 || a[0] === w)) || (a[1] === b[1] && (a[1] === 0 || a[1] === h));
      for (const q of cells)
        q.forEach((a, i) => {
          const b = q[(i + 1) % q.length]!;
          const [ka, kb] = [key(a), key(b)];
          const id = ka < kb ? `${ka} ${kb}` : `${kb} ${ka}`;
          if (ka === kb || seen.has(id) || onEdge(a, b)) return;
          seen.add(id);
          strokes.push([a, b]);
        });
      const joined = linkStrokes(strokes, 0.012);
      strokes.length = 0;
      strokes.push(...joined);
    } else {
      const gap = Math.max(c.penWidth * 1.6, num(v, 'gap'));
      const spacing = Math.max(c.penWidth * 1.4, num(v, 'spacing'));
      for (let i = 0; i < cells.length; i++) {
        if ((i & 31) === 0) yield i / cells.length;
        const outer = cells[i]!.length > 2 ? inset(cells[i]!, gap / 2) : [];
        if (outer.length < 3 || Math.abs(areaAndCentre(outer).area) < 12 * c.penWidth * c.penWidth) continue;
        if (style === 'stones') strokes.push(round(outer));
        else if (style === 'rings') {
          // Nach innen etwas weiter werdende Ringe, jeder rutscht ein Stück zur Seite.
          const lean = r() * 2 * Math.PI;
          for (let d = 0, k = 0; k < 60; k++, d += spacing * (1 + k * 0.06)) {
            const ring = inset(outer, d);
            if (ring.length < 3 || Math.abs(areaAndCentre(ring).area) < spacing * spacing * 1.6) break;
            const slip = Math.min(k, 8) * spacing * 0.05;
            strokes.push(round(ring).map(([x, y]) => [x + Math.cos(lean) * slip, y + Math.sin(lean) * slip]));
          }
        } else {
          const a = r() * Math.PI;
          const dense = spacing * (1 + Math.floor(r() * 3) * 0.75);
          strokes.push(zigzag(outer, dense, a));
        }
      }
    }
    if (flag(v, 'frame')) strokes.push(rectangle(0, 0, w, h));
    return drawing(strokes, w, h);
  },
};

/** Umriss und Schraffur eines konvexen Vielecks in einem Zug: am Rand entlang von Linie zu Linie. */
function zigzag(poly: readonly Point[], spacing: number, angle: number): Stroke {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const across = poly.map(([x, y]) => -x * dy + y * dx);
  const [lo, hi] = [Math.min(...across), Math.max(...across)];
  const n = Math.max(1, Math.round((hi - lo) / spacing));
  const out: Stroke = [...poly.map((p): Point => [...p]), [...poly[0]!]];
  // Der Umriss beginnt an der untersten Ecke, dort setzt auch die Schraffur an.
  const first = across.indexOf(lo);
  const loop: Stroke = Array.from({ length: poly.length + 1 }, (_, i): Point => [...poly[(first + i) % poly.length]!]);
  out.splice(0, out.length, ...loop);
  for (let k = 1; k < n; k++) {
    const t = lo + ((hi - lo) * k) / n;
    const hits: { s: number; p: Point }[] = [];
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      const [a, b] = [across[i]! - t, across[j]! - t];
      if (a < 0 === b < 0) continue;
      const u = a / (a - b);
      const p: Point = [poly[i]![0] + (poly[j]![0] - poly[i]![0]) * u, poly[i]![1] + (poly[j]![1] - poly[i]![1]) * u];
      hits.push({ s: p[0] * dx + p[1] * dy, p });
    }
    if (hits.length < 2) continue;
    hits.sort((a, b) => (k % 2 ? a.s - b.s : b.s - a.s));
    out.push(hits[0]!.p, hits[hits.length - 1]!.p);
  }
  return out;
}
