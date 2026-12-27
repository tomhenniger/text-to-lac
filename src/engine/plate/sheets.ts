import { type Component, components, type Mask } from '../centerline/mask.ts';
import { median } from '../font/style.ts';
import { type Box, dist } from '../geometry.ts';
import { blankRgba, type Field, type Rgba } from '../imaging/raster.ts';
import { PAPERS } from '../papers.ts';
import { fitLine, intersect } from '../scan/markers.ts';
import { hullQuad, type Quad } from '../trace/sheet.ts';
import type { Point } from '../types.ts';
import { type Fit, imager, type Lens } from './lens.ts';
import { ARROWS, CHECKER, GRID, LABELS, PLATE, STICKERS } from './mat.ts';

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

const SCALE = 2;
/** So schmal darf ein Blatt höchstens sein; Passmarken und Schriftfelder der Matte sind kleiner. */
const MIN_SIDE = 25;
/** So weit sucht die Erkennung über die Platte hinaus nach dem Ende eines Blatts. */
const MARGIN = 70;
const AREA: Readonly<Box> = { minX: PLATE.minX - MARGIN, minY: PLATE.minY - MARGIN, maxX: PLATE.maxX + MARGIN, maxY: PLATE.maxY + MARGIN };
const EDGE: Quad = [[PLATE.minX, PLATE.minY], [PLATE.maxX, PLATE.minY], [PLATE.maxX, PLATE.maxY], [PLATE.minX, PLATE.maxY]];
const within = (b: Box, [x, y]: Point): boolean => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY;
/** Heller Aufdruck am Rand der Platte; er soll nicht an ein Blatt anwachsen, das ihn berührt. */
const PRINTED: readonly Box[] = [...LABELS.flatMap((l) => [l.name, ...l.stripes]), ...STICKERS, ...ARROWS, CHECKER];

/** Sucht alles Viereckige auf der Matte. `marks` sind die Kreuze, die zu sehen sind: Wo eins liegt, liegt kein Papier. */
export function findSheets(img: Rgba, fit: Fit, marks: readonly Point[], known: boolean): FoundSheet[] {
  const w = Math.round((AREA.maxX - AREA.minX) * SCALE);
  const h = Math.round((AREA.maxY - AREA.minY) * SCALE);
  const place = (i: number): Point => [AREA.minX + ((i % w) + 0.5) / SCALE, AREA.minY + (Math.floor(i / w) + 0.5) / SCALE];
  const flat = flatten(img, fit.lens, w, h, (x, y) => [AREA.minX + x / SCALE, AREA.minY + y / SCALE]);
  const plate = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) plate[i] = +within(PLATE, place(i));
  for (const b of PRINTED)
    for (let y = b.minY - 1; y < b.maxY + 1; y += 1 / SCALE) for (let x = b.minX - 1; x < b.maxX + 1; x += 1 / SCALE) plate[Math.floor((y - AREA.minY) * SCALE) * w + Math.floor((x - AREA.minX) * SCALE)] = 2;
  const mat = [0, 1, 2].map((c) => quantileOf(flat, plate, c, 0.06));
  /** Abstand zur Mattenfarbe: der Kanal, der am weitesten abweicht, damit auch farbiges Papier auffällt. */
  const lift: Field = { w, h, data: new Float32Array(w * h) };
  for (let i = 0; i < w * h; i++) lift.data[i] = Math.max(flat.data[i * 4]! - mat[0]!, flat.data[i * 4 + 1]! - mat[1]!, flat.data[i * 4 + 2]! - mat[2]!);
  // Was außerhalb des Bilds liegt, gilt nicht als verdeckt.
  const at = imager(fit.lens);
  const shown = [...marks];
  for (let i = 0; i <= GRID.count; i++)
    for (let j = 0; j <= GRID.count; j++) {
      const node: Point = [i * GRID.pitch, j * GRID.pitch];
      const [x, y] = at(node);
      if (x < 8 || y < 8 || x > img.w - 8 || y > img.h - 8) shown.push(node);
    }
  const out: FoundSheet[] = [];
  const taken = new Uint8Array(w * h);
  const select = (level: number, beyond: boolean): Mask => {
    const data = new Uint8Array(w * h);
    for (let i = 0; i < data.length; i++) if (lift.data[i]! > level && !taken[i] && (plate[i] === 1 || (beyond && !plate[i]))) data[i] = 1;
    return { w, h, data };
  };
  const blobs = (mask: Mask): { pixels: ArrayLike<number>; quad: Quad; upright: Quad }[] =>
    components(open(mask, Math.round(SCALE * 1.4)), 1, 4).flatMap((c) => {
      if (Math.min(c.maxX - c.minX, c.maxY - c.minY) < MIN_SIDE * SCALE) return [];
      const edge = rim(c, w).map(place);
      const quad = hullQuad(edge);
      return Math.min(...quad.map((p, i) => dist(p, quad[(i + 1) % 4]!))) < MIN_SIDE || !within(PLATE, centreOf(quad)) ? [] : [{ pixels: c.pixels, quad, upright: rectangle(edge) }];
    });
  const bare = (q: Quad): boolean => {
    const covered = (p: Point): boolean => depth(q, p) > 3;
    let nodes = 0;
    for (let i = 0; i <= GRID.count; i++) for (let j = 0; j <= GRID.count; j++) nodes += +covered([i * GRID.pitch, j * GRID.pitch]);
    const seen = marks.filter(covered).length;
    return seen > 1 && seen > nodes * 0.2;
  };
  // Erst helles Papier, dann dunkleres: Spiegelungen auf der Folie sollen nicht an weißes Papier anwachsen.
  const top = quantileOf({ ...flat, data: lift.data }, plate, 0, 0.97, 1);
  const levels = [...new Set([top * 0.8, top * 0.65, 90, 55, 34])].filter((v) => v >= 34).sort((a, b) => b - a);
  const search = (mask: (beyond: boolean) => Mask, level: number): void => {
    let wide: Quad[] | null = null;
    for (const { quad, upright } of blobs(mask(false))) {
      if (bare(quad)) continue;
      // Reicht es bis an den Rand der Platte, geht das Blatt dahinter vielleicht weiter.
      const cut = quad.some((p) => depth(EDGE, p) < 3);
      if (cut) wide ??= blobs(mask(true)).flatMap((b) => [b.quad, b.upright]);
      const tries = [quad, upright, ...(cut ? wide!.filter((q) => depth(q, centreOf(quad)) > 0) : [])];
      let found: FoundSheet | null = null;
      for (const q of tries) found ??= measure(img, fit, q, level, true);
      if (cut) found ??= overhanging(img, fit, quad);
      if (!found || bare(found.corners) || !within(PLATE, centreOf(found.corners))) continue;
      mark(taken, w, h, found.corners);
      // Was ganz auf einem sicheren Blatt liegt, gehört dazu.
      const inside = (a: FoundSheet, b: FoundSheet): boolean => !b.doubts.length && a.corners.every((p) => depth(b.corners, p) > -1);
      if (out.some((s) => inside(found, s))) continue;
      out.splice(0, out.length, ...out.filter((s) => !inside(s, found)), found);
    }
  };
  for (const level of levels) search((beyond) => select(level, beyond), level);
  // Farbiges Papier ist unter heller Folie nicht heller als die Matte. Wo Kreuze fehlen, liegt etwas: Seine Farbe zeigt, wie weit.
  for (const nodes of gaps(shown, out)) {
    const own = [0, 1, 2].map((c) => median(nodes.map(([x, y]) => flat.data[(Math.floor((y - AREA.minY) * SCALE) * w + Math.floor((x - AREA.minX) * SCALE)) * 4 + c]!)));
    search((beyond) => alike(flat, own, (i) => !taken[i] && (plate[i] === 1 || (beyond && !plate[i]))), 40);
  }
  // Was scharf begrenzt ist und trotzdem kein Rechteck ergibt, soll niemand für leere Matte halten.
  for (const { pixels, quad } of blobs(select(55, false))) if (!bare(quad) && sharp(lift, pixels)) out.push({ corners: quad, pose: poseFrom(quad).pose, error: 5, doubts: [cutOff(img, fit.lens, quad) ? 'edge' : 'outline'] });
  // Fehlen anderswo viele Kreuze, liegt dort etwas, das nicht zu vermessen war. Das soll niemand übersehen.
  if (known)
    for (const nodes of gaps(shown, out)) {
      const quad = rectangle(nodes);
      if (nodes.length < 9 || Math.min(dist(quad[0], quad[1]), dist(quad[1], quad[2])) < GRID.pitch * 1.5) continue;
      out.push({ corners: quad, pose: poseFrom(quad).pose, error: 15, doubts: ['outline'] });
    }
  return out.sort((a, b) => b.pose.w * b.pose.h - a.pose.w * a.pose.h);
}

/** Zusammenhängende Plätze, an denen ein Kreuz sein müsste, aber weder zu sehen ist noch unter einem gefundenen Blatt liegt. */
function gaps(shown: readonly Point[], sheets: readonly FoundSheet[]): Point[][] {
  const n = GRID.count + 3;
  const mask: Mask = { w: n, h: n, data: new Uint8Array(n * n) };
  const at = (k: number): Point => [((k % n) - 1) * GRID.pitch, (Math.floor(k / n) - 1) * GRID.pitch];
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) mask.data[j * n + i] = 1;
  for (const [x, y] of shown) mask.data[(Math.round(y / GRID.pitch) + 1) * n + Math.round(x / GRID.pitch) + 1] = 0;
  for (let k = 0; k < mask.data.length; k++) if (mask.data[k] && sheets.some((s) => depth(s.corners, at(k)) > -4)) mask.data[k] = 0;
  return components(mask, 1, 4).filter((c) => c.pixels.length >= 2).map((c) => Array.from(c.pixels, at));
}

/** Stellen in der Farbe `own`; Licht und Schatten dürfen die Helligkeit ändern, bei Grau nur wenig. */
function alike(flat: Rgba, own: readonly number[], allowed: (i: number) => boolean): Mask {
  const { w, h, data } = flat;
  const sum = own.reduce((a, b) => a + b, 0);
  const [r, g] = [own[0]! / sum, own[1]! / sum];
  const grey = Math.max(...own) - Math.min(...own) < Math.max(...own) * 0.15;
  const [lo, hi] = grey ? [sum * 0.8, sum * 1.25] : [sum * 0.3, sum * 2.2];
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!allowed(i)) continue;
      // Über fünf Pixel gemittelt; im Dunkeln schwankt der Farbton sonst zu stark.
      let [a, b, c] = [0, 0, 0];
      for (const k of [i, i - 1, i + 1, i - w, i + w]) {
        a += data[k * 4]!;
        b += data[k * 4 + 1]!;
        c += data[k * 4 + 2]!;
      }
      const s = a + b + c;
      if (s > lo * 5 && s < hi * 5 && Math.abs(a / s - r) < 0.035 && Math.abs(b / s - g) < 0.035) out[i] = 1;
    }
  return { w, h, data: out };
}

const centreOf = (q: Quad): Point => q.reduce((s, p): Point => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0] as Point);

/** Abstand eines Punkts zur nächsten Kante eines im Uhrzeigersinn umlaufenen Vierecks, innen positiv. */
const depth = (q: Quad, p: Point): number => Math.min(...q.map((a, i) => {
  const b = q[(i + 1) % 4]!;
  return ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / dist(a, b);
}));

/** Kleinstes Rechteck um die Punkte. Es stimmt auch, wenn Aufdruck oder ein Magnet dem Blatt eine Ecke nimmt. */
function rectangle(pts: readonly Point[]): Quad {
  let best: Quad | null = null;
  let area = Infinity;
  for (let deg = -45; deg < 45; deg += 0.5) {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of pts) {
      const [u, v] = [x * c + y * s, y * c - x * s];
      if (u < x0) x0 = u;
      if (u > x1) x1 = u;
      if (v < y0) y0 = v;
      if (v > y1) y1 = v;
    }
    if ((x1 - x0) * (y1 - y0) >= area) continue;
    area = (x1 - x0) * (y1 - y0);
    best = ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const).map(([u, v]): Point => [u * c - v * s, u * s + v * c]) as Quad;
  }
  return best!;
}

/** Erster und letzter Punkt jeder Bildzeile; für die Hülle zählen nur sie. */
function rim(c: Component, w: number): number[] {
  const rows = new Map<number, [number, number]>();
  for (const p of c.pixels) {
    const y = Math.floor(p / w);
    const r = rows.get(y);
    if (!r) rows.set(y, [p, p]);
    else if (p < r[0]) r[0] = p;
    else if (p > r[1]) r[1] = p;
  }
  return [...rows.values()].flat();
}

/** Quantil eines Kanals über die Platte ohne ihren hellen Aufdruck. */
const quantileOf = (img: { data: ArrayLike<number> }, plate: Uint8Array, c: number, q: number, channels = 4): number => {
  const v: number[] = [];
  for (let i = 0; i < plate.length; i += 17) if (plate[i] === 1) v.push(img.data[i * channels + c]!);
  return v.sort((a, b) => a - b)[Math.floor(v.length * q)]!;
};

/** Öffnen mit einem Quadrat: Was schmaler als 2r + 1 ist, verschwindet. */
function open(m: Mask, r: number): Mask {
  const { w, h } = m;
  const data = new Uint8Array(m.data);
  /** Kürzt jeden Lauf des Werts `v` an beiden Enden um r. */
  const cut = (v: 0 | 1, lines: number, n: number, next: number, step: number): void => {
    for (let l = 0; l < lines; l++) {
      const base = l * next;
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const on = i < n && data[base + i * step] === v;
        if (on && from < 0) from = i;
        if (on || from < 0) continue;
        const [a, b] = [from ? from + r : 0, i < n ? i - r : n];
        for (let k = from; k < i; k++) if (k < a || k >= b) data[base + k * step] = 1 - v;
        from = -1;
      }
    }
  };
  for (const v of [1, 0] as const) {
    cut(v, h, w, w, 1);
    cut(v, w, h, 1, w);
  }
  return { w, h, data };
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

function mark(taken: Uint8Array, w: number, h: number, q: Quad): void {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (depth(q, [AREA.minX + (x + 0.5) / SCALE, AREA.minY + (y + 0.5) / SCALE]) > -2.5) taken[y * w + x] = 1;
}

/** Reicht das Viereck bis an den Bildrand, geht das Blatt dahinter womöglich weiter. */
function cutOff(img: Rgba, lens: Lens, q: Quad): boolean {
  const at = imager(lens);
  return q.some((p, i) => [0, 0.25, 0.5, 0.75].some((t) => {
    const b = q[(i + 1) % 4]!;
    const [x, y] = at([p[0] + (b[0] - p[0]) * t, p[1] + (b[1] - p[1]) * t]);
    return x < 4 || y < 4 || x > img.w - 4 || y > img.h - 4;
  }));
}

/** Ausgleichsgeraden an den vier Kanten und ihre Schnittpunkte; `share` ist der Anteil jeder Kante, an dem wirklich ein harter Rand liegt, `printed` der, hinter dem dasselbe Papier weitergeht. */
function trace(img: Rgba, fit: Fit, rough: Quad, level: number, reach = 4): { q: Quad; noise: number; share: number[]; printed: number[] } | null {
  const at = imager(fit.lens);
  const shade = shader(img, at);
  const N = 60;
  const wide = Math.ceil((0.8 * N) / (2 * reach));
  const noise: number[] = [];
  const share: number[] = [];
  const printed: number[] = [];
  const lines = rough.map((a, i) => {
    const b = rough[(i + 1) % 4]!;
    const len = dist(a, b);
    const along: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const outward: Point = [along[1], -along[0]];
    const hits: Point[] = [];
    let same = 0;
    const K = Math.max(24, Math.round(len / 4));
    for (let k = 0; k < K; k++) {
      const t = len * (0.05 + (0.9 * (k + 0.5)) / K);
      const place = (d: number): Point => [a[0] + along[0] * t + outward[0] * d, a[1] + along[1] * t + outward[1] * d];
      const v = Array.from({ length: N + 1 }, (_, j) => shade(place(-reach + (2 * reach * j) / N)));
      const far = (p: readonly number[], q: readonly number[]): number => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
      const mean = (from: number, to: number): number[] => [0, 1, 2].map((c) => v.slice(from, to).reduce((s, q) => s + q[c]!, 0) / (to - from));
      const own = [0, 1, 2].map((c) => median(v.slice(0, 18).map((q) => q[c]!)));
      const limit = Math.max(Math.min(14, level * 0.4), 4 * median(v.slice(0, 18).map((q) => far(q, own))));
      // Von innen nach außen: Wo das Papier aufhört, wird es auf einmal anders und bleibt es für mindestens 0,8 mm. Eine
      // gedruckte Linie ist schmaler, ein Schatten kommt allmählich.
      let inner = own;
      const j = v.findIndex((_, i) => {
        if (i < wide + 2 || i + wide > N) return false;
        inner = mean(i - wide - 2, i - 2);
        return v.slice(i, i + wide).every((q) => far(q, own) > limit && far(q, inner) > limit);
      });
      if (j < 0) continue;
      const beyond = j + Math.ceil((1.8 * N) / (2 * reach));
      if (beyond + wide <= N && far(mean(beyond, beyond + wide), inner) < limit) same++;
      // Der Rand liegt auf halbem Weg zur Farbe gleich dahinter, was auch immer weiter außen kommt.
      const outer = v[Math.min(N, j + wide - 1)]!;
      const axis = outer.map((x, c) => x - inner[c]!);
      const size = axis.reduce((s, x) => s + x * x, 0);
      const part = (i: number): number => v[i]!.reduce((s, x, c) => s + (x - inner[c]!) * axis[c]!, 0) / size;
      for (let i = Math.max(1, j - 3); i < j + wide; i++)
        if (part(i) >= 0.5) {
          const [p, q] = [part(i - 1), part(i)];
          hits.push(place(-reach + (2 * reach * (i - 1 + (q > p ? Math.max(0, Math.min(1, (0.5 - p) / (q - p))) : 0))) / N));
          break;
        }
    }
    if (hits.length < 10) return null;
    const line = fitLine(hits);
    if (line) {
      const off = hits.map(([x, y]) => Math.abs((x - line[0]) * line[3] - (y - line[1]) * line[2]));
      noise.push(median(off));
      share.push(off.filter((d) => d < 0.8).length / K);
      printed.push(same / hits.length);
    }
    return line;
  });
  const corners = lines.map((l, i) => intersect(lines[(i + 3) % 4]!, l));
  // Fast parallele Geraden schneiden sich irgendwo weit draußen; das ist kein Blatt.
  if (corners.some((p) => !p || Math.hypot(p[0] - 150, p[1] - 150) > 600)) return null;
  return { q: corners as Quad, noise: Math.max(...noise), share, printed };
}

/**
 * Legt an jede Blattkante eine Gerade, im Foto selbst gemessen, nicht im verkleinerten Bild. `strict` verlangt, dass der Rand
 * an jeder Seite fast überall zu sehen ist; sonst ist das Viereck kein einzelnes Blatt.
 */
export function measure(img: Rgba, fit: Fit, rough: Quad, level = 40, strict = false): FoundSheet | null {
  // Etwas Helles neben dem Blatt zieht die grobe Ecke weg; vom ersten Ergebnis aus passt der Suchbereich.
  const near = trace(img, fit, rough, level, 7);
  const { q: found, noise, share, printed } = (near && trace(img, fit, near.q, level)) ?? { q: null, noise: 0, share: [], printed: [] };
  if (!found) return null;
  // Eine lange gedruckte Linie sieht aus wie ein Blattrand, ein großes Kästchen wie ein kleines Blatt.
  if (strict && printed.some((v) => v > 0.5)) return null;
  let q = found;

  // Oben links ist die Ecke, von der aus das Blatt am wenigsten gedreht liegt.
  const lean = (k: number): number => Math.abs(Math.atan2(q[(k + 1) % 4]![1] - q[k]![1], q[(k + 1) % 4]![0] - q[k]![0]));
  const first = [0, 1, 2, 3].reduce((m, k) => (lean(k) < lean(m) ? k : m), 0);
  q = turnQuad(q, first);
  const { pose, misfit } = poseFrom(q);
  // An einer Seite darf der Rand undeutlich sein, etwa weiß auf hellem Tisch, wenn die anderen drei klar sind und das Format stimmt.
  const clear = share.filter((s) => s > 0.85).length >= 3 && Math.min(...share) > 0.3 && pose.preset !== 'custom' && misfit < 1.2;
  if (strict && !clear && share.some((s) => s < 0.6)) return null;
  const camera = Math.max(...q.map((p) => fit.errorAt(p)));
  const error = Math.hypot(camera * 1.5, misfit * 0.7, noise * 1.5, 0.15);
  const doubts: SheetDoubt[] = [];
  if (misfit > 2) doubts.push('outline');
  if (error > 1.3) doubts.push('accuracy');
  if (cutOff(img, fit.lens, q)) doubts.push('edge');
  return { pose, corners: q, error: Math.round(error * 10) / 10, doubts };
}

/**
 * Ein Blatt, das über die Platte hinausragt, hebt sich vom Tisch womöglich kaum ab: Die Kanten auf der Platte stehen fest,
 * gesucht wird, wo entlang ihrer Verlängerung das Papier endet.
 */
function overhanging(img: Rgba, fit: Fit, rough: Quad): FoundSheet | null {
  const beyond = ([[0, PLATE.minY], [1, PLATE.maxX], [2, PLATE.maxY], [3, PLATE.minX]] as const).filter(([side, edge]) => {
    const [a, b] = [rough[side]!, rough[(side + 1) % 4]!];
    const axis = side % 2 ? 0 : 1;
    return Math.abs(a[axis] - edge) < 4 && Math.abs(b[axis] - edge) < 4;
  });
  if (beyond.length !== 1) return null;
  const side = beyond[0]![0];
  const [a, b, c, d] = [0, 1, 2, 3].map((i) => rough[(side + i) % 4]!) as [Point, Point, Point, Point];
  const shade = shader(img, imager(fit.lens));
  const dir: Point = [(a[0] - d[0] + b[0] - c[0]) / 2, (a[1] - d[1] + b[1] - c[1]) / 2];
  const len = Math.hypot(...dir);
  const out: Point = [dir[0] / len, dir[1] / len];
  // Die gegenüberliegende Kante liegt ganz auf der Platte; die gesuchte verläuft parallel zu ihr.
  const start = Math.min(len, ...[[a, d], [b, c]].map(([p, q]) => (p![0] - q![0]) * out[0] + (p![1] - q![1]) * out[1])) - 8;
  const ahead = (p: Point, by: number): Point => [p[0] + out[0] * by, p[1] + out[1] * by];
  const L = 48;
  const STEP = 0.4;
  const N = Math.round(MARGIN / STEP);
  const votes = new Float32Array(N);
  for (let l = 0; l < L; l++) {
    const t = 0.06 + (0.88 * l) / (L - 1);
    const from = ahead([d[0] + (c[0] - d[0]) * t, d[1] + (c[1] - d[1]) * t], start);
    const own = shade(ahead(from, -4));
    const v = Array.from({ length: N + 10 }, (_, i) => shade(ahead(from, i * STEP)));
    for (let i = 5; i < N; i++) {
      const mean = (s: number): number[] => [0, 1, 2].map((k) => (v[s]![k]! + v[s + 1]![k]! + v[s + 2]![k]! + v[s + 3]![k]!) / 4);
      const [before, after] = [mean(i - 5), mean(i + 1)];
      const far = (p: readonly number[], q: readonly number[]): number => Math.hypot(...p.map((x, k) => x - q[k]!));
      // Bis hierher Papier, danach nicht mehr.
      if (far(before, after) > 10 && far(after, own) > far(before, own) + 6) {
        for (let k = i - 1; k <= i + 1; k++) votes[k]! += 1 / L;
        break;
      }
    }
  }
  const at = votes.reduce((m, v, i) => (v > votes[m]! ? i : m), 0);
  if (votes[at]! > 0.5) {
    const q = [0, 1, 2, 3].map((i) => [ahead(d, start + at * STEP), ahead(c, start + at * STEP), c, d][(i + 4 - side) % 4]!) as Quad;
    const found = measure(img, fit, q, 24, true);
    if (found) return found;
  }
  const pose = poseFrom(rough).pose;
  return { pose, corners: rough, error: 5, doubts: ['edge'] };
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
