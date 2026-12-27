import type { Job } from '../job.ts';
import { cross, dot, minus, plus, unit, type Vec3 } from './camera.ts';
import type { Mesh } from './mesh.ts';

/**
 * Findet Formen im Dreiecksnetz: ebene Flächen, Zylinder, Kegel und Verrundungen. Gemessen wird an den Eckpunkten, denn
 * nur sie liegen auf der wahren Fläche; die Sehnen dazwischen liegen darunter.
 *
 * Zuerst wächst aus jedem Dreieck eine Ebene. Runde Flächen bestehen danach aus schmalen Streifen: Je drei
 * aufeinanderfolgende geben Achse und Kreis vor, dann wächst die Fläche, solange die Ecken der Nachbarn darauf liegen.
 * Freie Formen fallen dabei heraus, weil ihr Kreis nach wenigen Streifen nicht mehr passt und die Krümmung einfach weitergeht.
 */

export interface Flat {
  n: Vec3;
  /** Abstand der Ebene vom Nullpunkt entlang `n`. */
  d: number;
  area: number;
  /** Eine Ecke je Dreieck genügt für Sichtbarkeit und Ausdehnung. */
  points: Vec3[];
  facet: number;
}

export interface Round {
  kind: 'cylinder' | 'cone' | 'torus';
  /** Richtung der Achse; die größte Komponente ist positiv. */
  axis: Vec3;
  /** Punkt auf der Achse, dem Nullpunkt am nächsten. */
  at: Vec3;
  /** Zylinder: Halbmesser. Kegel: Halbmesser bei `from`. Torus: Halbmesser des Profils. */
  r: number;
  /** Kegel: Halbmesser bei `to`. Torus: Abstand der Profilmitte von der Achse. */
  r2: number;
  /** Ausdehnung entlang der Achse. Torus: `from` ist die Höhe der Profilmitte. */
  from: number;
  to: number;
  /** Überdeckter Winkel um die Achse in Grad, 360 = rundum. */
  sweep: number;
  /** Richtung zur Mitte des Bogens. */
  mid: Vec3;
  /** Material außen: Bohrung, Innenradius. */
  hollow: boolean;
  /** An welchen Enden (from, to) es ins Freie geht. */
  open: [boolean, boolean];
  /** Stetig angrenzende Fläche an beiden Seiten des Bogens: eine Ausrundung, keine Kante. */
  tangent: boolean;
  /** Torus: Punkt in der Mitte des Profils, als Abstand von der Achse und Höhe. */
  top?: readonly [number, number];
  facets: number[];
  /** Zusammenhängende Rundungen mit gleichem Halbmesser haben dieselbe Nummer. */
  chain: number;
}

export interface Features {
  flats: Flat[];
  rounds: Round[];
}

const RAD = 180 / Math.PI;
/** Bis zu diesem Knick gelten zwei Flächen als Teile derselben Rundung: zwölf Ecken je Umfang und feiner. */
const SMOOTH = Math.cos(31 / RAD);

const memo = new WeakMap<Mesh, Features>();
/** Je Modell einmal gerechnet. */
export function* features(mesh: Mesh): Job<Features> {
  const old = memo.get(mesh);
  if (old) return old;
  const found = yield* find(mesh);
  memo.set(mesh, found);
  return found;
}

/** Liegt eine Fläche auf der Rundung? */
type Test = (f: number) => boolean;

interface Band {
  facets: number[];
  sweep: number;
  take: () => void;
}

interface Link {
  to: number;
  /** Die beiden äußersten gemeinsamen Ecken. */
  a: number;
  b: number;
  /** Kosinus des Knicks. */
  cos: number;
}

const canonical = (a: Vec3): Vec3 => {
  const k = [0, 1, 2].reduce((m, i) => (Math.abs(a[i]!) > Math.abs(a[m]!) + 1e-9 ? i : m), 0);
  const v = a[k]! < 0 ? ([-a[0], -a[1], -a[2]] as const) : a;
  // Rauschen neben einer Hauptachse weglassen, sonst weichen Maße in der letzten Stelle ab.
  return v.some((c) => Math.abs(c) > 0.9999995) ? ([0, 1, 2].map((i) => (i === k ? 1 : 0)) as unknown as Vec3) : v;
};

/** Kleinste Quadrate für wenige Unbekannte; null, wenn sie nicht bestimmt sind. */
function solve(rows: readonly (readonly number[])[], y: readonly number[]): number[] | null {
  const n = rows[0]!.length;
  const m = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  for (const [i, r] of rows.entries())
    for (let p = 0; p < n; p++) {
      for (let q = 0; q < n; q++) m[p]![q]! += r[p]! * r[q]!;
      m[p]![n]! += r[p]! * y[i]!;
    }
  const big = Math.max(...m.map((r, i) => Math.abs(r[i]!)));
  for (let p = 0; p < n; p++) {
    let best = p;
    for (let i = p + 1; i < n; i++) if (Math.abs(m[i]![p]!) > Math.abs(m[best]![p]!)) best = i;
    [m[p], m[best]] = [m[best]!, m[p]!];
    if (Math.abs(m[p]![p]!) < big * 1e-13) return null;
    for (let i = 0; i < n; i++) {
      if (i === p) continue;
      const k = m[i]![p]! / m[p]![p]!;
      for (let q = p; q <= n; q++) m[i]![q]! -= k * m[p]![q]!;
    }
  }
  return m.map((r, i) => r[n]! / r[i]!);
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}
export function fitCircle(p: readonly (readonly [number, number])[]): Circle | null {
  const [mx, my] = [0, 1].map((k) => p.reduce((s, q) => s + q[k]!, 0) / p.length) as [number, number];
  const span = Math.max(...p.map((q) => Math.hypot(q[0] - mx, q[1] - my)));
  if (!(span > 0)) return null;
  const at = p.map((q): [number, number] => [(q[0] - mx) / span, (q[1] - my) / span]);
  const s = solve(at.map(([x, y]) => [x, y, 1]), at.map(([x, y]) => x * x + y * y));
  if (!s) return null;
  const [x, y] = [s[0]! / 2, s[1]! / 2];
  const r = Math.sqrt(s[2]! + x * x + y * y);
  return r > 0 && r < 1e4 ? { x: mx + x * span, y: my + y * span, r: r * span } : null;
}

/** Zwei Richtungen quer zur Achse. */
export function across(axis: Vec3): [Vec3, Vec3] {
  const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return [u, cross(axis, u)];
}

function* find(mesh: Mesh): Job<Features> {
  const { pos, tri, edge } = mesh;
  const count = tri.length / 3;
  const P = (v: number): Vec3 => [pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!];
  const reach = Math.max(...mesh.min.map(Math.abs), ...mesh.max.map(Math.abs), mesh.size);
  /** So ungenau stehen Ecken in der Datei; nach dem Verschneiden von Netzen sind es bis zu einem Tausendstel. */
  const noise = Math.max(1e-3, reach * 1.5e-6);
  const level = Math.max(3e-4, reach * 1.5e-6);

  // Dreiecke mit ihren Nachbarn und Flächen; der Drehsinn wird so gewählt, dass die Normalen nach außen zeigen.
  const near = new Int32Array(count * 3).fill(-1);
  const filled = new Uint8Array(count);
  for (let e = 0; e < edge.a.length; e++) {
    const [f, g] = [edge.f0[e]!, edge.f1[e]!];
    if (g < 0) continue;
    if (filled[f]! < 3) near[f * 3 + filled[f]!++] = g;
    if (filled[g]! < 3) near[g * 3 + filled[g]!++] = f;
  }
  yield 0.05;
  // In manchen Dateien ist der Drehsinn gemischt. Nachbarn laufen eine gemeinsame Kante gegenläufig ab, sonst ist einer verdreht.
  const flip = new Int8Array(count);
  const forward = (t: number, a: number, b: number): boolean => [0, 1, 2].some((k) => tri[t * 3 + k] === a && tri[t * 3 + ((k + 1) % 3)] === b);
  const shared = (t: number, g: number): [number, number] => [0, 1, 2].map((k) => tri[t * 3 + k]!).filter((v) => tri[g * 3] === v || tri[g * 3 + 1] === v || tri[g * 3 + 2] === v) as [number, number];
  for (let s = 0; s < count; s++) {
    if (flip[s]) continue;
    flip[s] = 1;
    const todo = [s];
    for (const t of todo)
      for (let k = 0; k < 3; k++) {
        const g = near[t * 3 + k]!;
        if (g < 0 || flip[g]) continue;
        const [a, b] = shared(t, g);
        flip[g] = forward(t, a, b) === forward(g, a, b) ? -flip[t]! : flip[t]!;
        todo.push(g);
      }
  }
  const area = new Float64Array(count);
  let volume = 0;
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [P(tri[t * 3]!), P(tri[t * 3 + 1]!), P(tri[t * 3 + 2]!)];
    const x = cross(minus(b, a), minus(c, a));
    area[t] = Math.hypot(...x) / 2;
    volume += dot(minus(a, mesh.min), x) * flip[t]!;
  }
  const out = volume < 0 ? -1 : 1;
  const N = (t: number): Vec3 => [mesh.normal[t * 3]! * out * flip[t]!, mesh.normal[t * 3 + 1]! * out * flip[t]!, mesh.normal[t * 3 + 2]! * out * flip[t]!];
  yield 0.1;

  // Ebenen: das größte freie Dreieck zuerst, es kennt seine Richtung am genauesten.
  const facet = new Int32Array(count).fill(-1);
  const order = Uint32Array.from({ length: count }, (_, i) => i).sort((p, q) => area[q]! - area[p]!);
  const start: number[] = [];
  const members: number[] = [];
  const normals: Vec3[] = [];
  const areas: number[] = [];
  yield 0.2;
  for (let i = 0; i < count; i++) {
    if ((i & 0xfff) === 0) yield 0.2 + (0.2 * i) / count;
    const seed = order[i]!;
    if (facet[seed]! >= 0) continue;
    const id = start.length;
    const n = N(seed);
    const d = dot(n, P(tri[seed * 3]!));
    start.push(members.length);
    let sum = 0;
    facet[seed] = id;
    members.push(seed);
    for (let k = start[id]!; k < members.length; k++) {
      const t = members[k]!;
      sum += area[t]!;
      for (let s = 0; s < 3; s++) {
        const g = near[t * 3 + s]!;
        if (g < 0 || facet[g]! >= 0) continue;
        let long = 0;
        let on = true;
        for (let v = 0; v < 3 && on; v++) {
          const [p, q] = [P(tri[g * 3 + v]!), P(tri[g * 3 + ((v + 1) % 3)]!)];
          on = Math.abs(dot(n, p) - d) <= level;
          long = Math.max(long, Math.hypot(...minus(p, q)));
        }
        if (!on) continue;
        // Bei Splittern ist die Richtung Rauschen, dort zählt nur die Lage.
        const thin = (2 * area[g]!) / long;
        const c = dot(n, N(g));
        if (thin > level * 20 ? c < 0.99999 : c < -0.5 && thin > level * 4) continue;
        facet[g] = id;
        members.push(g);
      }
    }
    normals.push(n);
    areas.push(sum);
  }
  start.push(members.length);
  const total = normals.length;
  const corners: (number[] | undefined)[] = new Array(total);
  const cornersOf = (f: number): number[] => {
    const old = corners[f];
    if (old) return old;
    const s = new Set<number>();
    for (let k = start[f]!; k < start[f + 1]!; k++) for (let v = 0; v < 3; v++) s.add(tri[members[k]! * 3 + v]!);
    return (corners[f] = [...s]);
  };

  // Nachbarschaft der Flächen mit der gemeinsamen Strecke.
  const links: Link[][] = Array.from({ length: total }, () => []);
  for (let e = 0; e < edge.a.length; e++) {
    if ((e & 0x3fff) === 0) yield 0.4 + (0.1 * e) / edge.a.length;
    if (edge.f1[e]! < 0) continue;
    const [f, g] = [facet[edge.f0[e]!]!, facet[edge.f1[e]!]!];
    if (f === g) continue;
    const cos = dot(normals[f]!, normals[g]!);
    for (const [x, y] of [[f, g], [g, f]] as const) {
      const old = links[x]!.find((l) => l.to === y);
      if (!old) links[x]!.push({ to: y, a: edge.a[e]!, b: edge.b[e]!, cos });
      else {
        const all = [old.a, old.b, edge.a[e]!, edge.b[e]!];
        let far = -1;
        for (const p of all)
          for (const q of all) {
            const l = Math.hypot(...minus(P(p), P(q)));
            if (l > far) [old.a, old.b, far] = [p, q, l];
          }
      }
    }
  }

  const owner = new Int32Array(total).fill(-1);
  const rounds: Round[] = [];

  /** Schnitt durch einen Streifen quer zur Achse: seine beiden Randpunkte. Was dazwischen liegt, liegt auf der Sehne. */
  const strip = (f: number, u: Vec3, v: Vec3): [[number, number], [number, number]] => {
    const n = normals[f]!;
    const [tx, ty] = [-dot(n, v), dot(n, u)];
    let [lo, hi]: [number, number][] = [];
    for (const c of cornersOf(f)) {
      const q: [number, number] = [dot(P(c), u), dot(P(c), v)];
      if (!lo || q[0] * tx + q[1] * ty < lo[0] * tx + lo[1] * ty) lo = q;
      if (!hi || q[0] * tx + q[1] * ty > hi[0] * tx + hi[1] * ty) hi = q;
    }
    return [lo!, hi!];
  };
  /** Echte Ecken einer Fläche, ohne Punkte mitten auf einer Seite. */
  const tips: (number[] | undefined)[] = new Array(total);
  const tipsOf = (f: number): number[] => {
    const all = cornersOf(f);
    if (all.length <= 3) return all;
    return (tips[f] ??= hull(f, all));
  };
  const hull = (f: number, all: readonly number[]): number[] => {
    const [u, v] = across(normals[f]!);
    const at = all.map((c) => ({ c, x: dot(P(c), u), y: dot(P(c), v) })).sort((a, b) => a.x - b.x || a.y - b.y);
    const half = (list: typeof at): typeof at => {
      const h: typeof at = [];
      for (const q of list) {
        for (; h.length > 1; h.pop()) {
          const [a, b] = [h.at(-2)!, h.at(-1)!];
          const l = Math.hypot(q.x - a.x, q.y - a.y) || 1;
          if (((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / l > noise) break;
        }
        h.push(q);
      }
      return h;
    };
    return [...new Set([...half(at), ...half(at.toReversed())].map((q) => q.c))];
  };

  /** Lässt die Fläche wachsen, solange die Nachbarn auf ihr liegen. */
  const grow = (seed: readonly number[], fit: (facets: readonly number[]) => Test | null, joins: (l: Link) => boolean = () => true): number[] | null => {
    const inside = new Set(seed);
    const list = [...seed];
    let on = fit(list);
    if (!on || !seed.every(on)) return null;
    let next = list.length * 2;
    for (let k = 0; k < list.length; k++)
      for (const l of links[list[k]!]!) {
        if (l.cos < SMOOTH || inside.has(l.to) || owner[l.to]! >= 0 || !joins(l) || !on(l.to)) continue;
        inside.add(l.to);
        list.push(l.to);
        if (list.length >= next) {
          next *= 2;
          on = fit(list) ?? on;
        }
      }
    return fit(list) && list;
  };
  let slack = noise;
  let sagitta = 0;

  const around = (facets: readonly number[], axis: Vec3, c: Vec3): { sweep: number; mid: Vec3; places: number } => {
    const [u, v] = across(axis);
    const angles = new Set<number>();
    for (const f of facets)
      for (const q of cornersOf(f)) {
        const d = minus(P(q), c);
        const [x, y] = [dot(d, u), dot(d, v)];
        if (Math.hypot(x, y) > noise * 4) angles.add(Math.round(Math.atan2(y, x) * RAD * 1e3) / 1e3);
      }
    const list = [...angles].sort((p, q) => p - q);
    let gap = 0;
    let end = 0;
    let step = 0;
    const gaps = list.map((a, i) => (i + 1 < list.length ? list[i + 1]! : list[0]! + 360) - a);
    for (const [i, g] of gaps.entries()) if (g > gap) [gap, end] = [g, i];
    for (const [i, g] of gaps.entries()) if (i !== end) step = Math.max(step, g);
    const sweep = gap > Math.max(1.7 * step, 1) && gap > 3 ? 360 - gap : 360;
    const m = (list[end]! + gap + sweep / 2) / RAD;
    return { sweep, places: gaps.filter((g) => g > 1).length, mid: unit([0, 1, 2].map((k) => u[k]! * Math.cos(m) + v[k]! * Math.sin(m)) as unknown as Vec3) };
  };

  /** Knickt die Fläche am Ende des Bogens weiter wie bisher, ist sie frei geformt und hat keinen Halbmesser. */
  const ends = (facets: readonly number[], axis: Vec3, c: Vec3, r: number): { free: boolean; tangent: boolean } => {
    const own = new Set(facets);
    let tangent = 0;
    for (const f of facets)
      for (const l of links[f]!) {
        if (own.has(l.to) || l.cos < SMOOTH) continue;
        const dir = unit(minus(P(l.a), P(l.b)));
        if (Math.abs(dot(dir, axis)) < 0.9) continue;
        // Wie weit weicht der Nachbar von der Tangente ab, gemessen am Kreis?
        const p = P(l.a);
        const rad = unit(minus(minus(p, c), axis.map((x) => x * dot(minus(p, c), axis)) as unknown as Vec3));
        let most = 0;
        let sag = 0;
        for (const q of cornersOf(l.to)) {
          const d = minus(P(q), p);
          const along = Math.hypot(...minus(d, [0, 1, 2].map((k) => axis[k]! * dot(d, axis) + rad[k]! * dot(d, rad)) as unknown as Vec3));
          if (along > most) [most, sag] = [along, Math.abs(dot(d, rad))];
        }
        const bent = most > 0 ? (sag - noise) / (r - Math.sqrt(Math.max(0, r * r - Math.min(most, r) ** 2)) || 1) : 0;
        if (bent > 0.45 && most < r) return { free: true, tangent: false };
        tangent++;
      }
    return { free: false, tangent: tangent > 0 };
  };

  /** Welche Enden sind offen? Zeigt die angrenzende Fläche von der Rundung weg, geht es dort ins Freie. */
  const rims = (facets: readonly number[], axis: Vec3, from: number, to: number): [boolean, boolean] => {
    const own = new Set(facets);
    const sum = [0, 0];
    for (const f of facets)
      for (const l of links[f]!) {
        if (own.has(l.to)) continue;
        const [p, q] = [P(l.a), P(l.b)];
        const t = (dot(p, axis) + dot(q, axis)) / 2;
        const dir = minus(p, q);
        const flat = Math.hypot(...minus(dir, axis.map((x) => x * dot(dir, axis)) as unknown as Vec3));
        const k = t > (from + to) / 2 ? 1 : 0;
        sum[k]! += flat * dot(normals[l.to]!, axis) * (k ? 1 : -1);
      }
    return [sum[0]! > 0, sum[1]! > 0];
  };

  /** Zeigt die Fläche zur Achse hin, liegt das Material außen. Beim Ring zählt die Mitte des Profils statt der Achse. */
  const hollow = (facets: readonly number[], { kind, axis, at, r2, from }: Pick<Round, 'kind' | 'axis' | 'at' | 'r2' | 'from'>): boolean => {
    let side = 0;
    for (const f of facets) {
      const p = P(tri[members[start[f]!]! * 3]!);
      const t = dot(p, axis);
      const rad = minus(minus(p, at), axis.map((x) => x * t) as unknown as Vec3);
      const l = Math.hypot(...rad) || 1;
      const from0 = kind === 'torus' ? ([0, 1, 2].map((k) => rad[k]! * (1 - r2 / l) + axis[k]! * (t - from)) as unknown as Vec3) : rad;
      side += dot(from0, normals[f]!) * areas[f]!;
    }
    return side < 0;
  };
  const add = (facets: number[], round: Omit<Round, 'facets' | 'hollow' | 'open' | 'chain'>): void => {
    for (const f of facets) owner[f] = rounds.length;
    rounds.push({ ...round, facets, hollow: hollow(facets, round), open: rims(facets, round.axis, round.from, round.to), chain: -1 });
  };
  const span = (facets: readonly number[], axis: Vec3): [number, number] => {
    let [lo, hi] = [Infinity, -Infinity];
    for (const f of facets) for (const v of cornersOf(f)) [lo, hi] = [Math.min(lo, dot(P(v), axis)), Math.max(hi, dot(P(v), axis))];
    return [lo, hi];
  };

  /** Biegt die Fläche auch entlang der Achse in ebenso kurzen Stücken weiter, ist sie ein Ring und kein Zylinder. */
  const ringed = (facets: readonly number[], axis: Vec3): boolean => {
    const own = new Set(facets);
    const [from, to] = span(facets, axis);
    return facets.some((x) =>
      links[x]!.some((l) => {
        if (own.has(l.to) || l.cos <= SMOOTH || l.cos >= 0.9999999 || Math.abs(dot(unit(minus(P(l.a), P(l.b))), axis)) >= 0.5) return false;
        const [lo, hi] = span([l.to], axis);
        return to - from < 3 * (hi - lo);
      }),
    );
  };
  /** Prüft, was gewachsen ist, und nimmt es als Zylinder auf. */
  const round = (facets: number[], axis: Vec3, c: Vec3, r: number): boolean => {
    const { sweep, mid: to } = around(facets, axis, c);
    const [from, end] = span(facets, axis);
    const { free, tangent } = sweep === 360 ? { free: false, tangent: false } : ends(facets, axis, c, r);
    if (sweep < 20 || free) return false;
    if (ringed(facets, axis)) return false;
    add(facets, { kind: 'cylinder', axis, at: c, r, r2: r, from, to: end, sweep, mid: to, tangent });
    return true;
  };

  /** Drei Streifen f–g–h mit gleichlaufenden Kanten: ein Zylinder, wenn alle Ecken auf einem Kreis liegen. */
  const cylinder = (f: number, g: number, h: number, e1: Link, e2: Link): boolean => {
    const [d1, d2] = [minus(P(e1.a), P(e1.b)), minus(P(e2.a), P(e2.b))];
    const [l1, l2] = [Math.hypot(...d1), Math.hypot(...d2)];
    const [s1, s2] = [unit(d1), unit(d2)];
    const lean = Math.hypot(...cross(s1, s2));
    if (lean > (4 * noise) / Math.min(l1, l2) + 1e-6 || lean > 0.02) return false;
    // Der längere Rand gibt die Achse genauer vor.
    const axis = canonical(l1 > l2 ? s1 : s2);
    let c: Vec3 = [0, 0, 0];
    let r = 0;
    const fit = (facets: readonly number[]): Test | null => {
      const [u, v] = across(axis);
      const o = fitCircle(facets.flatMap((x) => strip(x, u, v)));
      if (!o) return null;
      c = [0, 1, 2].map((k) => u[k]! * o.x + v[k]! * o.y) as unknown as Vec3;
      r = o.r;
      const off = (x: number, y: number): number => Math.hypot(x - o.x, y - o.y) - o.r;
      // Die Ränder liegen genau auf dem Kreis, Punkte dazwischen höchstens um den Stich der Sehne darunter.
      return (x) => strip(x, u, v).every((q) => Math.abs(off(...q)) <= slack) && cornersOf(x).every((q) => Math.abs(off(dot(P(q), u), dot(P(q), v))) <= slack + sagitta);
    };
    if (!fit([f, g, h]) || r > mesh.size * 5 || ringed([g], axis)) return false;
    const [u, v] = across(axis);
    const mid = strip(g, u, v);
    const wide = Math.max(...mid.map((p) => Math.hypot(p[0] - mid[0]![0], p[1] - mid[0]![1])));
    // Flacher als das Rauschen: Dann wäre jeder Halbmesser geraten.
    if ((wide * wide) / (2 * r) < noise * 0.5 && wide * 3 < r * 0.1) return false;
    slack = Math.max(noise, (0.06 * wide * wide) / (2 * r));
    sagitta = (wide * wide) / (8 * r);
    // Über das Ende hinaus wächst ein Zylinder nicht: Dort beginnt womöglich ein Ring mit demselben Profil.
    const [low, high] = span([f, g, h], axis);
    const list = grow([f, g, h], fit, (l) => {
      if (l.cos > 0.9999999 || Math.abs(dot(unit(minus(P(l.a), P(l.b))), axis)) > 0.05) return true;
      const [a, b] = span([l.to], axis);
      return (a + b) / 2 > low && (a + b) / 2 < high;
    });
    if (!list) return false;
    return round(list, axis, c, r);
  };

  /** Drei Streifen, deren Kanten zusammenlaufen: ein Band um eine Achse. */
  const band = (f: number, g: number, h: number): Band | null => {
    let axis: Vec3 = canonical(unit(cross(minus(normals[g]!, normals[f]!), minus(normals[h]!, normals[g]!))));
    let c: Vec3 = [0, 0, 0];
    let k = 0;
    let r0 = 0;
    const fit = (facets: readonly number[]): Test | null => {
      const [u, v] = across(axis);
      const all = [...new Set(facets.flatMap(tipsOf))].map((q): Vec3 => [dot(P(q), u), dot(P(q), v), dot(P(q), axis)]);
      const m = [0, 1, 2].map((i) => all.reduce((s, q) => s + q[i]!, 0) / all.length) as unknown as Vec3;
      const far = Math.max(...all.map((q) => Math.hypot(...minus(q, m)))) || 1;
      const at = all.map((q) => minus(q, m).map((x) => x / far) as unknown as Vec3);
      const s = solve(at.map(([x, y, z]) => [x, y, z, 1]), at.map(([x, y]) => x * x + y * y));
      if (!s) return null;
      const [cx, cy] = [m[0] + (s[0]! / 2) * far, m[1] + (s[1]! / 2) * far];
      const line = solve(all.map((q) => [q[2] - m[2], 1]), all.map((q) => Math.hypot(q[0] - cx, q[1] - cy)));
      if (!line) return null;
      k = line[0]!;
      r0 = line[1]! - k * m[2];
      c = [0, 1, 2].map((i) => u[i]! * cx + v[i]! * cy) as unknown as Vec3;
      const tilt = Math.hypot(1, k);
      const off = (q: number): number => Math.abs(Math.hypot(dot(P(q), u) - cx, dot(P(q), v) - cy) - (k * dot(P(q), axis) + r0)) / tilt;
      return (x) => tipsOf(x).every((q) => off(q) <= slack) && cornersOf(x).every((q) => off(q) <= slack + sagitta);
    };
    if (!axis.some(Boolean)) return null;
    slack = noise * 2;
    // Eine Sehne über den größten erlaubten Knick liegt höchstens so weit unter dem Bogen.
    sagitta = Math.max(...cornersOf(g).map((p) => Math.hypot(...minus(P(p), P(cornersOf(g)[0]!))))) * 0.07;
    if (!fit([f, g, h])?.(g)) return null;
    const list = grow([f, g, h], (list) => {
      if (list.length > 6) {
        // Alle Normalen eines Kegels stehen gleich steil zur Achse.
        const m = list.reduce<Vec3>((s, x) => plus(s, normals[x]!), [0, 0, 0]).map((x) => x / list.length) as unknown as Vec3;
        const [u, v] = across(axis);
        const s = solve(list.map((x) => [dot(minus(normals[x]!, m), u), dot(minus(normals[x]!, m), v)]), list.map((x) => -dot(minus(normals[x]!, m), axis)));
        if (s) axis = canonical(unit([0, 1, 2].map((i) => axis[i]! + s[0]! * u[i]! + s[1]! * v[i]!) as unknown as Vec3));
      }
      return fit(list);
    });
    const test = list && fit(list);
    if (!test || list.length < 4 || !list.every(test)) return null;
    const [from, to] = span(list, axis);
    if (to - from < noise * 4) return null;
    const { sweep, mid } = around(list, axis, c);
    if (sweep < 40) return null;
    const [ra, rb] = [k * from + r0, k * to + r0];
    if (Math.min(ra, rb) < -noise * 20 || Math.max(ra, rb) > mesh.size * 5) return null;
    const found: Band = { facets: list, sweep, take: () => add(list, { kind: 'cone', axis, at: c, r: Math.max(0, ra), r2: Math.max(0, rb), from, to, sweep, mid, tangent: false }) };
    return found;
  };

  /** Richtungen, die im Teil schon vorkommen. Die Achse einer Bohrung ist fast immer eine davon. */
  const usual: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const failed = new Uint8Array(total);
  /** Unregelmäßig vernetzte Zylinder haben keine Streifen. Hier gibt ein Fleck aus Nachbarn die Achse vor: Alle Normalen stehen quer dazu. */
  const patch = (seed: number): void => {
    const list = [seed];
    for (let k = 0; k < list.length && list.length < 14; k++) for (const l of links[list[k]!]!) if (l.cos >= SMOOTH && l.cos < 0.9999999 && owner[l.to]! < 0 && !list.includes(l.to)) list.push(l.to);
    const wide = 1 - Math.min(...list.map((f) => dot(normals[f]!, normals[seed]!)));
    let axis: Vec3 | null = null;
    if (list.length >= 6 && wide > 1e-4) {
      const m = [0, 1, 2].map((p) => [0, 1, 2].map((q) => list.reduce((x, f) => x + normals[f]![p]! * normals[f]![q]!, 0) + (p === q ? 1e-6 : 0)));
      let a: Vec3 = [0.5, 0.6, 0.62];
      for (let k = 0; k < 6; k++) {
        const next = solve(m, a);
        if (!next) break;
        a = unit(next as unknown as Vec3);
      }
      axis = canonical(usual.find((d) => Math.abs(dot(d, a)) > 0.996) ?? a);
    }
    let c: Vec3 = [0, 0, 0];
    let r = 0;
    const fit = (facets: readonly number[]): Test | null => {
      const all = [...new Set(facets.flatMap(tipsOf))];
      for (let round = 0; ; round++) {
        const [u, v] = across(axis!);
        const at = all.map((q): [number, number] => [dot(P(q), u), dot(P(q), v)]);
        const o = fitCircle(at);
        if (!o || o.r > mesh.size) return null;
        c = [0, 1, 2].map((k) => u[k]! * o.x + v[k]! * o.y) as unknown as Vec3;
        r = o.r;
        const off = (x: number, y: number): number => Math.hypot(x - o.x, y - o.y) - o.r;
        const worst = Math.max(...at.map((q) => Math.abs(off(...q))));
        if (worst > noise && round < 4) {
          // Achse nachstellen: So weit kippen und schieben, dass die Ecken möglichst gleich weit entfernt liegen.
          const middle = all.reduce((x, q) => x + dot(P(q), axis!), 0) / all.length;
          const turned = solve(
            at.map(([x, y], i) => {
              const d = Math.hypot(x - o.x, y - o.y) || 1;
              const [ex, ey, t] = [(x - o.x) / d, (y - o.y) / d, dot(P(all[i]!), axis!) - middle];
              return [t * ex, t * ey, ex, ey, 1];
            }),
            at.map((q) => off(...q)),
          );
          if (!turned || Math.hypot(turned[0]!, turned[1]!) > 0.3) return null;
          axis = canonical(unit([0, 1, 2].map((k) => axis![k]! + u[k]! * turned[0]! + v[k]! * turned[1]!) as unknown as Vec3));
          continue;
        }
        return (x) => strip(x, u, v).every((q) => Math.abs(off(...q)) <= slack) && cornersOf(x).every((q) => Math.abs(off(dot(P(q), u), dot(P(q), v))) <= slack + sagitta) && Math.abs(dot(normals[x]!, axis!)) < 0.2;
      }
    };
    slack = noise;
    sagitta = noise;
    const grown = axis && grow(list, fit);
    // Ein paar Ecken liegen immer auf irgendeinem Kreis; erst viele beweisen ihn.
    if (!grown || new Set(grown.flatMap(cornersOf)).size < 10 || around(grown, axis!, c).places < 5 || !round(grown, axis!, c, r)) for (const f of list) failed[f]!++;
  };

  /** Senkungen, Fasen und Hohlkehlen sitzen auf der Achse eines schon gefundenen Zylinders. Halbmesser über Höhe ergibt dort eine Gerade oder einen Kreis. */
  const turned = (seed: number, { axis, at }: Round): boolean => {
    const list = [seed];
    for (let k = 0; k < list.length && list.length < 10; k++) for (const l of links[list[k]!]!) if (l.cos >= SMOOTH && l.cos < 0.9999999 && owner[l.to]! < 0 && !list.includes(l.to)) list.push(l.to);
    if (list.length < 4) return false;
    const on = (q: number): [number, number] => {
      const t = dot(P(q), axis);
      return [Math.hypot(...minus(minus(P(q), at), axis.map((x) => x * t) as unknown as Vec3)), t];
    };
    let line: number[] | null = null;
    let arc: Circle | null = null;
    slack = noise * 2;
    sagitta = noise;
    const fit = (facets: readonly number[]): Test | null => {
      const p = [...new Set(facets.flatMap(tipsOf))].map(on);
      const middle = p.reduce((x, q) => x + q[1], 0) / p.length;
      const s = solve(p.map((q) => [q[1] - middle, 1]), p.map((q) => q[0]));
      line = s && [s[0]!, s[1]! - s[0]! * middle];
      const tilt = line && Math.hypot(1, line[0]!);
      let off = (q: number): number => Math.abs(on(q)[0] - line![0]! * on(q)[1] - line![1]!) / tilt!;
      arc = null;
      if (!line || p.some((q) => Math.abs(q[0] - line![0]! * q[1] - line![1]!) / tilt! > slack)) {
        arc = fitCircle(p);
        if (!arc || arc.r > mesh.size) return null;
        off = (q) => Math.abs(Math.hypot(on(q)[0] - arc!.x, on(q)[1] - arc!.y) - arc!.r);
      }
      return (f) => tipsOf(f).every((q) => off(q) <= slack) && cornersOf(f).every((q) => off(q) <= slack + sagitta) && Math.abs(dot(normals[f]!, axis)) < 0.9999;
    };
    const facets = grow(list, fit);
    if (!facets || facets.length < 6 || !fit(facets)) return false;
    const [from, to] = span(facets, axis);
    const { sweep, mid } = around(facets, axis, at);
    if (sweep < 20 || to - from < noise * 4) return false;
    const [k, r0] = line!;
    if (arc) {
      const { x, y, r } = arc as Circle;
      const [u, v] = facets.flatMap(tipsOf).map(on).reduce<[number, number]>((m, q) => [m[0] + q[0] - x, m[1] + q[1] - y], [0, 0]);
      const l = Math.hypot(u, v) || 1;
      add(facets, { kind: 'torus', axis, at, r, r2: x, from: y, to: y, sweep, mid, tangent: true, top: [x + (u / l) * r, y + (v / l) * r] });
    }
    else add(facets, { kind: 'cone', axis, at, r: k! * from + r0!, r2: k! * to + r0!, from, to, sweep, mid, tangent: false });
    return true;
  };

  /** Paare gegenüberliegender Nachbarn, über die die Fläche gleichmäßig weiterbiegt. */
  const through = function* (g: number): Generator<[Link, Link]> {
    if (owner[g]! >= 0) return;
    const smooth = links[g]!.filter((l) => l.cos >= SMOOTH && l.cos < 0.9999999 && owner[l.to]! < 0);
    if (smooth.length > 12) return;
    for (const [i, e1] of smooth.entries())
      for (const e2 of smooth.slice(i + 1)) {
        if (owner[g]! >= 0) return;
        const [a1, a2] = [Math.acos(Math.min(1, e1.cos)), Math.acos(Math.min(1, e2.cos))];
        if (Math.max(a1, a2) > 2.2 * Math.min(a1, a2)) continue;
        if (dot(cross(normals[e1.to]!, normals[g]!), cross(normals[g]!, normals[e2.to]!)) <= 0) continue;
        yield [e1, e2];
      }
  };
  for (let g = 0; g < total; g++) {
    if ((g & 0x3ff) === 0) yield 0.5 + (0.2 * g) / total;
    for (const [e1, e2] of through(g)) if (cylinder(e1.to, g, e2.to, e1, e2)) break;
  }
  for (const f of Uint32Array.from({ length: total }, (_, i) => i).sort((p, q) => areas[q]! - areas[p]!).slice(0, 40)) if (!usual.some((d) => Math.abs(dot(d, normals[f]!)) > 0.99999)) usual.push(normals[f]!);
  for (const r of rounds) if (!usual.some((d) => Math.abs(dot(d, r.axis)) > 0.99999)) usual.push(r.axis);
  // Bei freien Formen passt fast kein Fleck. Dann ist nach einer festen Zahl von Versuchen Schluss, die größten Flächen zuerst.
  let tries = 4000;
  for (const g of Uint32Array.from({ length: total }, (_, i) => i).sort((p, q) => areas[q]! - areas[p]!)) {
    if (owner[g]! >= 0 || failed[g]! > 1 || !links[g]!.some((l) => l.cos >= SMOOTH && l.cos < 0.9999999)) continue;
    if (!tries--) break;
    if ((tries & 0x3f) === 0) yield 0.8 - (0.1 * tries) / 4000;
    patch(g);
  }
  for (let g = 0; g < total; g++) {
    if ((g & 0x3ff) === 0) yield 0.8 + (0.12 * g) / total;
    // Ein Ring ist längs wie quer rund. Seine Achse ist die, um die mehr Streifen laufen.
    let best: Band | null = null;
    for (const [e1, e2] of through(g)) {
      const found = band(e1.to, g, e2.to);
      if (found && (!best || found.facets.length > best.facets.length || (found.facets.length === best.facets.length && found.sweep > best.sweep))) best = found;
    }
    best?.take();
  }

  for (let i = 0; i < rounds.length; i++) {
    const r = rounds[i]!;
    if (r.kind === 'cylinder') for (const f of r.facets) for (const l of links[f]!) if (owner[l.to]! < 0 && Math.abs(dot(normals[l.to]!, r.axis)) < 0.9999) turned(l.to, r);
  }
  const merged = shapes(rounds, noise, (facets, axis, at) => ({ ...around(facets, axis, at), hollow: (r) => hollow(facets, r), beside: () => new Set(facets.flatMap((f) => links[f]!.flatMap((l) => rounds[owner[l.to]!] ?? []))), open: (from, to) => rims(facets, axis, from, to) }));
  // Was glatt in ungeklärte Flächen übergeht, ist ein zufällig passendes Stück einer freien Form.
  const known = new Set(merged.flatMap((r) => r.facets));
  const loose = (r: Round): boolean =>
    r.facets.some((f) =>
      links[f]!.some((l) => {
        if (l.cos <= SMOOTH || l.cos >= 0.9998 || known.has(l.to)) return false;
        // Nur Kanten rundum zählen. Längs endet ein Bogen oft glatt in einer Ebene.
        return Math.abs(dot(unit(minus(P(l.a), P(l.b))), unit(cross(r.axis, minus(P(l.a), r.at))))) > 0.5;
      }),
    );
  for (let i = merged.length - 1; i >= 0; i--) {
    const r = merged[i]!;
    // Eine Fase oder Senkung sitzt auf einem Zylinder oder ist selbst ein großer Teil der Form.
    const alone = (): boolean => r.kind === 'cone' && r.to - r.from < mesh.size * 0.05 && !merged.some((o) => o !== r && same(o.axis, r.axis, 2e-3) && same(o.at, r.at, noise * 8));
    // Fast flache Kegel sind Dellen in freien Formen.
    const flat = r.kind === 'cone' && r.to - r.from < Math.abs(r.r - r.r2) * 0.1;
    if (flat || (r.kind !== 'torus' && loose(r)) || alone()) merged.splice(i, 1);
  }
  link(merged, links.map((l) => l.map((x) => x.to)));

  const flats: Flat[] = [];
  for (let f = 0; f < total; f++) {
    if (owner[f]! >= 0 || areas[f]! < mesh.size * mesh.size * 1e-6) continue;
    flats.push({ n: normals[f]!, d: dot(normals[f]!, P(tri[members[start[f]!]! * 3]!)), area: areas[f]!, points: cornersOf(f).map(P), facet: f });
  }
  return { flats, rounds: merged };
}

const same = (a: Vec3, b: Vec3, by: number): boolean => Math.hypot(...minus(a, b)) <= by;

/** Setzt Bänder zu Verrundungen zusammen und gibt Stücken derselben Fläche einen gemeinsamen Eintrag. */
function shapes(found: readonly Round[], noise: number, measure: (facets: readonly number[], axis: Vec3, at: Vec3) => { sweep: number; mid: Vec3; hollow: (r: Round) => boolean; beside: () => Set<Round>; open: (from: number, to: number) => [boolean, boolean] }): Round[] {
  const fine = noise * 6;
  const out: Round[] = [];
  const bands = found.filter((r) => r.kind === 'cone');
  const taken = new Set<Round>();
  const meets = (a: Round, b: Round): boolean => !taken.has(b) && a !== b && same(a.axis, b.axis, 2e-3) && same(a.at, b.at, fine * 4) && Math.abs(a.sweep - b.sweep) < 25 && (a.sweep > 330 || dot(a.mid, b.mid) > 0.9);
  for (const first of bands) {
    if (taken.has(first)) continue;
    // Bänder um dieselbe Achse aneinanderreihen: Halbmesser über Höhe ergibt das Profil.
    const line: [number, number][] = [[first.r, first.from], [first.r2, first.to]];
    const rows: Round[] = [first];
    taken.add(first);
    for (const end of [1, 0])
      for (;;) {
        const tip = end ? line.at(-1)! : line[0]!;
        const last = end ? rows.at(-1)! : rows[0]!;
        const near = ([r, t]: readonly [number, number]): boolean => Math.hypot(r - tip[0], t - tip[1]) <= fine * 3;
        const next = [...measure(last.facets, last.axis, last.at).beside()].find((b) => b.kind === 'cone' && meets(last, b) && (near([b.r, b.from]) || near([b.r2, b.to])));
        if (!next) break;
        taken.add(next);
        const far: [number, number] = near([next.r, next.from]) ? [next.r2, next.to] : [next.r, next.from];
        line.splice(end ? line.length : 0, 0, far);
        rows.splice(end ? rows.length : 0, 0, next);
      }
    const arcs = arcsOf(line, noise * 3);
    for (const a of arcs) {
      const part = rows.slice(a.from, a.to);
      const facets = part.flatMap((r) => r.facets);
      const base = part.reduce((m, r) => (r.facets.length > m.facets.length ? r : m));
      const m = measure(facets, base.axis, base.at);
      const ring: Round = { ...base, kind: 'torus', r: a.r, r2: a.x, from: a.y, to: a.y, sweep: m.sweep, mid: m.mid, tangent: a.tangent, top: line[(a.from + a.to) >> 1]!, facets };
      out.push({ ...ring, hollow: m.hollow(ring) });
    }
    for (const [i, r] of rows.entries()) {
      if (arcs.some((a) => i >= a.from && i < a.to)) continue;
      // Ein Stück eines freien Profils ist kein Kegel: Dort geht die Krümmung nach beiden Seiten weiter.
      const bend = (j: number): number => (line[j - 1] && line[j + 1] ? turn(line[j - 1]!, line[j]!, line[j + 1]!) : 180);
      const loose = (j: number, k: number): boolean => bend(j) < 31 && !arcs.some((a) => k >= a.from && k < a.to) && k >= 0 && k < rows.length;
      const long = Math.hypot(line[i + 1]![0] - line[i]![0], line[i + 1]![1] - line[i]![1]);
      const beside = (k: number): number => (line[k] && line[k + 1] ? Math.hypot(line[k + 1]![0] - line[k]![0], line[k + 1]![1] - line[k]![1]) : 0);
      if ((loose(i, i - 1) && beside(i - 1) * 4 > long) || (loose(i + 1, i + 1) && beside(i + 1) * 4 > long)) continue;
      out.push(Math.abs(r.r - r.r2) <= noise * 6 ? { ...r, kind: 'cylinder', r: (r.r + r.r2) / 2, r2: (r.r + r.r2) / 2, tangent: r.sweep < 330 } : r);
    }
  }
  // Durchbrochene Flächen kommen in Stücken; zusammen ergeben sie wieder eine.
  const whole: Round[] = [];
  for (const r of [...found.filter((x) => x.kind !== 'cone'), ...out]) {
    const twin = whole.find((w) => w.kind === r.kind && (w.kind !== 'cone' || r.facets.length > 7) && w.hollow === r.hollow && Math.abs(w.r - r.r) <= fine && Math.abs(w.r2 - r.r2) <= fine && same(w.axis, r.axis, 2e-3) && same(w.at, r.at, fine * 2) && (w.kind === 'cylinder' ? r.from <= w.to + fine && w.from <= r.to + fine : Math.abs(w.from - r.from) <= fine));
    if (!twin) {
      whole.push({ ...r });
      continue;
    }
    twin.facets = [...twin.facets, ...r.facets];
    [twin.from, twin.to] = [Math.min(twin.from, r.from), Math.max(twin.to, r.to)];
    const m = measure(twin.facets, twin.axis, twin.at);
    Object.assign(twin, { sweep: m.sweep, mid: m.mid, open: m.open(twin.from, twin.to), tangent: twin.tangent && r.tangent });
  }
  return whole;
}

const turn = (a: readonly [number, number], b: readonly [number, number], c: readonly [number, number]): number => {
  const d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * RAD;
};

/** Kreisbögen in einem Streckenzug. `from`/`to` zählen Strecken. */
export function arcsOf(p: readonly (readonly [number, number])[], tolerance: number): (Circle & { from: number; to: number; tangent: boolean })[] {
  const out: (Circle & { from: number; to: number; tangent: boolean })[] = [];
  for (let i = 0; i + 3 < p.length; ) {
    let best: Circle | null = null;
    let end = i;
    for (let j = i + 3; j < p.length; j++) {
      if (turn(p[j - 2]!, p[j - 1]!, p[j]!) > 31 || turn(p[j - 3]!, p[j - 2]!, p[j - 1]!) > 31) break;
      const c = fitCircle(p.slice(i, j + 1));
      if (!c || p.slice(i, j + 1).some((q) => Math.abs(Math.hypot(q[0] - c.x, q[1] - c.y) - c.r) > tolerance)) break;
      [best, end] = [c, j];
    }
    if (!best) {
      i++;
      continue;
    }
    const step = Math.hypot(p[i + 1]![0] - p[i]![0], p[i + 1]![1] - p[i]![1]);
    let sweep = 0;
    for (let k = i; k < end; k++) sweep += 2 * Math.asin(Math.min(1, Math.hypot(p[k + 1]![0] - p[k]![0], p[k + 1]![1] - p[k]![1]) / (2 * best.r))) * RAD;
    // Danach geht die Krümmung in kleinen Schritten anders weiter: freie Form.
    const free = (a: number, b: number, c: number): boolean => {
      const [u, v, w] = [p[a], p[b], p[c]];
      if (!u || !v || !w) return false;
      const bend = turn(u, v, w);
      return bend < 31 && Math.hypot(w[0] - v[0], w[1] - v[1]) < step * 3 && bend > (step / best!.r) * RAD * 0.75;
    };
    if (sweep < 20 || free(i + 1, i, i - 1) || free(end - 1, end, end + 1)) {
      i++;
      continue;
    }
    out.push({ ...best, from: i, to: end, tangent: true });
    i = end;
  }
  return out;
}

/** Rundungen mit gleichem Halbmesser, die sich berühren, bilden eine Kette: Eine Kante wird einmal bemaßt. */
function link(rounds: Round[], near: readonly (readonly number[])[]): void {
  const of = new Map<number, number>();
  for (const [i, r] of rounds.entries()) for (const f of r.facets) of.set(f, i);
  let chain = 0;
  for (const [i, r] of rounds.entries()) {
    if (r.chain >= 0) continue;
    r.chain = chain;
    const todo = [i];
    for (const k of todo)
      for (const f of rounds[k]!.facets)
        for (const g of near[f]!) {
          const j = of.get(g);
          const o = j === undefined ? undefined : rounds[j]!;
          if (!o || o.chain >= 0 || o.kind === 'cone' || r.kind === 'cone' || Math.abs(o.r - r.r) > r.r * 0.002) continue;
          o.chain = chain;
          todo.push(j!);
        }
    chain++;
  }
}
