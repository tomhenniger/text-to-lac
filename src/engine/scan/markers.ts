import { EngineError } from '../errors.ts';
import { dist } from '../geometry.ts';
import { applyH, type Homography, homography, leastSquares } from '../imaging/homography.ts';
import type { Field, Rgba } from '../imaging/raster.ts';
import { components, type Mask } from '../centerline/mask.ts';
import type { Point } from '../types.ts';

/** Ein dunkles, gefülltes Viereck im Übersichtsbild. */
interface Blob {
  x: number;
  y: number;
  area: number;
  /** Streuung (xx, xy, yy): beschreibt Größe und Schräglage. */
  cov: [number, number, number];
}

export const luminance = (d: Rgba['data'], i: number): number => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;

/** Verkleinert durch Flächenmittel. Dünne Linien verblassen dabei, die großen Marken bleiben. */
export function overview(img: Rgba, longest: number): { field: Field; scale: number } {
  const step = Math.max(1, Math.round(Math.max(img.w, img.h) / longest));
  const w = Math.floor(img.w / step);
  const h = Math.floor(img.h / step);
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let v = 0; v < step; v++) {
        let i = ((y * step + v) * img.w + x * step) * 4;
        for (let u = 0; u < step; u++, i += 4) s += luminance(img.data, i);
      }
      data[y * w + x] = s / (step * step);
    }
  return { field: { data, w, h }, scale: step };
}

/** Dunkler als die Umgebung: Mittelwert im Fenster über ein Summenbild, damit Schatten nicht stören. */
export function darkMask(f: Field, window: number, ratio: number): Mask {
  const { w, h, data } = f;
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x]!;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + row;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - window);
    const y1 = Math.min(h, y + window + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - window);
      const x1 = Math.min(w, x + window + 1);
      const mean = (sum[y1 * (w + 1) + x1]! - sum[y0 * (w + 1) + x1]! - sum[y1 * (w + 1) + x0]! + sum[y0 * (w + 1) + x0]!) / ((y1 - y0) * (x1 - x0));
      if (data[y * w + x]! < mean * ratio) out[y * w + x] = 1;
    }
  }
  return { data: out, w, h };
}

function squares(f: Field): Blob[] {
  const longest = Math.max(f.w, f.h);
  const mask = darkMask(f, Math.round(longest / 22), 0.7);
  return components(mask)
    .flatMap((c): Blob[] => {
      const area = c.pixels.length;
      const side = Math.sqrt(area) / longest;
      if (side < 0.007 || side > 0.07) return [];
      let x = 0;
      let y = 0;
      for (const p of c.pixels) {
        x += p % f.w;
        y += Math.floor(p / f.w);
      }
      x /= area;
      y /= area;
      const cov: Blob['cov'] = [1 / 12, 0, 1 / 12];
      for (const p of c.pixels) {
        const dx = (p % f.w) - x;
        const dy = Math.floor(p / f.w) - y;
        cov[0] += (dx * dx) / area;
        cov[1] += (dx * dy) / area;
        cov[2] += (dy * dy) / area;
      }
      // Für jedes gefüllte Parallelogramm gilt Fläche = 12·√det(Streuung).
      const solid = area / (12 * Math.sqrt(Math.max(1e-9, cov[0] * cov[2] - cov[1] * cov[1])));
      const mean = (cov[0] + cov[2]) / 2;
      const root = Math.hypot((cov[0] - cov[2]) / 2, cov[1]);
      const ratio = Math.sqrt((mean + root) / Math.max(1e-9, mean - root));
      return solid > 0.86 && solid < 1.08 && ratio < 2 ? [{ x: x + 0.5, y: y + 0.5, area, cov }] : [];
    })
    .sort((a, b) => b.area - a.area)
    .slice(0, 14);
}

const area2 = (a: Point, b: Point, c: Point): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Vergleicht jede Marke mit der Größe und Schräglage, die die Abbildung an ihrer Stelle vorhersagt. */
function mismatch(h: Homography, centres: readonly Point[], half: number, found: readonly Blob[]): number {
  let worst = 0;
  centres.forEach((c, i) => {
    const o = applyH(h, c);
    const u = applyH(h, [c[0] + half, c[1]]);
    const v = applyH(h, [c[0], c[1] + half]);
    const du: Point = [u[0] - o[0], u[1] - o[1]];
    const dv: Point = [v[0] - o[0], v[1] - o[1]];
    const want = [(du[0] ** 2 + dv[0] ** 2) / 3, (du[0] * du[1] + dv[0] * dv[1]) / 3, (du[1] ** 2 + dv[1] ** 2) / 3];
    const got = found[i]!.cov;
    const size = Math.max(want[0]! + want[2]!, got[0] + got[2]);
    worst = Math.max(worst, (Math.abs(want[0]! - got[0]) + 2 * Math.abs(want[1]! - got[1]) + Math.abs(want[2]! - got[2])) / size);
  });
  return worst;
}

export interface Placement {
  /** Blatt-mm → Bildpixel. */
  toImage: Homography;
  error: number;
}

/** Alle Lagen, in denen vier Vierecke zu den Eckmarken passen, die beste zuerst. Drehungen klärt die Seitenkennung. */
export function findPlacements(img: Rgba, pages: readonly { positions: readonly Point[]; size: number }[]): Placement[] {
  const { field, scale } = overview(img, 1500);
  const blobs = squares(field);
  const out: Placement[] = [];
  const n = blobs.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++) {
          const four = [blobs[a]!, blobs[b]!, blobs[c]!, blobs[d]!];
          if (four[0]!.area > four[3]!.area * 4) continue;
          const cx = four.reduce((s, q) => s + q.x, 0) / 4;
          const cy = four.reduce((s, q) => s + q.y, 0) / 4;
          four.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
          const pts = four.map((q): Point => [q.x, q.y]);
          if (pts.some((p, i) => area2(p, pts[(i + 1) % 4]!, pts[(i + 2) % 4]!) <= 0)) continue;
          for (const page of pages) {
            const centres = page.positions.map(([x, y]): Point => [x + page.size / 2, y + page.size / 2]);
            for (let turn = 0; turn < 4; turn++) {
              const order = centres.map((_, i) => four[(i + turn) % 4]!);
              const h = homography(centres, order.map((q) => [q.x, q.y]));
              if (!h) continue;
              const error = mismatch(h, centres, page.size / 2, order);
              if (error < 0.45) out.push({ toImage: h.map((v, i) => (i < 6 ? v * scale : v)) as unknown as Homography, error });
            }
          }
        }
  if (!out.length) throw missingCorner(blobs, field, pages);
  return out.sort((a, b) => a.error - b.error).slice(0, 12);
}

/** Drei Marken im rechten Winkel verraten, welche vierte fehlt. */
function missingCorner(blobs: readonly Blob[], f: Field, pages: readonly { positions: readonly Point[]; size: number }[]): EngineError {
  /** Abstände der Marken in Kantenlängen, kurze Seite zuerst. */
  const shapes = pages.map(({ positions: [a, b, , d], size }) => [dist(a!, b!) / size, dist(a!, d!) / size].sort((x, y) => x - y) as [number, number]);
  let best: { p: Point; centre: Point; score: number } | null = null;
  for (let i = 0; i < blobs.length; i++)
    for (let j = 0; j < blobs.length; j++)
      for (let k = j + 1; k < blobs.length; k++) {
        if (i === j || i === k) continue;
        const [o, a, b] = [blobs[i]!, blobs[j]!, blobs[k]!];
        const areas = [o.area, a.area, b.area];
        if (Math.max(...areas) > Math.min(...areas) * 2.2) continue;
        const u: Point = [a.x - o.x, a.y - o.y];
        const v: Point = [b.x - o.x, b.y - o.y];
        const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
        const cos = Math.abs(u[0] * v[0] + u[1] * v[1]) / (lu * lv);
        const side = Math.sqrt((o.area + a.area + b.area) / 3);
        const fit = Math.min(...shapes.map(([s, l]) => Math.abs(Math.min(lu, lv) / side - s) / s + Math.abs(Math.max(lu, lv) / side - l) / l));
        const score = cos + fit;
        if (cos < 0.35 && fit < 0.6 && (!best || score < best.score)) best = { p: [a.x + b.x - o.x, a.y + b.y - o.y], centre: [(a.x + b.x) / 2, (a.y + b.y) / 2], score };
      }
  if (best) {
    const right = best.p[0] > best.centre[0];
    const low = best.p[1] > best.centre[1];
    return new EngineError('scan-corner-missing', {
      de: `Die Ecke ${low ? 'unten' : 'oben'} ${right ? 'rechts' : 'links'} fehlt im Bild. Fotografiere das ganze Blatt mit allen vier schwarzen Quadraten.`,
      en: `The ${low ? 'bottom' : 'top'} ${right ? 'right' : 'left'} corner is missing. Photograph the whole sheet with all four black squares.`,
    });
  }
  let dark = 0;
  for (const v of f.data) dark += v;
  return dark / f.data.length < 45
    ? new EngineError('scan-too-dark', { de: 'Das Bild ist zu dunkel.', en: 'The image is too dark.' })
    : new EngineError('scan-no-markers', {
        de: 'Die vier schwarzen Eckquadrate sind nicht zu finden. Ist das eine ausgefüllte Vorlage, und ist das ganze Blatt im Bild?',
        en: 'The four black corner squares were not found. Is this a filled-in template, and is the whole sheet in the picture?',
      });
}

export interface Alignment {
  toImage: Homography;
  /** Breite des Übergangs Schwarz–Weiß an den Marken in mm: das Maß für Unschärfe. */
  blurMm: number;
  pxPerMm: number;
}

export function sampleLuma(img: Rgba, x: number, y: number): number {
  const fx = Math.max(0, Math.min(img.w - 1.001, x - 0.5));
  const fy = Math.max(0, Math.min(img.h - 1.001, y - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const i = (y0 * img.w + x0) * 4;
  const u = fx - x0;
  const v = fy - y0;
  const r = img.w * 4;
  const d = img.data;
  return (luminance(d, i) * (1 - u) + luminance(d, i + 4) * u) * (1 - v) + (luminance(d, i + r) * (1 - u) + luminance(d, i + r + 4) * u) * v;
}

const median = (v: number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1]!;

/** Legt an jede Kante jeder Marke eine Gerade und rechnet die Abbildung aus den 16 Schnittpunkten neu. */
export function refine(img: Rgba, start: Homography, page: { positions: readonly Point[]; size: number }): Alignment | null {
  let h = start;
  const widths: number[] = [];
  const s = page.size;
  const corners: [Point, Point, Point, Point] = [[0, 0], [s, 0], [s, s], [0, s]];
  for (let round = 0; round < 3; round++) {
    const from: Point[] = [];
    const to: Point[] = [];
    widths.length = 0;
    for (const [mx, my] of page.positions) {
      const lines = corners.map((c, e) => {
        const d = corners[(e + 1) % 4]!;
        const along: Point = [(d[0] - c[0]) / s, (d[1] - c[1]) / s];
        const out: Point = [along[1], -along[0]];
        const hits: Point[] = [];
        for (let k = 0; k < 15; k++) {
          const t = s * (0.18 + (0.64 * k) / 14);
          const at = (q: number): Point => applyH(h, [mx + c[0] + along[0] * t + out[0] * q, my + c[1] + along[1] * t + out[1] * q]);
          const profile: number[] = [];
          const reach = round ? 0.9 : 1.6;
          const N = 48;
          for (let i = 0; i <= N; i++) profile.push(sampleLuma(img, ...at(-reach + (2 * reach * i) / N)));
          const dark = median(profile.slice(0, 9));
          const light = median(profile.slice(-9));
          if (light - dark < 25) continue;
          const cross = (level: number): number => {
            for (let i = 1; i <= N; i++) if (profile[i]! >= level && profile[i - 1]! < level) return -reach + (2 * reach * (i - 1 + (level - profile[i - 1]!) / (profile[i]! - profile[i - 1]!))) / N;
            return NaN;
          };
          const mid = cross((dark + light) / 2);
          if (!Number.isFinite(mid)) continue;
          hits.push(at(mid));
          const [lo, hi] = [cross(dark + (light - dark) * 0.2), cross(dark + (light - dark) * 0.8)];
          if (Number.isFinite(lo) && Number.isFinite(hi)) widths.push(Math.abs(hi - lo));
        }
        return fitLine(hits);
      });
      corners.forEach((c, i) => {
        const p = intersect(lines[(i + 3) % 4]!, lines[i]!);
        if (!p) return;
        from.push([mx + c[0], my + c[1]]);
        to.push(p);
      });
    }
    if (from.length < 12) return null;
    const next = homography(from, to);
    if (!next) return null;
    h = next;
  }
  const c = page.positions.map((p) => applyH(h, p));
  const w = page.positions[1]![0] - page.positions[0]![0];
  const v = page.positions[3]![1] - page.positions[0]![1];
  const pxPerMm = Math.min(dist(c[0]!, c[1]!) / w, dist(c[3]!, c[2]!) / w, dist(c[0]!, c[3]!) / v, dist(c[1]!, c[2]!) / v);
  return { toImage: h, blurMm: widths.length ? median(widths) : 9, pxPerMm };
}

export type Line = [px: number, py: number, dx: number, dy: number];

/** Ausgleichsgerade, zweimal ohne Ausreißer nachgerechnet. */
export function fitLine(input: Point[]): Line | null {
  let pts = input;
  for (let round = 0; ; round++) {
    if (pts.length < 5) return null;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    let xx = 0;
    let xy = 0;
    let yy = 0;
    for (const [x, y] of pts) {
      xx += (x - cx) ** 2;
      xy += (x - cx) * (y - cy);
      yy += (y - cy) ** 2;
    }
    const a = 0.5 * Math.atan2(2 * xy, xx - yy);
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    if (round === 2) return [cx, cy, dx, dy];
    const off = pts.map(([x, y]) => Math.abs((x - cx) * dy - (y - cy) * dx));
    const limit = Math.max(0.25, median(off) * 3);
    pts = pts.filter((_, i) => off[i]! <= limit);
  }
}

export function intersect(a: Line | null, b: Line | null): Point | null {
  if (!a || !b) return null;
  const det = a[2] * b[3] - a[3] * b[2];
  if (Math.abs(det) < 0.2) return null;
  const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / det;
  return [a[0] + a[2] * t, a[1] + a[3] * t];
}

/** Polynom dritten Grades über das Blatt; zieht gewölbtes Papier glatt. */
export function fitSurface(samples: readonly { x: number; y: number; v: number }[], w: number, h: number): (x: number, y: number) => number {
  const basis = (x: number, y: number): number[] => {
    const u = (2 * x) / w - 1;
    const v = (2 * y) / h - 1;
    return [1, u, v, u * u, u * v, v * v, u * u * u, u * u * v, u * v * v, v * v * v];
  };
  let used = [...samples];
  let c: number[] | null = null;
  for (let round = 0; round < 4 && used.length >= 24; round++) {
    c = leastSquares(used.map((s) => basis(s.x, s.y)), used.map((s) => s.v));
    if (!c) break;
    const k = c;
    const at = (s: { x: number; y: number }): number => basis(s.x, s.y).reduce((a, b, i) => a + b * k[i]!, 0);
    const limit = Math.max(0.04, 3 * median(used.map((s) => Math.abs(s.v - at(s)))));
    used = used.filter((s) => Math.abs(s.v - at(s)) <= limit);
  }
  if (!c) return () => 0;
  const k = c;
  return (x, y) => basis(x, y).reduce((a, b, i) => a + b * k[i]!, 0);
}
