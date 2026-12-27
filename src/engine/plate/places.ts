import { components, type Mask } from '../centerline/mask.ts';
import { median } from '../font/style.ts';
import { clamp } from '../geometry.ts';
import { toGray } from '../imaging/image.ts';
import { field, type Field, type Rgba } from '../imaging/raster.ts';
import { dilate, gauss } from '../scan/cell.ts';

/** Schreibplatz auf dem Blatt in mm ab seiner oberen linken Ecke: die freie Fläche. */
export interface Place {
  kind: 'line' | 'box';
  x: number;
  y: number;
  w: number;
  h: number;
  /** y der gedruckten Linie, auf der der Text sitzt; null im Kästchen. */
  baseline: number | null;
}
/** Liniatur des ganzen Blatts, passend zu den gleichnamigen Feldern von `Paper`. */
export interface Ruling {
  ruling: 'lined' | 'grid';
  rulingSpacing: number;
  rulingTop: number;
}
export interface Printed {
  places: Place[];
  ruling: Ruling | null;
  /** Vierteldrehungen, um die das Blatt gedreht gehört, damit seine Linien waagerecht liegen. */
  quarter: 0 | 1;
}

/** Pixel je mm, mit denen `readPlaces` rechnet. */
export const PLACE_SCALE = 6;
const S = PLACE_SCALE;

/** Waagerechte Linie: y in mm, von–bis in mm, Kraft relativ zum Papier. */
interface Segment {
  y: number;
  x0: number;
  x1: number;
  ink: number;
}

/** Sucht Linien und Kästchen auf einem entzerrten Blatt (`PLACE_SCALE` Pixel je mm, Blattrand = Bildrand). */
export function readPlaces(img: Rgba): Printed {
  const ink = inkOf(img);
  const turned = transpose(ink);
  const across = segments(ink, 8);
  const down = segments(turned, 8);
  const [w, h] = [img.w / S, img.h / S];
  // Blasse Liniatur geht auf kurzen Stücken im Rauschen unter; über 40 mm gemittelt steht sie klar da.
  const rows = rulingOf(across, w, h) ?? rulingOf(segments(ink, 40, 1, even), w, h);
  const cols = rulingOf(down, h, w) ?? rulingOf(segments(turned, 40, 1, even), h, w);
  if (rows || cols) {
    const grid = rows && cols && Math.abs(rows.rulingSpacing - cols.rulingSpacing) < 0.4;
    // Nur senkrechte Linien: Das Blatt liegt quer zur Schreibrichtung.
    if (!rows && cols) return { places: [], ruling: cols, quarter: 1 };
    return { places: [], ruling: { ...rows!, ruling: grid ? 'grid' : 'lined' }, quarter: 0 };
  }
  // Durchgehende einzelne Linien sind Falze oder Blattkanten, kein Vordruck.
  // Ganz am Rand schaut unter gewelltem Papier die Matte hervor.
  const inside = (list: Segment[], len: number, deep: number): Segment[] => list.filter((s) => s.x1 - s.x0 < len * 0.96 && s.y > 2.5 && s.y < deep - 2.5);
  const flat = inside([...across, ...segments(ink, 3, 3)], w, h);
  const upright = inside([...down, ...segments(turned, 3, 3)], h, w);
  const boxes = boxesFrom(flat, upright, w, h);
  const places = boxes.flatMap((b) => freePart(ink, b));
  for (const s of merge(inside(across, w, h))) {
    const walls = boxes.some((b) => s.x1 > b.x - 1 && s.x0 < b.x + b.w + 1 && (Math.abs(s.y - b.y) < 1 || Math.abs(s.y - b.y - b.h) < 1));
    if (walls || s.x1 - s.x0 < 12) continue;
    const p = above(ink, s, flat);
    if (p) places.push(p);
  }
  return { places: places.sort((a, b) => a.y + a.h - b.y - b.h || a.x - b.x), ruling: null, quarter: 0 };
}

/** Deckung 0..1: wie viel dunkler als das Papier ringsum. Licht und Schatten fallen dabei heraus. */
function inkOf(img: Rgba): Field {
  const g = toGray(img);
  gauss(g, 0.7);
  const paper: Field = { ...g, data: dilate(g, Math.round(S * 1.6)) };
  // Das Maximum springt an Schattenkanten; geglättet folgt es dem Licht.
  gauss(paper, S * 0.8);
  const out = field(g.w, g.h);
  for (let i = 0; i < out.data.length; i++) out.data[i] = clamp(1 - g.data[i]! / Math.max(0.02, paper.data[i]!), 0, 1);
  return out;
}

function transpose(f: Field): Field {
  const out = field(f.h, f.w);
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) out.data[x * f.h + y] = f.data[y * f.w + x]!;
  return out;
}

/**
 * Dünne waagerechte Linien: Mittel über ein Fenster in Laufrichtung, verglichen mit 1 mm darüber und darunter.
 * Textzeilen sind dafür zu hoch, Schattenkanten nur auf einer Seite dunkler.
 */
function segments(f: Field, windowMm: number, strict = 1, solid = continuous): Segment[] {
  const { w, h } = f;
  const half = Math.round((windowMm * S) / 2);
  const mean = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    const o = y * w;
    for (let x = -half; x < w; x++) {
      if (x + half < w) sum += f.data[o + x + half]!;
      if (x - half - 1 >= 0) sum -= f.data[o + x - half - 1]!;
      if (x >= 0) mean[o + x] = sum / (2 * half + 1);
    }
  }
  const gap = Math.round(S * 0.9);
  const ridge = new Float32Array(w * h);
  const abs: number[] = [];
  for (let y = gap; y < h - gap; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = mean[i]! - Math.max(mean[i - gap * w]!, mean[i + gap * w]!);
      ridge[i] = v;
      if ((x * 7 + y * 13) % 101 === 0) abs.push(Math.abs(v));
    }
  // Auf Karopapier liegt jedes zweite Pixel an einer Linie; das Rauschen zeigt sich nur im ruhigsten Viertel.
  const level = Math.max(0.02, (abs.sort((a, b) => a - b)[abs.length >> 2] ?? 0) * 12.7) * strict;
  const mask: Mask = { w, h, data: new Uint8Array(w * h) };
  for (let y = gap; y < h - gap; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = ridge[i]!;
      if (v > level && v >= ridge[i - w]! && v >= ridge[i + w]!) mask.data[i] = 1;
    }
  return components(mask, 1, 8).flatMap((c): Segment[] => {
    if (c.maxX - c.minX < windowMm * S * 0.5) return [];
    // Ein Kamm springt höchstens um ein Pixel je Spalte; was in der Höhe wandert, ist keine gerade Linie.
    if (c.maxY - c.minY > S * 0.5 + (c.maxX - c.minX) * 0.02) return [];
    const strength = median(Array.from(c.pixels, (p) => ridge[p]!));
    const y = median(Array.from(c.pixels, (p) => Math.floor(p / w)));
    // Das Fenster verlängert jedes Ende; dort, wo die Tinte wirklich aufhört, ist die Kraft halb.
    const strong = Array.from(c.pixels).filter((p) => ridge[p]! > strength * 0.5).map((p) => p % w);
    if (!strong.length) return [];
    const [x0, x1] = [strong.reduce((a, b) => Math.min(a, b)), strong.reduce((a, b) => Math.max(a, b))];
    if ((x1 - x0) / S < windowMm * 0.8 || !solid(f, x0, x1, c.pixels, w)) return [];
    return [{ y: (y + 0.5) / S, x0: x0 / S, x1: (x1 + 1) / S, ink: strength }];
  });
}

/** Linie oder gleichmäßige Punktreihe, nicht die zufälligen Unterkanten einer Textzeile. */
function continuous(f: Field, x0: number, x1: number, pixels: ArrayLike<number>, w: number): boolean {
  const row = new Map<number, number>();
  for (let i = 0; i < pixels.length; i++) row.set(pixels[i]! % w, Math.floor(pixels[i]! / w));
  const values: number[] = [];
  for (let x = x0; x <= x1; x++) {
    const y = row.get(x);
    if (y !== undefined) values.push(Math.max(f.data[y * w + x]!, f.data[Math.max(0, y - 1) * w + x]!, f.data[Math.min(f.h - 1, y + 1) * w + x]!));
  }
  const typical = [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.7)]!;
  const runs: { ink: boolean; n: number }[] = [];
  for (const v of values) {
    const on = v >= typical * 0.35;
    const last = runs.at(-1);
    if (last?.ink === on) last.n++;
    else runs.push({ ink: on, n: 1 });
  }
  const holes = runs.filter((r) => !r.ink).map((r) => r.n);
  if (holes.reduce((a, b) => a + b, 0) < values.length * 0.12) return Math.max(0, ...holes) < S * 1.5;
  // Punktierte Linie: viele Lücken, alle gleich lang. Buchstaben haben ungleiche.
  const typicalHole = median(holes);
  return holes.length >= 8 && typicalHole < S * 1.8 && holes.filter((n) => Math.abs(n - typicalHole) <= 1.5).length > holes.length * 0.85;
}

/** Überall etwa gleich viel Farbe, in Stücken von 2 mm gemessen. Buchstaben und Wortlücken schwanken stark. */
function even(f: Field, x0: number, x1: number, pixels: ArrayLike<number>, w: number): boolean {
  const gap = Math.round(S * 0.9) * w;
  const blocks = new Map<number, number[]>();
  for (let i = 0; i < pixels.length; i++) {
    const p = pixels[i]!;
    const x = p % w;
    if (x < x0 || x > x1) continue;
    const key = Math.floor((x - x0) / (2 * S));
    const v = f.data[p]! - ((f.data[p - gap] ?? 0) + (f.data[p + gap] ?? 0)) / 2;
    blocks.set(key, [...(blocks.get(key) ?? []), v]);
  }
  const mean = [...blocks.values()].map((b) => b.reduce((a, v) => a + v, 0) / b.length);
  const typical = median(mean);
  return typical > 0 && mean.filter((v) => v > typical * 0.4 && v < typical * 1.8).length > mean.length * 0.8;
}

/** Viele lange Linien in gleichem Abstand: liniertes oder kariertes Papier. */
function rulingOf(lines: readonly Segment[], w: number, h: number): Ruling | null {
  const byRow = new Map<number, Segment[]>();
  for (const s of lines) {
    const key = [...byRow.keys()].find((y) => Math.abs(y - s.y) < 1);
    if (key === undefined) byRow.set(s.y, [s]);
    else byRow.get(key)!.push(s);
  }
  const ys = [...byRow].filter(([, list]) => list.reduce((n, s) => n + s.x1 - s.x0, 0) > w * 0.7).map(([y]) => y).sort((a, b) => a - b);
  if (ys.length < 5) return null;
  const spacing0 = median(ys.slice(1).map((y, i) => y - ys[i]!));
  if (spacing0 < 3 || spacing0 > 25) return null;
  // Lücken (überschriebene Linien) zählen als mehrere Schritte; der Ausgleich über alle Linien macht den Abstand genau.
  const at = ys.reduce<number[]>((list, y, i) => [...list, i ? list[i - 1]! + Math.round((y - ys[i - 1]!) / spacing0) : 0], []);
  const [ma, my] = [at, ys].map((v) => v.reduce((s, x) => s + x, 0) / v.length) as [number, number];
  const spacing = at.reduce((s, a, i) => s + (a - ma) * (ys[i]! - my), 0) / at.reduce((s, a) => s + (a - ma) ** 2, 0);
  const top = my - ma * spacing;
  const off = ys.map((y, i) => Math.abs(y - top - at[i]! * spacing));
  if (median(off) > 0.4 || Math.max(...off) > spacing * 0.3 || ys.length < (at.at(-1)! + 1) * 0.7 || (ys.at(-1)! - ys[0]!) < h * 0.4) return null;
  return { ruling: 'lined', rulingSpacing: Math.round(spacing * 100) / 100, rulingTop: Math.round(top * 10) / 10 };
}

/** Stücke derselben Linie zusammenlegen. */
function merge(list: readonly Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of [...list].sort((a, b) => a.x0 - b.x0)) {
    const o = out.find((q) => Math.abs(q.y - s.y) < 0.8 && s.x0 - q.x1 < 2.5 && s.x1 > q.x1 - 1);
    if (o) o.x1 = Math.max(o.x1, s.x1);
    else out.push({ ...s });
  }
  return out;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Zieht die Linien als Wände nach; was dazwischen rechteckig eingeschlossen ist, ist ein Kästchen. */
function boxesFrom(across: readonly Segment[], down: readonly Segment[], w: number, h: number): Rect[] {
  const K = 4;
  const walls: Mask = { w: Math.ceil(w * K), h: Math.ceil(h * K), data: new Uint8Array(Math.ceil(w * K) * Math.ceil(h * K)) };
  const reach = 0.8;
  const put = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < walls.w && y < walls.h) walls.data[y * walls.w + x] = 1;
  };
  for (const s of across) for (let x = Math.floor((s.x0 - reach) * K); x <= (s.x1 + reach) * K; x++) for (const d of [0, 1]) put(x, Math.floor(s.y * K) + d);
  for (const s of down) for (let y = Math.floor((s.x0 - reach) * K); y <= (s.x1 + reach) * K; y++) for (const d of [0, 1]) put(Math.floor(s.y * K) + d, y);
  return components(walls, 0, 4).flatMap((c): Rect[] => {
    if (c.minX === 0 || c.minY === 0 || c.maxX === walls.w - 1 || c.maxY === walls.h - 1) return [];
    const [bw, bh] = [(c.maxX - c.minX + 1) / K, (c.maxY - c.minY + 1) / K];
    // Kleine Kästchen sind quadratisch; schmale Schlitze entstehen zwischen einer Linie und Text darunter.
    if (Math.min(bw, bh) < 2.6 || (Math.min(bw, bh) < 4 && Math.max(bw, bh) > 1.6 * Math.min(bw, bh)) || c.pixels.length / K ** 2 < bw * bh * 0.94) return [];
    return [{ x: c.minX / K, y: c.minY / K, w: bw, h: bh }];
  });
}

/** Anteil bedruckter Fläche in einem Rechteck (mm). */
function cover(ink: Field, x: number, y: number, w: number, h: number): number {
  let n = 0;
  let dark = 0;
  for (let py = Math.max(0, Math.round(y * S)); py < Math.min(ink.h, (y + h) * S); py++)
    for (let px = Math.max(0, Math.round(x * S)); px < Math.min(ink.w, (x + w) * S); px++) {
      n++;
      if (ink.data[py * ink.w + px]! > 0.22) dark++;
    }
  return n ? dark / n : 0;
}

/** Der freie Teil eines Kästchens: neben oder unter der gedruckten Beschriftung. Ist es voll, gibt es keinen. */
function freePart(ink: Field, b: Rect): Place[] {
  const pad = Math.min(0.8, b.w * 0.15, b.h * 0.15);
  const r = { x: b.x + pad, y: b.y + pad, w: b.w - 2 * pad, h: b.h - 2 * pad };
  const place = (q: Rect): Place => ({ kind: 'box', baseline: null, ...q });
  if (cover(ink, r.x, r.y, r.w, r.h) < 0.004) return [place(r)];
  const step = 0.5;
  /** Von der freien Seite her wachsen lassen, bis Tinte kommt. */
  const grow = (size: number, strip: (at: number) => number): number => {
    let at = 0;
    while (at + step <= size && strip(at) < 0.01) at += step;
    return at;
  };
  const up = grow(r.h, (d) => cover(ink, r.x, r.y + r.h - d - step, r.w, step)) - 0.5;
  const left = grow(r.w, (d) => cover(ink, r.x + r.w - d - step, r.y, step, r.h)) - 1;
  const options = [
    { x: r.x, y: r.y + r.h - up, w: r.w, h: up },
    { x: r.x + r.w - left, y: r.y, w: left, h: r.h },
  ].filter((q) => q.w >= 8 && q.h >= 3.5);
  return options.sort((a, c) => c.w * c.h - a.w * a.h).slice(0, 1).map(place);
}

/** Freier Platz über einer Linie; Unterstreichungen und schon Beschriebenes haben keinen. */
function above(ink: Field, s: Segment, others: readonly Segment[]): Place | null {
  const [x, w] = [s.x0 + 0.5, s.x1 - s.x0 - 1];
  const ceiling = others.filter((o) => o.y < s.y - 1.5 && o.x1 > s.x0 + 2 && o.x0 < s.x1 - 2).reduce((m, o) => Math.max(m, o.y), 0);
  const limit = Math.min(12, s.y - ceiling - 0.6);
  let h = 0.8;
  while (h + 0.5 <= limit && cover(ink, x, s.y - h - 0.5, w, 0.5) < 0.012) h += 0.5;
  // Unter einer Schreiblinie ist Luft; die Oberkanten einer Überschrift haben ihre Buchstaben dicht darunter.
  if (cover(ink, x, s.y + 0.8, w, 1.6) > 0.12) return null;
  return h >= 4 ? { kind: 'line', x: s.x0, y: s.y - h, w: s.x1 - s.x0, h, baseline: s.y } : null;
}
