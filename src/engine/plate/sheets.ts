import { components, type Mask } from '../centerline/mask.ts';
import { median } from '../font/style.ts';
import { dist } from '../geometry.ts';
import { blankRgba, type Field, type Rgba } from '../imaging/raster.ts';
import { PAPERS } from '../papers.ts';
import { dilate } from '../scan/cell.ts';
import { fitLine, intersect } from '../scan/markers.ts';
import { hullQuad, type Quad } from '../trace/sheet.ts';
import type { Point } from '../types.ts';
import { type Fit, imager, type Lens } from './lens.ts';
import { LABELS, PLATE } from './mat.ts';

export interface SheetPose {
  /** Kennung aus `PAPERS`, `custom` für eigene Maße. */
  preset: string;
  w: number;
  h: number;
  /** Obere linke Blattecke in Matten-mm und Drehung im Uhrzeigersinn um sie, −180° bis 180°. */
  matX: number;
  matY: number;
  rotation: number;
}
export type SheetDoubt = 'outline' | 'edge' | 'accuracy';
export interface FoundSheet {
  pose: SheetPose;
  /** Gemessene Ecken in Matten-mm, oben links zuerst. */
  corners: Quad;
  /** Voraussichtliche Abweichung in mm. */
  error: number;
  doubts: SheetDoubt[];
}

/** Formate, auf die ein gemessenes Blatt einrastet; dieselben Kennungen wie im Dokument, dazu gängige Karten und Umschläge. */
const SIZES: readonly { id: string; w: number; h: number }[] = [
  ...PAPERS.filter((p) => p.id !== 'none' && p.w <= 300),
  { id: 'custom', w: 105, h: 148 },
  { id: 'custom', w: 220, h: 110 },
  { id: 'custom', w: 162, h: 114 },
  { id: 'custom', w: 229, h: 162 },
  { id: 'custom', w: 241.3, h: 104.8 },
  { id: 'custom', w: 152.4, h: 101.6 },
  { id: 'custom', w: 177.8, h: 127 },
];
const SNAP = 1.8;

/** Blatt aus vier Ecken in Matten-mm, gemessen oder von Hand gezogen; die erste ist seine obere linke. */
export function poseFrom(q: Quad): { pose: SheetPose; misfit: number } {
  const c = q.reduce((s, p): Point => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0] as Point);
  const ex: Point = [(q[1][0] - q[0][0] + q[2][0] - q[3][0]) / 2, (q[1][1] - q[0][1] + q[2][1] - q[3][1]) / 2];
  const ey: Point = [(q[3][0] - q[0][0] + q[2][0] - q[1][0]) / 2, (q[3][1] - q[0][1] + q[2][1] - q[1][1]) / 2];
  // Lange Seiten sagen mehr über die Drehung als kurze.
  const [w0, h0] = [Math.hypot(...ex), Math.hypot(...ey)];
  const a = Math.atan2(ex[1] * w0 - ey[0] * h0, ex[0] * w0 + ey[1] * h0);
  const near = (x: number, y: number): boolean => Math.abs(x - w0) < SNAP && Math.abs(y - h0) < SNAP;
  const known = SIZES.find((s) => near(s.w, s.h)) ?? SIZES.find((s) => near(s.h, s.w));
  const flip = known !== undefined && !near(known.w, known.h);
  const [w, h] = known ? (flip ? [known.h, known.w] : [known.w, known.h]) : [Math.round(w0 * 10) / 10, Math.round(h0 * 10) / 10];
  const at = (u: number, v: number): Point => [c[0] + u * Math.cos(a) - v * Math.sin(a), c[1] + u * Math.sin(a) + v * Math.cos(a)];
  const ideal = [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)];
  const misfit = Math.max(...ideal.map((p, i) => dist(p, q[i]!)));
  const preset = SIZES.find((s) => s.id !== 'custom' && s.w === w && s.h === h)?.id ?? 'custom';
  return { misfit, pose: { preset, w, h, matX: ideal[0]![0], matY: ideal[0]![1], rotation: (a * 180) / Math.PI } };
}

/** Dieselben Ecken, ab der `by`-ten gezählt. */
export const turnQuad = (q: Quad, by: number): Quad => q.map((_, i) => q[(((by + i) % 4) + 4) % 4]!) as Quad;

/** Punkt auf dem Blatt (mm ab seiner oberen linken Ecke) → Matten-mm. */
export function sheetToMat(s: SheetPose): (p: Point) => Point {
  const a = (s.rotation * Math.PI) / 180;
  const [c, d] = [Math.cos(a), Math.sin(a)];
  return ([x, y]) => [s.matX + x * c - y * d, s.matY + x * d + y * c];
}

/** Entzerrter Ausschnitt des Fotos: `at` bildet Pixelmitten des Ergebnisses auf Matten-mm ab. */
export function flatten(img: Rgba, lens: Lens, w: number, h: number, at: (x: number, y: number) => Point): Rgba {
  const out = blankRgba(w, h);
  const toImage = imager(lens);
  // Die Linse ist glatt: alle 8 Pixel genau, dazwischen linear.
  const G = 8;
  const gw = Math.ceil(w / G) + 1;
  const gh = Math.ceil(h / G) + 1;
  const gx = new Float64Array(gw * gh);
  const gy = new Float64Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const p = toImage(at(i * G + 0.5, j * G + 0.5));
      gx[j * gw + i] = p[0];
      gy[j * gw + i] = p[1];
    }
  const d = img.data;
  const row = img.w * 4;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = Math.floor(y / G) * gw + Math.floor(x / G);
      const [a, b] = [(x % G) / G, (y % G) / G];
      const mix = (g: Float64Array): number => (g[k]! * (1 - a) + g[k + 1]! * a) * (1 - b) + (g[k + gw]! * (1 - a) + g[k + gw + 1]! * a) * b;
      const u = mix(gx) - 0.5;
      const v = mix(gy) - 0.5;
      const o = (y * w + x) * 4;
      if (!(u >= 0 && v >= 0 && u < img.w - 1 && v < img.h - 1)) {
        out.data.set([0, 0, 0], o);
        continue;
      }
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const i = y0 * row + x0 * 4;
      const [s, t] = [u - x0, v - y0];
      for (let c = 0; c < 3; c++) out.data[o + c] = (d[i + c]! * (1 - s) + d[i + 4 + c]! * s) * (1 - t) + (d[i + row + c]! * (1 - s) + d[i + row + 4 + c]! * s) * t;
    }
  return out;
}

const SCALE = 3;
/** So schmal darf ein Blatt höchstens sein; Zielscheiben und Schriftfelder der Matte sind kleiner. */
const MIN_SIDE = 25;

/** Sucht alles, was auf der dunklen Matte liegt und viereckig ist. */
export function findSheets(img: Rgba, fit: Fit): FoundSheet[] {
  const w = Math.round((PLATE.maxX - PLATE.minX) * SCALE);
  const h = Math.round((PLATE.maxY - PLATE.minY) * SCALE);
  const flat = flatten(img, fit.lens, w, h, (x, y) => [PLATE.minX + x / SCALE, PLATE.minY + y / SCALE]);
  const mat = [0, 1, 2].map((c) => quantileOf(flat, c, 0.06));
  /** Abstand zur Mattenfarbe: der Kanal, der am weitesten abweicht, damit auch farbiges Papier auffällt. */
  const lift: Field = { w, h, data: new Float32Array(w * h) };
  for (let i = 0; i < w * h; i++) lift.data[i] = Math.max(...[0, 1, 2].map((c) => flat.data[i * 4 + c]! - mat[c]!));
  const out: FoundSheet[] = [];
  const taken = new Uint8Array(w * h);
  const blobs = (level: number): { pixels: ArrayLike<number>; quad: Quad }[] =>
    components(open({ w, h, data: lift.data.map((v, i) => (v > level && !taken[i] ? 1 : 0)) }, Math.round(SCALE * 1.4)), 1, 4).flatMap((c) => {
      if (Math.min(c.maxX - c.minX, c.maxY - c.minY) < MIN_SIDE * SCALE) return [];
      const quad = hullQuad(Array.from(c.pixels, (p): Point => [p % w, Math.floor(p / w)])).map(([x, y]): Point => [PLATE.minX + (x + 0.5) / SCALE, PLATE.minY + (y + 0.5) / SCALE]) as Quad;
      return Math.min(...quad.map((p, i) => dist(p, quad[(i + 1) % 4]!))) < MIN_SIDE ? [] : [{ pixels: c.pixels, quad }];
    });
  // Erst helles Papier, dann dunkleres: Spiegelungen auf der Folie sollen nicht an weißes Papier anwachsen.
  for (const level of [90, 55, 34])
    for (const { quad } of blobs(level)) {
      const found = measure(img, fit, quad, level);
      if (!found || !clean(lift, found.corners)) continue;
      mark(taken, w, h, found.corners);
      out.push(found);
    }
  // Was scharf begrenzt ist und trotzdem kein Rechteck ergibt, soll niemand für leere Matte halten.
  for (const { pixels, quad } of blobs(55)) if (sharp(lift, pixels)) out.push({ corners: quad, pose: poseFrom(quad).pose, error: 5, doubts: ['outline'] });
  return out.sort((a, b) => b.pose.w * b.pose.h - a.pose.w * a.pose.h);
}

const quantileOf = (img: Rgba, c: number, q: number): number => {
  const v: number[] = [];
  for (let i = c; i < img.data.length; i += 4 * 37) v.push(img.data[i]!);
  return v.sort((a, b) => a - b)[Math.floor(v.length * q)]!;
};

function open(f: Field, r: number): Mask {
  const light = dilate({ ...f, data: f.data.map((v) => 1 - v) }, r);
  const back = dilate({ ...f, data: light.map((v) => 1 - v) }, r);
  return { w: f.w, h: f.h, data: Uint8Array.from(back, (v) => (v > 0.5 ? 1 : 0)) };
}

/** Papier hat einen harten Rand, eine Spiegelung läuft aus. */
function sharp(lift: Field, pixels: ArrayLike<number>): boolean {
  const own = new Set(Array.from(pixels));
  const level = median(Array.from(pixels).filter((_, i) => i % 29 === 0).map((p) => lift.data[p]!)) * 0.4;
  let rim = 0;
  let hard = 0;
  for (const p of own) {
    if (own.has(p - 1) && own.has(p + 1) && own.has(p - lift.w) && own.has(p + lift.w)) continue;
    rim++;
    const near = [-3, 3, -3 * lift.w, 3 * lift.w].map((d) => lift.data[p + d] ?? 0);
    if (Math.max(...near) - Math.min(...near) > level) hard++;
  }
  return hard > rim * 0.6;
}

/** Ist das Viereck wirklich ein einzelnes Blatt? Innen bis an den Rand Papier, dicht daneben Matte. */
function clean(lift: Field, q: Quad): boolean {
  const c: Point = [q.reduce((s, p) => s + p[0] / 4, 0), q.reduce((s, p) => s + p[1] / 4, 0)];
  const at = (p: Point): number => {
    const x = Math.floor((p[0] - PLATE.minX) * SCALE);
    const y = Math.floor((p[1] - PLATE.minY) * SCALE);
    return x >= 0 && y >= 0 && x < lift.w && y < lift.h ? lift.data[y * lift.w + x]! : 0;
  };
  const rim = q.map((a, i) => {
    const b = q[(i + 1) % 4]!;
    const len = dist(a, b);
    const out: Point = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
    const sign = (c[0] - a[0]) * out[0] + (c[1] - a[1]) * out[1] > 0 ? -1 : 1;
    const row = (d: number): number[] => Array.from({ length: 60 }, (_, k): Point => {
      const t = 0.03 + (0.94 * k) / 59;
      return [a[0] + (b[0] - a[0]) * t + out[0] * sign * d, a[1] + (b[1] - a[1]) * t + out[1] * sign * d];
      // Die hellen Schriftfelder der Matte sagen nichts darüber, ob das Blatt hier endet.
    }).filter((p) => d < 0 || !LABELS.some((l) => p[0] > l.minX - 2 && p[0] < l.maxX + 2 && p[1] > l.minY - 1 && p[1] < l.maxY + 1)).map(at);
    return { inner: row(-2.5), outer: row(2.5) };
  });
  const level = median(rim.flatMap((r) => r.inner)) * 0.36;
  const share = (v: number[]): number => v.filter((x) => x > level).length / Math.max(1, v.length);
  return rim.every((r) => share(r.inner) > 0.85 && share(r.outer) < 0.45);
}

function mark(taken: Uint8Array, w: number, h: number, q: Quad): void {
  const inside = (p: Point): boolean => q.every((a, i) => {
    const b = q[(i + 1) % 4]!;
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > -2.5 * dist(a, b);
  });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside([PLATE.minX + (x + 0.5) / SCALE, PLATE.minY + (y + 0.5) / SCALE])) taken[y * w + x] = 1;
}

/** Ausgleichsgeraden an den vier Kanten und ihre Schnittpunkte. */
function trace(img: Rgba, fit: Fit, rough: Quad, level: number): { q: Quad; noise: number } | null {
  const at = imager(fit.lens);
  const shade = shader(img, at);
  const noise: number[] = [];
  const lines = rough.map((a, i) => {
    const b = rough[(i + 1) % 4]!;
    const len = dist(a, b);
    const along: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const outward: Point = [along[1], -along[0]];
    const hits: Point[] = [];
    const K = Math.max(24, Math.round(len / 4));
    for (let k = 0; k < K; k++) {
      const t = len * (0.05 + (0.9 * (k + 0.5)) / K);
      const place = (d: number): Point => [a[0] + along[0] * t + outward[0] * d, a[1] + along[1] * t + outward[1] * d];
      const N = 60;
      const reach = 4;
      const colours = Array.from({ length: N + 1 }, (_, j) => shade(place(-reach + (2 * reach * j) / N)));
      const [inner, outer] = [colours.slice(0, 20), colours.slice(-20)].map((list) => [0, 1, 2].map((c) => median(list.map((v) => v[c]!)))) as [number[], number[]];
      // Entlang der Farbachse zwischen Papier und Untergrund gemessen, zählt jeder Farbton gleich.
      const axis = inner.map((v, c) => v - outer[c]!);
      const size = Math.hypot(...axis);
      if (size < Math.min(25, level * 0.6)) continue;
      const v = colours.map((q) => q.reduce((s, x, c) => s + (x - outer[c]!) * axis[c]!, 0) / size ** 2);
      // Von innen nach außen: Dahinter können helle Kreuze der Matte liegen.
      for (let j = 1; j < N - 2; j++)
        if (v[j]! < 0.5 && v[j - 1]! >= 0.5 && v[j + 2]! < 0.5) {
          hits.push(place(-reach + (2 * reach * (j - (0.5 - v[j]!) / (v[j - 1]! - v[j]!))) / N));
          break;
        }
    }
    if (hits.length < 10) return null;
    const line = fitLine(hits);
    if (line) noise.push(median(hits.map(([x, y]) => Math.abs((x - line[0]) * line[3] - (y - line[1]) * line[2]))));
    return line;
  });
  const corners = lines.map((l, i) => intersect(lines[(i + 3) % 4]!, l));
  if (corners.some((p) => !p)) return null;
  return { q: corners as Quad, noise: Math.max(...noise) };
}

/** Legt an jede Blattkante eine Gerade, im Foto selbst gemessen, nicht im verkleinerten Bild. */
export function measure(img: Rgba, fit: Fit, rough: Quad, level = 40): FoundSheet | null {
  // Etwas Helles neben dem Blatt zieht die grobe Ecke weg; vom ersten Ergebnis aus passt der Suchbereich.
  const near = trace(img, fit, rough, level);
  const { q: found, noise } = (near && trace(img, fit, near.q, level)) ?? { q: null, noise: 0 };
  if (!found) return null;
  let q = found;

  // Oben links ist die Ecke, von der aus das Blatt am wenigsten gedreht liegt.
  const lean = (k: number): number => Math.abs(Math.atan2(q[(k + 1) % 4]![1] - q[k]![1], q[(k + 1) % 4]![0] - q[k]![0]));
  const first = [0, 1, 2, 3].reduce((m, k) => (lean(k) < lean(m) ? k : m), 0);
  q = turnQuad(q, first);
  const { pose, misfit } = poseFrom(q);
  const camera = Math.max(...q.map((p) => fit.errorAt(p)));
  const error = Math.hypot(camera * 1.5, misfit * 0.7, noise * 1.5, 0.15);
  const doubts: SheetDoubt[] = [];
  if (misfit > 2) doubts.push('outline');
  if (q.some(([x, y]) => x < PLATE.minX + 2 || x > PLATE.maxX - 2 || y < PLATE.minY + 2 || y > PLATE.maxY - 2)) doubts.push('edge');
  if (error > 1.3) doubts.push('accuracy');
  return { pose, corners: q, error: Math.round(error * 10) / 10, doubts };
}

function shader(img: Rgba, at: (p: Point) => Point): (p: Point) => [number, number, number] {
  return (p) => {
    const [x, y] = at(p);
    const u = Math.max(0, Math.min(img.w - 1.001, x - 0.5));
    const v = Math.max(0, Math.min(img.h - 1.001, y - 0.5));
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const i = (y0 * img.w + x0) * 4;
    const r = img.w * 4;
    const [a, b] = [u - x0, v - y0];
    const d = img.data;
    const c = (k: number): number => (d[i + k]! * (1 - a) + d[i + 4 + k]! * a) * (1 - b) + (d[i + r + k]! * (1 - a) + d[i + r + 4 + k]! * a) * b;
    return [c(0), c(1), c(2)];
  };
}
