import { components, type Mask } from '../centerline/mask.ts';
import { otsu, shrink, toGray } from '../imaging/image.ts';
import type { Field, Rgba } from '../imaging/raster.ts';
import { dilate } from '../scan/cell.ts';
import { sampleLuma } from '../scan/markers.ts';
import { hullQuad, type Quad } from '../trace/sheet.ts';
import type { Point } from '../types.ts';
import { type Count, type Evidence, fitOf, lineTable, toCount, type View, weigh } from './evidence.ts';
import { findLattices, type Lattice } from './lattice.ts';
import { type Fit, fitLens, imager, type Lens, lensFrom, type Sighting, toMat } from './lens.ts';
import { ADHESIVE, BACK, GRID, PLATE } from './mat.ts';
import { flatten } from './sheets.ts';

/** Bildkante, an der die Rückseite der Platte liegt: 0 oben, 1 rechts, 2 unten, 3 links. */
export type Turn = 0 | 1 | 2 | 3;

export interface Located {
  fit: Fit;
  turn: Turn;
  /** Kreuze, die im Foto an ihrem Platz gefunden wurden, in Matten-mm. */
  marks: Point[];
  /** Ob Aufdruck oder Umriss die Zählung des Rasters bestätigen; sonst ist die Lage nur geschätzt. */
  gridKnown: boolean;
  /** Ob der Aufdruck verrät, wo hinten ist. */
  turnKnown: boolean;
}

/**
 * Sucht die dunkle Platte vor hellerem Grund. Neben weißem Papier zählt auch ein Holztisch zum Dunklen, und Schatten hängen
 * sich an die Platte; darum mehrere Vorschläge, vom hellsten Grenzwert zum dunkelsten. Ecken 0..1.
 */
export function detectPlate(img: Rgba): Quad[] {
  const gray = toGray(shrink(img, 640));
  const out: Quad[] = [];
  let level = Infinity;
  for (let round = 0; round < 3; round++) {
    level = otsu({ ...gray, data: gray.data.filter((v) => v <= level) });
    const quad = darkQuad(gray, level);
    if (quad && !out.some((q) => q.every((p, i) => Math.hypot(p[0] - quad[i]![0], p[1] - quad[i]![1]) < 0.004))) out.push(quad);
  }
  return out;
}

function darkQuad(gray: Field, level: number): Quad | null {
  const { w, h } = gray;
  // Öffnen trennt Kabel und Schatten ab, die an der Platte hängen.
  const r = Math.round(Math.max(w, h) * 0.008);
  const light: Field = { w, h, data: dilate({ ...gray, data: gray.data.map((v) => (v > level ? 1 : 0)) }, r) };
  const open = dilate({ w, h, data: light.data.map((v) => 1 - v) }, r);
  const mask: Mask = { w, h, data: Uint8Array.from(gray.data, (v) => (v > level ? 0 : 1)) };
  const found = components(mask, 1, 4).sort((a, b) => (b.maxX - b.minX) * (b.maxY - b.minY) - (a.maxX - a.minX) * (a.maxY - a.minY))[0];
  // Papier kann die Matte in Streifen teilen; für den Umriss zählt alles, was das Öffnen übersteht.
  const body = found?.pixels.filter((p) => open[p]! > 0.5) ?? [];
  if (!body.length) return null;
  const quad = hullQuad(Array.from(body, (p): Point => [p % w, Math.floor(p / w)]));
  if (quad.some(([x, y]) => x <= 1 || y <= 1 || x >= w - 2 || y >= h - 2)) return null;
  const area = Math.abs(quad.reduce((s, p, i) => s + p[0] * quad[(i + 1) % 4]![1] - quad[(i + 1) % 4]![0] * p[1], 0)) / 2;
  if (area < w * h * 0.12) return null;
  const sides = quad.map((p, i) => Math.hypot(p[0] - quad[(i + 1) % 4]![0], p[1] - quad[(i + 1) % 4]![1]));
  if (Math.min(...sides) < Math.max(...sides) * 0.5) return null;
  return quad.map(([x, y]): Point => [(x + 0.5) / w, (y + 0.5) / h]) as Quad;
}

const quad = (b: typeof PLATE): Point[] => [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
const RECT = quad(PLATE);
/** Ecken, die jemand von Hand gesetzt haben kann: die der ganzen Platte oder aus Versehen die der Klebefläche. */
const MEANT = [RECT, quad(ADHESIVE)];
const OVERVIEW = 2000;

/** Sucht das Raster der Matte im ganzen Bild und liest am Aufdruck ab, welches Kreuz welches ist und wo hinten liegt. */
export function locateGrid(img: Rgba, corners: Quad | null, asked: Turn | null): Located | null {
  const small = shrink(img, OVERVIEW);
  const pts = corners?.map(([x, y]): Point => [x * img.w, y * img.h]) ?? null;
  let best: Located | null = null;
  for (const lattice of findLattices(toGray(small))) {
    const next = settle(img, small, lattice, pts, asked);
    if (next && (!best || rating(next) > rating(best))) best = next;
    if (best?.gridKnown && best.turnKnown) break;
  }
  return best;
}
export const rating = (l: Located): number => (l.gridKnown ? 1e4 : 0) + (l.turnKnown ? 1e3 : 0) + l.marks.length;

/** Legt die Platte nur aus vier Ecken (ab oben links im Bild, im Uhrzeigersinn) fest, wenn kein Raster zu sehen ist. */
export function locateCorners(img: Rgba, corners: Quad, asked: Turn | null): Located | null {
  const pts = corners.map(([x, y]): Point => [x * img.w, y * img.h]);
  const turn = asked ?? 0;
  const mat = RECT.map((_, i) => RECT[(i + 4 - turn) % 4]!);
  const lens = lensFrom(pts, mat, img.w, img.h);
  const fit = lens && fitLens(lens, pts.map((at, i) => ({ at, mat: [...mat[i]!], sigma: 3 })));
  return fit && { fit, turn, marks: [], gridKnown: false, turnKnown: asked !== null };
}

function settle(img: Rgba, small: Rgba, grid: Lattice, pts: readonly Point[] | null, asked: Turn | null): Located | null {
  const k = img.w / small.w;
  const seen = grid.nodes.map((n): Sighting => ({ at: [n.at[0] * k, n.at[1] * k], mat: [n.i * GRID.pitch, n.j * GRID.pitch], sigma: 0.5 }));
  // Vier weit auseinanderliegende Kreuze für den Anfang, dann alle.
  const far = (f: (s: Sighting) => number): Sighting => seen.reduce((a, b) => (f(b) > f(a) ? b : a));
  const four = [far((s) => -s.mat[0]! - s.mat[1]!), far((s) => s.mat[0]! - s.mat[1]!), far((s) => s.mat[0]! + s.mat[1]!), far((s) => s.mat[1]! - s.mat[0]!)];
  const start = lensFrom(four.map((s) => s.at), four.map((s) => s.mat as Point), img.w, img.h);
  const rough = start && fitLens(start, seen);
  if (!rough) return null;
  const view = viewOf(small, rough.lens, grid);
  const line = lineTable(view, grid.cols, grid.rows);
  const nodes = new Set(grid.nodes.map((n) => n.j * 100 + n.i));
  const clear = (i: number, j: number): boolean => nodes.has(j * 100 + i);
  const counts = ([0, 1, 2, 3] as const).flatMap((turn) => {
    // Das Gitter muss ganz auf der Matte liegen.
    const ends = [[0, 0], [grid.cols - 1, grid.rows - 1]].map(([i, j]) => toCount({ turn, dx: 0, dy: 0 }, [i! * GRID.pitch, j! * GRID.pitch]).map((v) => Math.round(v / GRID.pitch)));
    const [x0, x1, y0, y1] = [Math.min(ends[0]![0]!, ends[1]![0]!), Math.max(ends[0]![0]!, ends[1]![0]!), Math.min(ends[0]![1]!, ends[1]![1]!), Math.max(ends[0]![1]!, ends[1]![1]!)];
    const out: Count[] = [];
    for (let dx = -x0; dx <= GRID.count - x1; dx++) for (let dy = -y0; dy <= GRID.count - y1; dy++) out.push({ turn, dx, dy });
    return out;
  });
  if (!counts.length) return null;
  const list = counts.map((c) => ({ ...weigh(view, c, line, clear), gap: pts ? cornerGap(moved(rough.lens, c), pts) : 0 }));
  type Guess = (typeof list)[number];
  /** Verschiedene Merkmale des Aufdrucks, die für diese Zählung sprechen. */
  const signs = (e: Evidence): number => [e.labels, e.checker, e.arrows, e.dashes].filter((v) => v > 0.3).length;
  const order = (g: Guess): number => g.total - g.gap / 8;
  const top = list.reduce((a, b) => (order(b) > order(a) ? b : a));
  const rival = Math.max(0, ...list.filter((g) => g !== top).map((g) => g.total));
  const check = fitOf(view, top);
  const printed = signs(top) >= 2 && top.total > rival + 1 && check.found >= 2 && check.off <= 1.2 && Math.abs(check.stretch) < 0.006;
  let pick = top;
  if (!printed && asked !== null) pick = list.filter((g) => g.turn === asked).reduce((a, b) => (order(b) > order(a) ? b : a), top);
  const lens = moved(rough.lens, pick);
  const fine = snapGrid(img, lens, [1.5, 0.8]);
  if (!fine) return null;
  // Ohne lesbaren Aufdruck bleibt der Umriss: Er liegt nicht symmetrisch zum Raster.
  const known = printed || outlined(img, fine.fit.lens);
  return { fit: fine.fit, turn: pick.turn, marks: fine.seen.map((s) => s.mat as Point), gridKnown: known, turnKnown: printed || asked !== null };
}

/** Das Gitter samt allem, was ringsum noch zur Matte gehören kann, von oben. */
function viewOf(small: Rgba, lens: Lens, grid: Lattice): View {
  const scale = 2;
  const margin = 24;
  const reach = (n: number): [number, number] => [-(GRID.count + 1 - n) * GRID.pitch - margin, GRID.count * GRID.pitch + margin];
  const [[x0, x1], [y0, y1]] = [reach(grid.cols), reach(grid.rows)];
  const flat = flatten(small, { ...lens, w: small.w, h: small.h }, Math.round((x1 - x0) * scale), Math.round((y1 - y0) * scale), (x, y) => [x0 + x / scale, y0 + y / scale]);
  return { gray: toGray(flat), origin: [x0, y0], scale };
}

/** Mittlerer Abstand der angegebenen Ecken von denen der Platte oder der Klebefläche in mm. */
export const cornerGap = (lens: Lens, pts: readonly Point[]): number => {
  const own = pts.map((p) => toMat(lens, p));
  return Math.min(...MEANT.map((rect) => own.reduce((sum, [x, y]) => sum + Math.min(...rect.map((c) => Math.hypot(x - c[0], y - c[1]))), 0) / 4));
};

/** Dieselbe Linse, aber mit gedrehter und um ganze Rasterschritte verschobener Zählung. */
function moved(l: Lens, c: Count): Lens {
  const [o, ex, ey] = [toCount(c, [0, 0]), toCount(c, [1, 0]), toCount(c, [0, 1])];
  const A = [ex[0] - o[0], ey[0] - o[0], o[0], ex[1] - o[1], ey[1] - o[1], o[1], 0, 0, 1];
  const m = l.toMat;
  const t = Array.from({ length: 9 }, (_, i) => [0, 1, 2].reduce((s, k) => s + A[Math.floor(i / 3) * 3 + k]! * m[k * 3 + (i % 3)]!, 0));
  return { ...l, toMat: t.map((v) => v / t[8]!) as unknown as Lens['toMat'] };
}

/** Sucht die Kreuze im Foto selbst um ihre erwarteten Plätze und rechnet dazwischen die Linse nach. */
function snapGrid(img: Rgba, start: Lens, reaches: readonly number[]): { fit: Fit; seen: Sighting[] } | null {
  let lens = start;
  let fit: Fit | null = null;
  let seen: Sighting[] = [];
  for (const reach of reaches) {
    const at = imager(lens);
    seen = [];
    for (let i = 0; i <= GRID.count; i++)
      for (let j = 0; j <= GRID.count; j++) {
        const node: Point = [i * GRID.pitch, j * GRID.pitch];
        const hit = findCross(img, at, node, reach);
        if (hit) seen.push({ at: at(hit), mat: node, sigma: 0.2 });
      }
    if (seen.length < 14) return null;
    fit = fitLens(lens, seen);
    if (!fit) return null;
    lens = fit.lens;
  }
  if (!fit || fit.spread > 2.5) return null;
  // Zufällige helle Punkte im Papier oder im Stoff liegen neben dem Raster.
  return { fit, seen: seen.filter((s) => { const [x, y] = toMat(lens, s.at); return Math.hypot(x - s.mat[0]!, y - s.mat[1]!) < 0.6; }) };
}

const STEP = 0.35;
/** Lage eines Kreuzes nahe `node` in Matten-mm. */
function findCross(img: Rgba, at: (p: Point) => Point, node: Point, reach: number): Point | null {
  const arm = Math.round(GRID.arm / STEP);
  const n = Math.round(reach / STEP) + arm + 3;
  const size = 2 * n + 1;
  const o = at(node);
  if (o[0] < 2 || o[1] < 2 || o[0] > img.w - 2 || o[1] > img.h - 2) return null;
  const ax = at([node[0] + 1, node[1]]);
  const ay = at([node[0], node[1] + 1]);
  const [ux, uy, vx, vy] = [(ax[0] - o[0]) * STEP, (ax[1] - o[1]) * STEP, (ay[0] - o[0]) * STEP, (ay[1] - o[1]) * STEP];
  const f = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) f[y * size + x] = sampleLuma(img, o[0] + (x - n) * ux + (y - n) * vx, o[1] + (x - n) * uy + (y - n) * vy);
  const sorted = Float32Array.from(f).sort();
  const base = sorted[sorted.length >> 1]!;
  const spread = (base - sorted[Math.floor(sorted.length * 0.1)]!) / 1.28;
  /** Mittel über einen Arm, dazu dieselbe Strecke 1 mm daneben als Vergleich. */
  const ridge = (x: number, y: number, dx: number, dy: number): number => {
    let on = 0;
    let off = 0;
    for (let k = 1; k <= arm; k++) {
      const p = (y + dy * k) * size + x + dx * k;
      const side = 3 * (dx ? size : 1);
      on += f[p]!;
      off += (f[p + side]! + f[p - side]!) / 2;
    }
    return (on - off) / arm;
  };
  const r = Math.round(reach / STEP);
  let best = 0;
  let where: [number, number] | null = null;
  const value = (x: number, y: number): number => {
    const arms = [ridge(x, y, 1, 0), ridge(x, y, -1, 0), ridge(x, y, 0, 1), ridge(x, y, 0, -1)].sort((a, b) => a - b);
    // Am Rand der Arbeitsfläche fehlt ein Arm, in den Ecken zwei.
    return arms[1]!;
  };
  for (let y = n - r; y <= n + r; y++)
    for (let x = n - r; x <= n + r; x++) {
      const v = value(x, y);
      if (v > best) {
        best = v;
        where = [x, y];
      }
    }
  if (!where || best < Math.max(5, spread * 1.6)) return null;
  // Genauer als ein Rasterschritt: Schwerpunkt der beiden Linien quer zu ihrem Verlauf.
  const centre = (vertical: boolean): number => {
    let s = 0;
    let m = 0;
    for (let d = -3; d <= 3; d++) {
      let v = 0;
      for (let k = 2; k <= arm; k++) {
        const [x, y] = where!;
        v += vertical ? f[(y + k) * size + x + d]! + f[(y - k) * size + x + d]! : f[(y + d) * size + x + k]! + f[(y + d) * size + x - k]!;
      }
      const w = Math.max(0, v / (2 * (arm - 1)) - base - spread * 0.4);
      s += w * d;
      m += w;
    }
    return m ? s / m : 0;
  };
  return [node[0] + (where[0] - n + centre(true)) * STEP, node[1] + (where[1] - n + centre(false)) * STEP];
}

/**
 * Liegen linke, rechte, hintere und vordere Kante der Platte dort, wo sie zum Raster gehören? Nur ein harter Wechsel der
 * Helligkeit zählt, und er muss über die Länge der Kante gerade verlaufen.
 */
function outlined(img: Rgba, lens: Lens): boolean {
  const at = imager(lens);
  const N = 40;
  const span = 5;
  const share = (place: (t: number, d: number) => Point, from: number, to: number): number => {
    const offs: number[] = [];
    for (let k = 0; k < 40; k++) {
      const t = from + ((to - from) * (k + 0.5)) / 40;
      const v = Array.from({ length: N + 1 }, (_, i) => sampleLuma(img, ...at(place(t, -span + (2 * span * i) / N))));
      let best = 25;
      let where = NaN;
      for (let i = 4; i <= N - 4; i++) {
        const step = Math.abs(v[i + 3]! + v[i + 4]! - v[i - 3]! - v[i - 4]!) / 2;
        if (step > best) [best, where] = [step, -span + (2 * span * i) / N];
      }
      if (Number.isFinite(where)) offs.push(where);
    }
    return offs.filter((d) => Math.abs(d) < 1.2).length / 40;
  };
  const sides = [
    share((t, d) => [PLATE.minX + d, t], 0, 290),
    share((t, d) => [PLATE.maxX + d, t], 0, 290),
    // Hinten zählt nur, was zwischen den Laschen liegt, vorn die Enden der Griffleiste.
    share((t, d) => [t, BACK + d], 30, 270),
    Math.max(share((t, d) => [t, PLATE.maxY + d], -8, 90), share((t, d) => [t, PLATE.maxY + d], 210, 308)),
  ];
  return sides.filter((s) => s > 0.6).length >= 3;
}
