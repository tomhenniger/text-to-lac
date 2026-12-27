import { components, type Mask } from '../centerline/mask.ts';
import { median } from '../font/style.ts';
import { otsu, shrink, toGray } from '../imaging/image.ts';
import type { Field, Rgba } from '../imaging/raster.ts';
import { dilate } from '../scan/cell.ts';
import { sampleLuma } from '../scan/markers.ts';
import { hullQuad, type Quad } from '../trace/sheet.ts';
import type { Box } from '../geometry.ts';
import type { Point } from '../types.ts';
import { type Fit, fitLens, imager, type Lens, lensFrom, type Sighting, toMat } from './lens.ts';
import { BLANKS, GRID, LABELS, PLATE } from './mat.ts';

/** Bildkante, an der die Rückseite der Platte liegt: 0 oben, 1 rechts, 2 unten, 3 links. */
export type Turn = 0 | 1 | 2 | 3;

export interface Located {
  fit: Fit;
  turn: Turn;
  /** Kreuze, die im Foto an ihrem Platz gefunden wurden. */
  marks: number;
  /** Ob das Raster zum Umriss der Platte passt; sonst ist die Matte unbekannt und die Lage nur aus den Ecken geschätzt. */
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

const RECT: readonly Point[] = [[PLATE.minX, PLATE.minY], [PLATE.maxX, PLATE.minY], [PLATE.maxX, PLATE.maxY], [PLATE.minX, PLATE.maxY]];
/** Dreht Matten-mm um die Mitte der Arbeitsfläche. Das Raster geht dabei in sich über, der Umriss nicht. */
const rotate = ([x, y]: readonly [number, number], turn: number): Point => {
  let [u, v] = [x - 150, y - 150];
  for (let i = 0; i < turn; i++) [u, v] = [v, -u];
  return [u + 150, v + 150];
};

/** Legt die Platte aus vier Ecken (ab oben links im Bild, im Uhrzeigersinn) fest und richtet sie, wenn zu sehen, am Raster der Matte aus. */
export function locatePlate(img: Rgba, corners: Quad, asked: Turn | null): Located | null {
  const pts = corners.map(([x, y]): Point => [x * img.w, y * img.h]);
  const dark = darkLevel(img, pts);
  // Welche Ecke hinten links ist, bleibt erst offen; für den Start zählt nur hochkant oder quer (Platte 335 × 346,5).
  const tries = [0, 1].flatMap((quarter) => {
    const start = lensFrom(pts, RECT.map((_, i) => rotate(RECT[(i + quarter) % 4]!, quarter)), img.w, img.h);
    const nodes = start && snapGrid(img, start, dark);
    return nodes ? [nodes] : [];
  });
  const best = tries.sort((a, b) => b.seen.length - a.seen.length)[0];
  const upright = lensFrom(pts, RECT, img.w, img.h);
  if (!upright) return null;
  if (!best) {
    const turn = asked ?? 0;
    const lens = lensFrom(pts, RECT.map((_, i) => RECT[(i + 4 - turn) % 4]!), img.w, img.h)!;
    const fit = fitLens(lens, pts.map((at, i) => ({ at, mat: [...RECT[(i + 4 - turn) % 4]!], sigma: 3 })));
    return fit && { fit, turn, marks: 0, gridKnown: false, turnKnown: asked !== null };
  }
  // Das Raster wiederholt sich: Umriss und Aufdruck entscheiden, welches Kreuz welches ist.
  const guesses = [0, 1, 2, 3].flatMap((turn) =>
    [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => {
      const lens = moved(best.fit.lens, turn, dx, dy);
      return { turn: turn as Turn, dx, dy, edge: edgeScore(img, lens), art: artScore(img, lens, dark), off: cornerGap(lens, pts) };
    })),
  );
  const score = (g: (typeof guesses)[number]): number => g.edge / 2 + g.art;
  const rank = (list: typeof guesses): typeof guesses => [...list].sort((a, b) => score(b) - score(a));
  const perTurn = [0, 1, 2, 3].map((t) => rank(guesses.filter((g) => g.turn === t))[0]!);
  const top = asked === null ? rank(perTurn)[0]! : perTurn[asked]!;
  // Eine um ein Rasterfeld verschobene Zählung, die an den Ecken vorbeigeht, ist kein ernsthafter Gegenvorschlag.
  const second = Math.max(...guesses.filter((g) => g.turn !== top.turn && g.off < top.off + 6).map((g) => g.art));
  const rival = rank(guesses.filter((g) => g.turn === top.turn && g !== top))[0]!;
  const lens = moved(best.fit.lens, top.turn, top.dx, top.dy);
  const seen = best.seen.map((s): Sighting => {
    const [x, y] = rotate(s.mat as Point, top.turn);
    return { ...s, mat: [x + top.dx * GRID.pitch, y + top.dy * GRID.pitch] };
  });
  const edges = edgeSightings(img, lens);
  const fit = fitLens(lens, [...seen, ...edges]);
  if (!fit) return null;
  const off = edges.map((e) => Math.abs(toMat(fit.lens, e.at)[0] - e.mat[0]!));
  return {
    fit,
    turn: top.turn,
    marks: seen.length,
    // Auf dunklem Tisch ist der Umriss nicht zu sehen; dann muss der Aufdruck die Zählung bestätigen.
    gridKnown: score(top) > score(rival) + 0.15 && (edges.length >= 12 ? median(off) < 2 && top.edge > 0.5 : top.art > 0.6),
    turnKnown: asked !== null || (top.art > 0.45 && top.art > second + 0.3),
  };
}

/** Mittlerer Abstand der Plattenecken von den angegebenen Ecken in mm. */
const cornerGap = (lens: Lens, pts: readonly Point[]): number =>
  pts.reduce((sum, p) => {
    const [x, y] = toMat(lens, p);
    return sum + Math.min(...RECT.map((c) => Math.hypot(x - c[0], y - c[1])));
  }, 0) / 4;

/** Dieselbe Linse, aber mit gedrehter und um ganze Rasterschritte verschobener Zählung. */
function moved(l: Lens, turn: number, dx: number, dy: number): Lens {
  const [o, ex, ey] = [rotate([0, 0], turn), rotate([1, 0], turn), rotate([0, 1], turn)];
  const A = [ex[0] - o[0], ey[0] - o[0], o[0] + dx * GRID.pitch, ex[1] - o[1], ey[1] - o[1], o[1] + dy * GRID.pitch, 0, 0, 1];
  const m = l.toMat;
  const t = Array.from({ length: 9 }, (_, i) => [0, 1, 2].reduce((s, k) => s + A[Math.floor(i / 3) * 3 + k]! * m[k * 3 + (i % 3)]!, 0));
  return { ...l, toMat: t.map((v) => v / t[8]!) as unknown as Lens['toMat'] };
}

/** Helligkeit der Matte: der dunkle Teil dessen, was innerhalb der Ecken liegt. */
function darkLevel(img: Rgba, pts: readonly Point[]): number {
  const values: number[] = [];
  for (let i = 1; i < 40; i++)
    for (let j = 1; j < 40; j++) {
      const [u, v] = [i / 40, j / 40];
      const at = (d: 0 | 1): number => (pts[0]![d] * (1 - u) + pts[1]![d] * u) * (1 - v) + (pts[3]![d] * (1 - u) + pts[2]![d] * u) * v;
      values.push(sampleLuma(img, at(0), at(1)));
    }
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.08)]!;
}

/** Sucht die Kreuze um ihre erwarteten Plätze, erst weit, dann eng, und rechnet dazwischen die Linse nach. */
function snapGrid(img: Rgba, start: Lens, dark: number): { fit: Fit; seen: Sighting[] } | null {
  let lens = start;
  let fit: Fit | null = null;
  let seen: Sighting[] = [];
  let bases: number[] = [];
  for (const reach of [6, 3, 1.5, 1]) {
    const at = imager(lens);
    seen = [];
    bases = [];
    const hits: number[] = [];
    for (let i = 0; i <= GRID.count; i++)
      for (let j = 0; j <= GRID.count; j++) {
        const node: Point = [i * GRID.pitch, j * GRID.pitch];
        const hit = findCross(img, at, node, reach, dark);
        if (hit === 'covered') continue;
        bases.push(hit.base);
        if (!hit.at) continue;
        hits.push(hit.base);
        seen.push({ at: at(hit.at), mat: node, sigma: 0.2 });
      }
    // Dunkles Papier ist heller als die Matte um die gefundenen Kreuze; dort fehlt kein Kreuz, es ist verdeckt.
    const limit = median(hits) * 1.5 + 12;
    bases = bases.filter((b) => b <= limit);
    if (seen.length < 14) return null;
    fit = fitLens(lens, seen);
    if (!fit) return null;
    lens = fit.lens;
  }
  // Zufällige helle Punkte liegen auch einmal am Platz eines Kreuzes; ein echtes Raster ist fast überall da.
  return fit && seen.length > bases.length * 0.55 && fit.spread < 2.5 && spans(seen) ? { fit, seen } : null;
}

/** Kreuze in nur einer Reihe legen die Platte nicht fest. */
function spans(seen: readonly Sighting[]): boolean {
  const [xs, ys] = [0, 1].map((d) => new Set(seen.map((s) => s.mat[d])));
  return xs!.size >= 3 && ys!.size >= 3 && xs!.size * ys!.size >= 24;
}

const STEP = 0.35;
/** Lage eines Kreuzes nahe `node` in mm und die Helligkeit ringsum; `covered`, wenn dort Papier liegt oder das Bild endet. */
function findCross(img: Rgba, at: (p: Point) => Point, node: Point, reach: number, dark: number): { at: Point | null; base: number } | 'covered' {
  const arm = Math.round(GRID.arm / STEP);
  const n = Math.round(reach / STEP) + arm + 3;
  const size = 2 * n + 1;
  const o = at(node);
  if (o[0] < 2 || o[1] < 2 || o[0] > img.w - 2 || o[1] > img.h - 2) return 'covered';
  const ax = at([node[0] + 1, node[1]]);
  const ay = at([node[0], node[1] + 1]);
  const [ux, uy, vx, vy] = [(ax[0] - o[0]) * STEP, (ax[1] - o[1]) * STEP, (ay[0] - o[0]) * STEP, (ay[1] - o[1]) * STEP];
  const f = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) f[y * size + x] = sampleLuma(img, o[0] + (x - n) * ux + (y - n) * vx, o[1] + (x - n) * uy + (y - n) * vy);
  const sorted = Float32Array.from(f).sort();
  const base = sorted[sorted.length >> 1]!;
  const spread = (base - sorted[Math.floor(sorted.length * 0.1)]!) / 1.28;
  if (base > dark + 60) return 'covered';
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
  if (!where || best < Math.max(7, spread * 1.6)) return { at: null, base };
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
  return { at: [node[0] + (where[0] - n + centre(true)) * STEP, node[1] + (where[1] - n + centre(false)) * STEP], base };
}

/** Punkte auf der linken und rechten Kante der Platte; hinten und vorn stören Laschen und Griffleiste. */
function edgeSightings(img: Rgba, lens: Lens): Sighting[] {
  const at = imager(lens);
  const out: Sighting[] = [];
  for (const [edge, side] of [[PLATE.minX, -1], [PLATE.maxX, 1]] as const)
    for (let y = -14; y <= 300; y += 6) {
      const N = 48;
      const span = 6;
      const profile = Array.from({ length: N + 1 }, (_, i) => sampleLuma(img, ...at([edge + side * (-span + (2 * span * i) / N), y])));
      const inside = median(profile.slice(0, 14));
      const outside = median(profile.slice(-14));
      if (outside - inside < 25) continue;
      const level = (inside + outside) / 2;
      const i = profile.findIndex((v, k) => k > 0 && v >= level && profile[k - 1]! < level);
      if (i < 1) continue;
      const d = -span + (2 * span * (i - 1 + (level - profile[i - 1]!) / (profile[i]! - profile[i - 1]!))) / N;
      const p = at([edge + side * d, y]);
      // Der echte Umriss ist nur aus der Voreinstellung der Suite bekannt.
      if (p[0] > 2 && p[1] > 2 && p[0] < img.w - 2 && p[1] < img.h - 2) out.push({ at: p, mat: [edge, null], sigma: 1.5 });
    }
  return out;
}

/** Anteil der Umrisspunkte, an denen es von dunkel nach anders wechselt. */
function edgeScore(img: Rgba, lens: Lens): number {
  const at = imager(lens);
  let hits = 0;
  let all = 0;
  const probe = (p: Point, out: Point): void => {
    const val = (d: number): number => sampleLuma(img, ...at([p[0] + out[0] * d, p[1] + out[1] * d]));
    all++;
    if (Math.abs(val(3) - val(-3)) > 25 && Math.abs(val(3) - val(6)) < 40) hits++;
  };
  for (let y = 0; y <= 290; y += 10) {
    probe([PLATE.minX, y], [-1, 0]);
    probe([PLATE.maxX, y], [1, 0]);
  }
  for (const x of [-10, 0, 10, 290, 300, 310]) {
    probe([x, PLATE.minY], [0, -1]);
    probe([x, PLATE.maxY], [0, 1]);
  }
  return hits / all;
}

/** Wie viel des Aufdrucks am Rand der Matte zu sehen ist, −1..1: helle Felder an ihrem Platz, nichts Helles, wo keins hingehört. */
function artScore(img: Rgba, lens: Lens, dark: number): number {
  const at = imager(lens);
  const bright = (p: Point): boolean => sampleLuma(img, ...at(p)) > dark + 40;
  /** Anteil heller Stellen mit dunklem Rand auf beiden Seiten; wo Papier darüberliegt, zählt nichts. */
  const field = (b: Box): number => {
    const long = b.maxX - b.minX > b.maxY - b.minY;
    const [cx, cy] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
    // Zur Mitte der Platte hin.
    const inward = Math.sign(150 - (long ? cy : cx));
    let valid = 0;
    let hits = 0;
    const N = 60;
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N;
      const p = (d: number): Point => (long ? [b.minX + (b.maxX - b.minX) * t, cy + d * inward] : [cx + d * inward, b.minY + (b.maxY - b.minY) * t]);
      if (bright(p(5.6))) continue;
      valid++;
      if (bright(p(0)) && !bright(p(-5.6))) hits++;
    }
    // Verdeckt heißt unentschieden, nicht bestätigt.
    return valid > N * 0.2 ? hits / valid : 0.5;
  };
  return LABELS.reduce((s, b) => s + field(b), 0) / LABELS.length - Math.max(...BLANKS.map(field));
}
