import { soup } from './models.ts';
import type { Soup } from '../../src/engine/model3d/mesh.ts';

/** Gerechnete Bauteile: Umrisse, die zwischen zwei Höhen gespannt und mit Deckeln geschlossen werden. */

export type Loop = readonly (readonly [number, number])[];

/** Bogen gegen den Uhrzeigersinn, beide Enden eingeschlossen. */
export const arc = (x: number, y: number, r: number, from: number, to: number, n: number): Loop =>
  Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(((from + ((to - from) * i) / n) * Math.PI) / 180), y + r * Math.sin(((from + ((to - from) * i) / n) * Math.PI) / 180)] as const);
export const circle = (x: number, y: number, r: number, n = 48): Loop => arc(x, y, r, 0, 360, n).slice(0, -1);
export const rect = (x: number, y: number, w: number, h: number): Loop => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const roundRect = (x: number, y: number, w: number, h: number, r: number, n = 12): Loop => [
  ...arc(x + w - r, y + h - r, r, 0, 90, n), ...arc(x + r, y + h - r, r, 90, 180, n), ...arc(x + r, y + r, r, 180, 270, n), ...arc(x + w - r, y + r, r, 270, 360, n),
];
/** Langloch waagerecht; `l` ist der Abstand der Mitten. */
export const slot = (x: number, y: number, l: number, r: number, n = 24): Loop => [...arc(x + l, y, r, -90, 90, n), ...arc(x, y, r, 90, 270, n)];

export class Solid {
  readonly #pos: number[] = [];
  readonly #tri: number[] = [];
  #add(loop: Loop, z: number): number {
    const at = this.#pos.length / 3;
    for (const [x, y] of loop) this.#pos.push(x, y, z);
    return at;
  }
  /** Mantel zwischen zwei gleich langen Umrissen; `hole` zeigt nach innen. */
  wall(low: Loop, z0: number, high: Loop, z1: number, hole = false): this {
    const [a, b, n] = [this.#add(low, z0), this.#add(high, z1), low.length];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (const [p, q, r] of [[a + i, a + j, b + j], [a + i, b + j, b + i]] as const) this.#tri.push(...(hole ? [p, r, q] : [p, q, r]));
    }
    return this;
  }
  /** Ebene Fläche mit Löchern; `up` zeigt nach oben. */
  cap(z: number, up: boolean, outer: Loop, holes: readonly Loop[] = []): this {
    const flat = fill(outer, holes);
    const at = this.#add(flat.points, z);
    for (let i = 0; i < flat.tri.length; i += 3) {
      const [p, q, r] = [flat.tri[i]! + at, flat.tri[i + 1]! + at, flat.tri[i + 2]! + at];
      this.#tri.push(...(up ? [p, q, r] : [p, r, q]));
    }
    return this;
  }
  /** Durchgehende Bohrung oder Tasche. */
  bore(loop: Loop, z0: number, z1: number): this {
    return this.wall(loop, z0, loop, z1, true);
  }
  build(): Soup {
    return soup(this.#pos, this.#tri);
  }
}

export const extrude = (outer: Loop, z0: number, z1: number, holes: readonly Loop[] = []): Soup => {
  const s = new Solid().wall(outer, z0, outer, z1).cap(z0, false, outer, holes).cap(z1, true, outer, holes);
  for (const h of holes) s.bore(h, z0, z1);
  return s.build();
};

/** Dreht um die x-Achse, dann um die z-Achse. Grad. */
export const turned = (s: Soup, x: number, z = 0): Soup => {
  const [a, b] = [(x * Math.PI) / 180, (z * Math.PI) / 180];
  const pos = s.pos.slice();
  for (let i = 0; i < pos.length; i += 3) {
    const [px, py, pz] = [pos[i]!, pos[i + 1]!, pos[i + 2]!];
    const [y, w] = [py * Math.cos(a) - pz * Math.sin(a), py * Math.sin(a) + pz * Math.cos(a)];
    pos.set([px * Math.cos(b) - y * Math.sin(b), px * Math.sin(b) + y * Math.cos(b), w], i);
  }
  return { pos, tri: s.tri };
};
/** Vertauscht die Achsen so, dass eine Fläche auf x/y zur Ansicht von vorn wird. */
export const upright = (s: Soup): Soup => ({ pos: s.pos.map((_, i) => (i % 3 === 0 ? s.pos[i]! : i % 3 === 1 ? -s.pos[i + 1]! : s.pos[i - 1]!)), tri: s.tri });

/** Ohren abschneiden; Löcher hängen vorher über eine Brücke am Umriss. */
function fill(outer: Loop, holes: readonly Loop[]): { points: Loop; tri: number[] } {
  const points = [...outer, ...holes.flat()];
  const signed = (l: Loop): number => l.reduce((s, p, i) => s + p[0] * l[(i + 1) % l.length]![1] - p[1] * l[(i + 1) % l.length]![0], 0);
  let ring = outer.map((_, i) => i);
  if (signed(outer) < 0) ring.reverse();
  let at = outer.length;
  const parts = holes.map((h) => {
    const ids = h.map((_, i) => at + i);
    at += h.length;
    if (signed(h) > 0) ids.reverse();
    const right = ids.reduce((m, id, i) => (points[id]![0] > points[ids[m]!]![0] ? i : m), 0);
    return [...ids.slice(right), ...ids.slice(0, right)];
  });
  parts.sort((a, b) => points[b[0]!]![0] - points[a[0]!]![0]);
  const side = (a: number, b: number, c: number): number => (points[b]![0] - points[a]![0]) * (points[c]![1] - points[a]![1]) - (points[b]![1] - points[a]![1]) * (points[c]![0] - points[a]![0]);
  const crosses = (a: number, b: number, c: number, d: number): boolean => side(a, b, c) * side(a, b, d) < -1e-12 && side(c, d, a) * side(c, d, b) < -1e-12;
  for (const [k, hole] of parts.entries()) {
    const from = hole[0]!;
    const free = ring.map((id, i) => ({ id, i, d: Math.hypot(points[id]![0] - points[from]![0], points[id]![1] - points[from]![1]) })).sort((p, q) => p.d - q.d);
    const lines = [ring, ...parts.slice(k)].flatMap((r) => r.map((id, i) => [id, r[(i + 1) % r.length]!] as const));
    const best = free.find(({ id, i }) => lines.every(([a, b]) => !crosses(from, id, a, b)) && side(ring[(i + ring.length - 1) % ring.length]!, id, from) * 1 + 1 > 0 && inCorner(ring, i, from, side))!;
    ring = [...ring.slice(0, best.i + 1), ...hole, from, ...ring.slice(best.i)];
  }
  const tri: number[] = [];
  for (let guard = ring.length * ring.length; ring.length > 3 && guard > 0; guard--) {
    const n = ring.length;
    let cut = -1;
    let good = -1;
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [ring[(i + n - 1) % n]!, ring[i]!, ring[(i + 1) % n]!];
      const s = side(a, b, c);
      if (s <= 1e-9) continue;
      if (ring.some((p) => p !== a && p !== b && p !== c && !same(points[p]!, points[a]!) && !same(points[p]!, points[b]!) && !same(points[p]!, points[c]!) && side(a, b, p) >= -1e-9 && side(b, c, p) >= -1e-9 && side(c, a, p) >= -1e-9)) continue;
      const long = Math.max(Math.hypot(points[a]![0] - points[c]![0], points[a]![1] - points[c]![1]), 1e-9);
      if (s / long ** 2 > good) [good, cut] = [s / long ** 2, i];
    }
    if (cut < 0) throw new Error('Umriss lässt sich nicht füllen');
    tri.push(ring[(cut + n - 1) % n]!, ring[cut]!, ring[(cut + 1) % n]!);
    ring.splice(cut, 1);
  }
  tri.push(...ring);
  return { points, tri };
}
const same = (a: readonly [number, number], b: readonly [number, number]): boolean => a[0] === b[0] && a[1] === b[1];
/** Liegt `p` im Innenwinkel der Ecke `i`? */
function inCorner(ring: readonly number[], i: number, p: number, side: (a: number, b: number, c: number) => number): boolean {
  const [a, b, c] = [ring[(i + ring.length - 1) % ring.length]!, ring[i]!, ring[(i + 1) % ring.length]!];
  return side(a, b, c) > 0 ? side(a, b, p) > 0 && side(b, c, p) > 0 : side(a, b, p) > 0 || side(b, c, p) > 0;
}

/** Platte 100 × 60 × 10: runde Ecken R8, Fase 1 × 45° oben, vier Bohrungen ⌀6, Senkung ⌀12 × 90° auf ⌀6,6, Sackloch ⌀8 × 6, Langloch R4 mit 20 mm Mittenabstand. */
export const plate = (n = 48): Soup => {
  const low = roundRect(0, 0, 100, 60, 8, n / 4);
  const high = roundRect(1, 1, 98, 58, 7, n / 4);
  const through = [[12, 12], [88, 12], [88, 48], [12, 48]].map(([x, y]) => circle(x!, y!, 3, n));
  const [thin, wide] = [circle(50, 42, 3.3, n), circle(50, 42, 6, n)];
  const blind = circle(30, 30, 4, n);
  const long = slot(60, 20, 20, 4, n / 2);
  const s = new Solid().wall(low, 0, low, 9).wall(low, 9, high, 10).cap(0, false, low, [...through, thin, long]).cap(10, true, high, [...through, wide, blind, long]);
  for (const h of [...through, long]) s.bore(h, 0, 10);
  return s.bore(thin, 0, 7.3).wall(thin, 7.3, wide, 10, true).bore(blind, 4, 10).cap(4, true, blind).build();
};
/** Leiste 80 lang mit Viertelrund R6 oben vorn und Stufe. */
export const moulding = (n = 12): Soup => upright(turned(extrude([[0, 0], [30, 0], [30, 8], [20, 8], ...arc(14, 14, 6, 0, 90, n), [0, 20]], 0, 80), 0, 0));
/** Welle mit Absatz, Fasen und Hohlkehle R2. */
export const shaft = (n = 64): Soup => {
  const line: [number, number][] = [[0, 0], [9, 0], [10, 1], [10, 30], ...arc(12, 30, 2, 180, 90, 8).slice(1).map(([r, z]): [number, number] => [r, z]), [19, 32], [20, 33], [20, 50], [0, 50]];
  const s = new Solid();
  for (let i = 0; i + 1 < line.length; i++) {
    const [[r0, z0], [r1, z1]] = [line[i]!, line[i + 1]!];
    if (z0 === z1) {
      const [big, small] = [Math.max(r0, r1), Math.min(r0, r1)];
      s.cap(z0, r1 < r0, circle(0, 0, big, n), small > 0 ? [circle(0, 0, small, n)] : []);
    } else s.wall(circle(0, 0, r0, n), z0, circle(0, 0, r1, n), z1);
  }
  return s.build();
};
/** Ellipse und Welle: rund, aber ohne einen einzigen Halbmesser. */
export const oval = (n = 180): Soup => extrude(Array.from({ length: n }, (_, i) => [40 * Math.cos((i / n) * 2 * Math.PI), 22 * Math.sin((i / n) * 2 * Math.PI)] as const), 0, 12);
