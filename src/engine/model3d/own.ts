import type { Job } from '../job.ts';
import { type Camera, cameraAt, center, dot, minus, plus, unit, VIEWS, type Vec3 } from './camera.ts';
import { features } from './features.ts';
import type { Ortho } from './layout.ts';
import { hash, type Measure, measures, nice, type Spot } from './measures.ts';
import type { Mesh } from './mesh.ts';

/**
 * Eigene Maße: Woran sich eins festhält, steht in Modellkoordinaten im Projekt. Beim Zeichnen rastet es wieder an Ecken,
 * Kanten und Kreisen des Modells ein und wird dort gemessen. Es überlebt so jeden Maßstab und jedes Papier.
 */

export interface Target {
  view: Ortho;
  kind: 'circle' | 'edge' | 'point';
  /** Mitte, Punkt oder Anfang der Kante. */
  a: Vec3;
  /** Ende der Kante. */
  b: Vec3;
  /** Lage in der Ansicht in Modell-mm, von der Mitte aus. */
  p: [number, number];
  q: [number, number];
  spot?: Spot;
}
export type Cams = Record<Ortho, Camera>;
export const camsOf = (method: 'first' | 'third'): Cams => {
  const [yaw, pitch] = method === 'first' ? VIEWS.left : VIEWS.right;
  return { front: cameraAt(...VIEWS.front), side: cameraAt(yaw, pitch), top: cameraAt(...VIEWS.top) };
};

export const ORTHO = ['front', 'side', 'top'] as const;
const MOST = 3000;
/** Ab diesem Knick zählt eine Kante; darunter sind es die Streifen einer Rundung. */
const SHARP = 32;
const memo = new WeakMap<Mesh, Map<string, Target[]>>();

/** Alles, woran ein eigenes Maß einrasten kann. */
export function* targets(mesh: Mesh, cams: Cams): Job<Target[]> {
  const key = String(cams.side.toward);
  const of = memo.get(mesh) ?? new Map<string, Target[]>();
  memo.set(mesh, of);
  const old = of.get(key);
  if (old) return old;
  const { rounds } = yield* features(mesh);
  const { axes } = yield* measures(mesh, cams);
  const edges = yield* straight(mesh);
  const mid = center(mesh);
  const step = Math.max(1e-6, mesh.size * 1e-5);
  const out: Target[] = [];
  for (const view of ORTHO) {
    const cam = cams[view];
    const flat = (c: Vec3): [number, number] => {
      const d = minus(c, mid);
      return [dot(d, cam.right), -dot(d, cam.up)];
    };
    const known = new Set<string>();
    const round = (n: readonly number[]): string => n.map((v) => Math.round(v / step)).join(' ');
    const add = (kind: Target['kind'], a: Vec3, b: Vec3, spot?: Spot): void => {
      let [p, q] = [flat(a), flat(b)];
      if (kind === 'edge' && (p[0] > q[0] + step || (Math.abs(p[0] - q[0]) <= step && p[1] > q[1]))) [a, b, p, q] = [b, a, q, p];
      const id = `${kind} ${round([...p, ...q, ...(spot ? [spot.r, ...(spot.mid ?? [])] : [])])}`;
      if (known.has(id)) return;
      known.add(id);
      out.push({ view, kind, a, b, p, q, ...(spot && { spot }) });
      // Auch die Mitte eines Bogens lässt sich greifen.
      if (spot) add('point', a, a);
    };
    for (const r of rounds) {
      const look = Math.abs(dot(r.axis, cam.toward));
      const whole = r.sweep >= 360;
      const on = (t: number): Vec3 => plus(r.at, scaled(r.axis, t));
      if (r.kind !== 'torus' && look > 0.9999) {
        const front = dot(r.axis, cam.toward) > 0;
        for (const [radius, t] of r.kind === 'cone' ? ([[r.r, r.from], [r.r2, r.to]] as const) : ([[r.r, front ? r.to : r.from]] as const))
          if (radius > mesh.size * 1e-4) add('circle', on(t), on(t), { c: on(t), r: radius, axis: r.axis, mid: whole ? null : r.mid, half: whole ? 180 : r.sweep / 2 });
      }
      // Eine umlaufende Rundung ist von der Seite als Bogen am Umriss zu sehen.
      if (r.kind === 'torus' && look < 1e-3 && r.top) {
        const side = unit([cam.toward[1] * r.axis[2] - cam.toward[2] * r.axis[1], cam.toward[2] * r.axis[0] - cam.toward[0] * r.axis[2], cam.toward[0] * r.axis[1] - cam.toward[1] * r.axis[0]]);
        for (const s of [1, -1]) {
          const out = scaled(side, s);
          if (!whole && dot(out, r.mid) < Math.cos((r.sweep * Math.PI) / 360) - 1e-3) continue;
          const c = plus(on(r.from), scaled(out, r.r2));
          add('circle', c, c, { c, r: r.r, axis: cam.toward, mid: unit(plus(scaled(out, r.top[0] - r.r2), scaled(r.axis, r.top[1] - r.from))), half: 45 });
        }
      }
    }
    const lines = edges.map(([a, b]) => ({ a, b, l: Math.hypot(flat(b)[0] - flat(a)[0], flat(b)[1] - flat(a)[1]) }));
    for (const x of axes) if (x.to > x.from && Math.abs(dot(x.axis, cam.toward)) < 1e-3) lines.push({ a: along(x.c, x.axis, x.from), b: along(x.c, x.axis, x.to), l: x.to - x.from });
    lines.sort((a, b) => b.l - a.l);
    for (const { a, b, l } of lines.slice(0, MOST)) {
      if (l > mesh.size * 1e-3) add('edge', a, b);
      for (const c of [a, b]) add('point', c, c);
      if (l > mesh.size * 0.02) add('point', scaled(plus(a, b), 0.5), scaled(plus(a, b), 0.5));
    }
    for (const x of axes) if (Math.abs(dot(x.axis, cam.toward)) > 0.9999) add('point', x.c, x.c);
    yield 0.95;
  }
  of.set(key, out);
  return out;
}
const scaled = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const along = (c: Vec3, axis: Vec3, t: number): Vec3 => plus(c, scaled(axis, t - dot(c, axis)));

/** Gerade scharfe Kanten, über Teilstücke hinweg. Sehnen eines Kreises gehören nicht dazu. */
function* straight(m: Mesh): Job<[Vec3, Vec3][]> {
  const at = (i: number): Vec3 => [m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!];
  const sharp: number[] = [];
  for (let e = 0; e < m.edge.a.length; e++) if (m.edge.bend[e]! > SHARP) sharp.push(e);
  // In einem zerlegten Netz ist jede Kante scharf; dort ist nichts zu greifen.
  if (sharp.length > 300_000) return [];
  const touching = new Map<number, number[]>();
  for (const e of sharp)
    for (const v of [m.edge.a[e]!, m.edge.b[e]!]) {
      const old = touching.get(v);
      if (old) old.push(e);
      else touching.set(v, [e]);
    }
  const used = new Set<number>();
  const other = (e: number, v: number): number => (m.edge.a[e] === v ? m.edge.b[e]! : m.edge.a[e]!);
  const out: [Vec3, Vec3][] = [];
  let n = 0;
  for (const e of sharp) {
    if (++n % 20_000 === 0) yield 0.9;
    if (used.has(e)) continue;
    used.add(e);
    const ends = [m.edge.a[e]!, m.edge.b[e]!];
    const start = minus(at(ends[1]!), at(ends[0]!));
    const dir = unit(start);
    for (const i of [0, 1] as const)
      for (;;) {
        const v = ends[i]!;
        const next = touching.get(v)!.find((x) => !used.has(x) && Math.abs(dot(unit(minus(at(other(x, v)), at(v))), dir)) > 1 - 1e-7 && dot(minus(at(other(x, v)), at(v)), dir) > 0 === (i === 1));
        if (next === undefined) break;
        used.add(next);
        ends[i] = other(next, v);
      }
    const [a, b] = [at(ends[0]!), at(ends[1]!)];
    const l = Math.hypot(...minus(b, a));
    if (l < m.size * 4e-3) continue;
    const chord = ends.some((v) =>
      touching.get(v)!.some((x) => {
        const d = minus(at(other(x, v)), at(v));
        const k = Math.hypot(...d);
        const turn = Math.abs(dot(d, dir)) / (k || 1);
        return turn < 0.99996 && turn > 0.85 && k > l * 0.35 && k < l * 2.8;
      }),
    );
    if (!chord) out.push([a, b]);
  }
  return out;
}

/* --- Schreibweise im Projekt --- */

/** Bezug eines Maßes: ein Punkt, eine Kante oder ein Kreis mit Halbmesser. */
export type Ref = { kind: 'point'; a: Vec3 } | { kind: 'edge'; a: Vec3; b: Vec3 };
export type Own = { view: Ortho; type: 'diameter' | 'radius'; c: Vec3; r: number } | { view: Ortho; type: 'between'; refs: [Ref, Ref] };

export const MOST_OWN = 40;
/** ⌀ und R derselben Stelle haben dieselbe Kennung: Umschalten behält Lage und Auswahl. */
export const ownId = (line: string): string => `o${hash(line.replace(/^(.)[dr]/, '$1c'))}`;
const LETTER = { f: 'front', s: 'side', t: 'top' } as const;
const NUMBER = String.raw`-?\d{1,7}(?:\.\d{1,4})?`;
const LINE = new RegExp(`^([fst])(?:([dr])((?: ${NUMBER}){4})|l((?: (?:p(?: ${NUMBER}){3}|e(?: ${NUMBER}){6})){2}))$`);
const digits = (v: readonly number[]): string => v.map((x) => String(Math.round(x * 1000) / 1000 || 0)).join(' ');
export function formatOwn(o: Own): string {
  if (o.type !== 'between') return `${o.view[0]}${o.type[0]} ${digits([...o.c, o.r])}`;
  return `${o.view[0]}l ${o.refs.map((r) => (r.kind === 'point' ? `p ${digits(r.a)}` : `e ${digits([...r.a, ...r.b])}`)).join(' ')}`;
}
/** Nimmt nur, was die eigene Schreibweise genau trifft; alles andere aus einer Projektdatei fällt weg. */
export function parseOwn(text: string): { id: string; line: string; own: Own }[] {
  const out = new Map<string, { id: string; line: string; own: Own }>();
  for (const line of text.split('\n')) {
    if (out.size >= MOST_OWN) break;
    const m = LINE.exec(line);
    if (!m) continue;
    const view = LETTER[m[1] as 'f' | 's' | 't'];
    const vec = (n: readonly number[]): Vec3 => [n[0]!, n[1]!, n[2]!];
    const numbers = (s: string): number[] => s.trim().split(' ').map(Number);
    let own: Own;
    if (m[2]) {
      const n = numbers(m[3]!);
      own = { view, type: m[2] === 'd' ? 'diameter' : 'radius', c: vec(n), r: n[3]! };
    } else {
      const refs = [...m[4]!.matchAll(/([pe])((?: -?[\d.]+)+)/g)].map(([, k, s]): Ref => {
        const n = numbers(s!);
        return k === 'p' ? { kind: 'point', a: vec(n) } : { kind: 'edge', a: vec(n), b: vec(n.slice(3)) };
      });
      own = { view, type: 'between', refs: refs as [Ref, Ref] };
    }
    const id = ownId(line);
    out.set(id, { id, line, own });
  }
  return [...out.values()];
}

/* --- Messen --- */

const LOST = { value: 0, text: '', shape: null };
/** Misst am Modell. `null`: Dort ist nichts mehr, etwa nach einem Wechsel der Datei. */
export function measureOwn(own: Own, all: readonly Target[], cams: Cams, size: number): Pick<Measure, 'kind' | 'value' | 'text' | 'shape'> | null {
  const cam = cams[own.view];
  const flat = (v: Vec3): [number, number] => [dot(v, cam.right), -dot(v, cam.up)];
  const off = (a: Vec3, b: Vec3): number => Math.hypot(...flat(minus(a, b)));
  const reach = Math.max(0.01, size * 1e-3);
  const best = <T,>(list: readonly T[], far: (t: T) => number): T | null => {
    let [found, least]: [T | null, number] = [null, reach];
    for (const t of list) {
      const d = far(t);
      if (d < least) [found, least] = [t, d];
    }
    return found;
  };
  const here = all.filter((t) => t.view === own.view);
  const noise = Math.max(0.003, size * 3e-6);
  if (own.type !== 'between') {
    const spot = best(here.filter((t) => t.kind === 'circle'), (t) => off(t.a, own.c) + Math.abs(t.spot!.r - own.r))?.spot;
    if (!spot) return null;
    const value = nice(own.type === 'diameter' ? 2 * spot.r : spot.r, noise);
    return { kind: own.type, value, text: `${own.type === 'diameter' ? '⌀' : 'R'}${value}`, shape: { type: 'note', line: 0, spots: [spot] } };
  }
  const found = own.refs.map((r) => (r.kind === 'point' ? best(here.filter((t) => t.kind === 'point'), (t) => off(t.a, r.a)) : best(here.filter((t) => t.kind === 'edge'), (t) => Math.min(Math.max(off(t.a, r.a), off(t.b, r.b)), Math.max(off(t.a, r.b), off(t.b, r.a))))));
  let [one, two] = found;
  if (!one || !two) return null;
  const straightLine = (a: Vec3, b: Vec3, ends: readonly [readonly Vec3[], readonly Vec3[]]): Pick<Measure, 'kind' | 'value' | 'text' | 'shape'> | null => {
    const [x, y] = flat(minus(b, a));
    const value = nice(Math.hypot(x, y), noise);
    if (value < 0.01) return null;
    const level = Math.abs(y) < 1e-3 ? cam.right : Math.abs(x) < 1e-3 ? cam.up : null;
    const axis = level && ([0, 1, 2] as const).find((k) => Math.abs(level[k]) > 0.999);
    return { kind: 'distance', value, text: `${value}`, shape: axis !== null && axis !== undefined ? { type: 'linear', axis, a: ends[0], b: ends[1] } : { type: 'direct', a, b } };
  };
  if (one.kind === 'point' && two.kind === 'point') return straightLine(one.a, two.a, [[one.a], [two.a]]);
  if (one.kind === 'point') [one, two] = [two, one];
  const [u, v] = [flat(minus(one.b, one.a)), flat(minus(two.b, two.a))];
  const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
  /** Fußpunkt auf der ersten Kante. */
  const foot = (p: Vec3): Vec3 => {
    const d = flat(minus(p, one!.a));
    return plus(one!.a, scaled(minus(one!.b, one!.a), (d[0] * u[0] + d[1] * u[1]) / lu ** 2));
  };
  if (two.kind === 'point') return straightLine(foot(two.a), two.a, [[one.a, one.b], [two.a]]);
  const sine = (u[0] * v[1] - u[1] * v[0]) / (lu * lv);
  if (Math.abs(sine) < 2e-3) {
    const half = scaled(plus(two.a, two.b), 0.5);
    return straightLine(foot(half), half, [[one.a, one.b], [two.a, two.b]]);
  }
  // Scheitel ist der Schnittpunkt; gemessen wird zwischen den Schenkeln, die von ihm weg zeigen.
  const d = flat(minus(two.a, one.a));
  const at = plus(one.a, scaled(minus(one.b, one.a), (d[0] * v[1] - d[1] * v[0]) / (lu * lv) / sine));
  const away = (t: Target): Vec3 => (off(t.a, at) > off(t.b, at) ? t.a : t.b);
  const [p, q] = [away(one), away(two)].map((c) => {
    const [x, y] = flat(minus(c, at));
    return unit(plus(scaled(cam.right, x), scaled(cam.up, -y)));
  }) as [Vec3, Vec3];
  const value = nice((Math.acos(Math.max(-1, Math.min(1, dot(p, q)))) * 180) / Math.PI, 0.03);
  return { kind: 'angle', value, text: `${value}°`, shape: { type: 'angle', at, u: p, v: q, reach: off(away(two), at) } };
}

/** Eigene Maße fürs Blatt; was am Modell nichts mehr findet, behält seinen Platz in der Liste. */
export function* ownMeasures(mesh: Mesh, text: string, cams: Cams): Job<{ found: Measure[]; lost: string[] }> {
  const list = parseOwn(text);
  if (!list.length) return { found: [], lost: [] };
  const all = yield* targets(mesh, cams);
  const found: Measure[] = [];
  const lost: string[] = [];
  for (const { id, own } of list) {
    const m = measureOwn(own, all, cams, mesh.size) ?? LOST;
    if (m.shape) found.push({ ...(m as Pick<Measure, 'kind' | 'value' | 'text' | 'shape'>), id, what: 'own', count: 1, view: own.view, rank: -1 });
    else lost.push(id);
  }
  return { found, lost };
}
