import type { Job } from '../job.ts';
import type { Lang } from '../types.ts';
import { type Camera, center, dot, minus, plus, type Vec3 } from './camera.ts';
import { features, type Flat, type Round } from './features.ts';
import type { Mesh } from './mesh.ts';
import { makeScene, type Scene } from './scene.ts';

/** Leitet aus den erkannten Formen die Maße einer technischen Zeichnung ab, jedes einmal und in der Ansicht, die es am besten zeigt. */

export type View = 'front' | 'side' | 'top';
export type Kind = 'outer' | 'diameter' | 'radius' | 'distance' | 'depth' | 'angle';
/** Wofür das Maß steht; die Oberfläche macht daraus Wörter. */
export type What = 'width' | 'length' | 'height' | 'hole' | 'boss' | 'bore' | 'sink' | 'cone' | 'ring' | 'outside' | 'inside' | 'ball' | 'place' | 'step' | 'blind' | 'boreDepth' | 'chamfer' | 'slope' | 'own';

export type Shape =
  /** Abstand entlang einer Achse des Modells. Zu jedem Ende mehrere Punkte, an denen die Hilfslinie beginnen darf. */
  | { type: 'linear'; axis: 0 | 1 | 2; a: readonly Vec3[]; b: readonly Vec3[]; mark?: [boolean, boolean] }
  /** Freier Abstand zweier Punkte, wie er in der Ansicht zu sehen ist. */
  | { type: 'direct'; a: Vec3; b: Vec3 }
  /** Hinweislinie auf einen Kreis oder Bogen; `spots` sind gleichwertige Stellen. */
  | { type: 'note'; spots: readonly Spot[]; line: number }
  | { type: 'angle'; at: Vec3; u: Vec3; v: Vec3; reach: number };

export interface Spot {
  c: Vec3;
  /** 0 = der Punkt selbst. */
  r: number;
  /** Achse, damit ein schräg gesehener Kreis seine Ellipse behält. */
  axis: Vec3;
  /** Mitte und halbe Weite des Bogens, null = rundum. */
  mid: Vec3 | null;
  half: number;
}

export interface Measure {
  id: string;
  kind: Kind;
  what: What;
  /** Wert in mm oder Grad. */
  value: number;
  count: number;
  /** Beschriftung mit Punkt als Komma und Platzhaltern für gezeichnete Zeichen. */
  text: string;
  view: View;
  shape: Shape;
  /** Kleiner ist wichtiger. */
  rank: number;
  /** Maße mit derselben Hinweislinie. */
  group?: string;
  /** Von Hand gesetzte Lage: innerhalb der Ansicht −1..1, außerhalb kommt je 100 mm eins dazu. */
  put?: readonly [number, number] | null;
}

/** Runde Mitten für Mittenkreuze und Mittellinien. */
export interface Axis {
  c: Vec3;
  axis: Vec3;
  r: number;
  from: number;
  to: number;
}

export interface Measures {
  list: Measure[];
  axes: Axis[];
}

const AXES = [0, 1, 2] as const;
type Ax = (typeof AXES)[number];
const E: readonly Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** Die Achse, auf die man in der Ansicht schaut. */
const LOOK: Record<View, Ax> = { front: 1, side: 0, top: 2 };
const VIEW_OF: readonly View[] = ['side', 'front', 'top'];

/** Glatte Werte, wenn die Abweichung im Rauschen liegt, sonst zwei Stellen. */
export const nice = (v: number, noise = 0.003): number => {
  for (const k of [1, 10]) if (Math.abs(Math.round(v * k) / k - v) <= noise) return Math.round(v * k) / k;
  return Math.round(v * 100) / 100;
};
export const localText = (text: string, lang: Lang): string => (lang === 'de' ? text.replaceAll('.', ',') : text);

export const hash = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36).padStart(7, '0').slice(-6);
};
const near = (a: number, b: number, by = 0.02): boolean => Math.abs(a - b) <= by;
const along = (a: Vec3): Ax | null => AXES.find((k) => Math.abs(a[k]) > 0.99999) ?? null;
const times = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

const memo = new WeakMap<Mesh, Map<string, Measures>>();

export function* measures(mesh: Mesh, cams: Record<View, Camera>): Job<Measures> {
  // Die Seitenansicht hängt an der Projektionsmethode, alles andere am Modell.
  const key = String(cams.side.toward);
  const of = memo.get(mesh) ?? new Map<string, Measures>();
  memo.set(mesh, of);
  const old = of.get(key);
  if (old) return old;
  const found = yield* derive(mesh, cams);
  of.set(key, found);
  return found;
}

function* derive(mesh: Mesh, cams: Record<View, Camera>): Job<Measures> {
  const { flats, rounds } = yield* features(mesh);
  const { min, max } = mesh;
  const size = AXES.map((k) => max[k] - min[k]) as [number, number, number];
  const noise = Math.max(0.003, mesh.size * 3e-6);
  const val = (v: number): number => nice(v, noise);
  const list: Measure[] = [];
  const taken = new Set<string>();
  const add = (m: Omit<Measure, 'id' | 'count'> & { count?: number; key: readonly (number | string)[] }): void => {
    const { key, count = 1, ...rest } = m;
    if (!(m.value > 0)) return;
    let id = m.kind[0]! + hash([m.what, ...key.map((k) => (typeof k === 'number' ? Math.round(k * 50) : k))].join('|'));
    while (taken.has(id)) id += 'x';
    taken.add(id);
    list.push({ ...rest, id, count });
  };
  const scenes = new Map<View, Scene>();
  for (const v of ['front', 'side', 'top'] as const) scenes.set(v, yield* makeScene(mesh, cams[v], 1));
  const mid = center(mesh);
  const project = (p: Vec3, v: View): Vec3 => {
    const d = minus(p, mid);
    return [dot(d, cams[v].right), -dot(d, cams[v].up), dot(d, cams[v].toward)];
  };
  /** Anteil der Punkte, die man in dieser Ansicht sieht. */
  const seen = (points: readonly Vec3[], v: View): number => {
    const some = points.length > 24 ? points.filter((_, i) => i % Math.ceil(points.length / 24) === 0) : points;
    const { occluder, eps } = scenes.get(v)!;
    const step = mesh.size * 1e-4;
    let n = 0;
    for (const p of some) {
      const [x, y, d] = project(p, v);
      // Eine kurze Strecke statt eines Punkts: Genau auf einer Kante entscheidet sonst der Zufall.
      const shut = occluder.hidden(x - step, y - step, d + eps * 8, x + step, y + step, d + eps * 8).reduce((s, [a, b]) => s + b - a, 0);
      n += 1 - Math.min(1, shut);
    }
    return n / Math.max(1, some.length);
  };
  const corner = (k: Ax, end: 'min' | 'max'): Vec3[] => {
    const at = end === 'min' ? min[k] : max[k];
    const out: Vec3[] = [];
    for (let i = 0; i < mesh.pos.length && out.length < 400; i += 3) if (near(mesh.pos[i + k]!, at, noise)) out.push([mesh.pos[i]!, mesh.pos[i + 1]!, mesh.pos[i + 2]!]);
    return out;
  };
  const edge = { min: AXES.map((k) => corner(k, 'min')), max: AXES.map((k) => corner(k, 'max')) };

  const full = rounds.filter((r) => r.kind !== 'torus' && r.sweep === 360);
  const lineOf = (r: Round): string => [...r.axis, ...r.at].map((v) => Math.round(v * 25)).join(' ');

  // Außenmaße. Ist der ganze Umriss rund, genügt ein Durchmesser statt zweier gleicher Seiten.
  const disc = full.find((r) => {
    const k = along(r.axis);
    return k !== null && !r.hollow && AXES.every((o) => o === k || (near(size[o], 2 * r.r) && near(r.at[o], mid[o])));
  });
  const discAxis = disc ? along(disc.axis) : null;
  const NAMES = ['width', 'length', 'height'] as const;
  const OUTER: readonly View[] = ['front', 'side', 'front'];
  for (const k of AXES) {
    const round = discAxis !== null && k !== discAxis;
    if (round && AXES.some((o) => o < k && o !== discAxis)) continue;
    const v = val(size[k]);
    add({ kind: round ? 'diameter' : 'outer', what: NAMES[k], value: v, text: round ? `⌀${v}` : `${v}`, view: OUTER[k]!, rank: 0, shape: { type: 'linear', axis: k, a: edge.min[k]!, b: edge.max[k]! }, key: [k] });
  }

  // Alles Runde auf derselben Achse gehört zusammen: Bohrung, Senkung, Fase, Zapfen.
  const lines = new Map<string, Round[]>();
  for (const r of full) lines.set(lineOf(r), [...(lines.get(lineOf(r)) ?? []), r]);
  /** Das Ende, das man in der Ansicht sieht. */
  const front = (r: Round, v: View): number => (dot(r.axis, cams[v].toward) < 0 ? r.from : r.to);
  const spotOf = (r: Round, v: View, at = front(r, v), radius = r.r): Spot => ({ c: plus(r.at, times(r.axis, at)), r: radius, axis: r.axis, mid: null, half: 180 });
  const point = (c: Vec3): Spot => ({ c, r: 0, axis: E[2]!, mid: null, half: 0 });
  const viewOf = (axis: Vec3): View => VIEW_OF[AXES.reduce<Ax>((b, k) => (Math.abs(axis[k]) > Math.abs(axis[b]) + 1e-6 ? k : b), 0)]!;
  interface Part {
    kind: Kind;
    what: What;
    value: number;
    text: string;
    line: number;
    r: number;
  }
  const holes = new Map<string, { parts: Part[]; on: Round[] }>();
  const chamfers = new Map<string, { width: number; angle: number; view: View; points: Vec3[] }>();
  const chamfer = (width: number, angle: number, view: View, points: readonly Vec3[]): void => {
    const [w, a] = [val(width), nice(angle, 0.05)];
    const old = chamfers.get(`${w} ${a}`);
    if (old) {
      if (old.view === view) old.points.push(...points);
    } else chamfers.set(`${w} ${a}`, { width: w, angle: a, view, points: [...points] });
  };
  const slant = (r: Round): number => (Math.atan2(Math.abs(r.r2 - r.r), r.to - r.from) * 180) / Math.PI;
  /** Punkte am Umriss, wenn man quer auf die Achse schaut. */
  const rim = (r: Round, radius: number, t: number, view: View): Vec3[] => {
    const across = AXES.map((k) => E[k]!).filter((e) => Math.abs(dot(e, r.axis)) < 1e-3 && Math.abs(dot(e, cams[view].toward)) < 1e-3);
    return across.flatMap((e) => [1, -1].map((s) => plus(plus(r.at, times(r.axis, t)), times(e, s * radius))));
  };
  const rimAt = (r: Round, turn: number, t: number): Vec3 => {
    const u = AXES.map((k) => E[k]!).find((e) => Math.abs(dot(e, r.axis)) < 0.1)!;
    const v: Vec3 = [r.axis[1] * u[2] - r.axis[2] * u[1], r.axis[2] * u[0] - r.axis[0] * u[2], r.axis[0] * u[1] - r.axis[1] * u[0]];
    return plus(plus(r.at, times(r.axis, t)), plus(times(u, Math.cos(turn) * r.r), times(v, Math.sin(turn) * r.r)));
  };
  const besideOf = (axis: Vec3): View => (viewOf(axis) === 'front' ? 'side' : 'front');
  for (const group of lines.values()) {
    const inner = group.filter((r) => r.hollow).sort((a, b) => Math.min(a.r, a.r2) - Math.min(b.r, b.r2));
    const bore = inner.find((r) => r.kind === 'cylinder');
    const parts: Part[] = [];
    if (bore) {
      const d = val(2 * bore.r);
      parts.push({ kind: 'diameter', what: 'hole', value: d, text: `⌀${d}`, line: 0, r: bore.r });
      if (bore.open[0] !== bore.open[1]) parts.push({ kind: 'depth', what: 'blind', value: val(bore.to - bore.from), text: `↧${val(bore.to - bore.from)}`, line: 0, r: bore.r });
      let line = 1;
      const told = new Set([`${d}`]);
      for (const r of inner) {
        if (r === bore) continue;
        const wide = Math.max(r.r, r.r2);
        const w = val(2 * wide);
        if (r.kind === 'cylinder') {
          if (told.has(`${w}`)) continue;
          told.add(`${w}`);
          parts.push({ kind: 'diameter', what: 'bore', value: w, text: `⌴⌀${w}`, line, r: wide }, { kind: 'depth', what: 'boreDepth', value: val(r.to - r.from), text: `↧${val(r.to - r.from)}`, line, r: wide });
        } else {
          const low = Math.min(r.r, r.r2);
          // Eine Bohrspitze läuft auf einen Punkt zu und wird nicht bemaßt.
          if (low < 0.05 * wide) continue;
          const steep = slant(r);
          const text = wide - low < 0.25 * low ? `${val(wide - low)}×${nice(steep, 0.05)}°` : `⌵⌀${w} × ${nice(2 * steep, 0.1)}°`;
          if (told.has(text)) continue;
          told.add(text);
          parts.push({ kind: text[0] === '⌵' ? 'diameter' : 'angle', what: text[0] === '⌵' ? 'sink' : 'chamfer', value: text[0] === '⌵' ? w : val(wide - low), text, line, r: wide });
        }
        line++;
      }
      const key = [viewOf(bore.axis), ...bore.axis.map((v) => v.toFixed(2)), ...parts.map((p) => p.text)].join(' ');
      const old = holes.get(key);
      if (old) old.on.push(bore);
      else holes.set(key, { parts, on: [bore] });
    }
    // Zapfen und Absätze, jeder Durchmesser einmal.
    const outer = group.filter((r) => !r.hollow);
    const told: number[] = discAxis !== null && disc && group.includes(disc) ? [2 * disc.r] : [];
    for (const r of outer.filter((o) => o.kind === 'cylinder')) {
      if (told.some((d) => near(d, 2 * r.r))) continue;
      told.push(2 * r.r);
      const d = val(2 * r.r);
      const key = `boss ${viewOf(r.axis)} ${r.axis.map((v) => v.toFixed(2)).join(' ')} ${d}`;
      const old = holes.get(key);
      if (old) old.on.push(r);
      else holes.set(key, { parts: [{ kind: 'diameter', what: 'boss', value: d, text: `⌀${d}`, line: 0, r: r.r }], on: [r] });
    }
    for (const r of outer.filter((o) => o.kind === 'cone')) {
      const [low, wide] = [Math.min(r.r, r.r2), Math.max(r.r, r.r2)];
      const view = besideOf(r.axis);
      const small = Math.min(wide - low, r.to - r.from) < 0.25 * wide && group.some((o) => o.kind === 'cylinder' && near(o.r, wide));
      if (small) chamfer(Math.min(wide - low, r.to - r.from), near(wide - low, r.to - r.from) ? 45 : slant(r), view, rim(r, (low + wide) / 2, (r.from + r.to) / 2, view));
      else {
        for (const [d, t] of [[r.r, r.from], [r.r2, r.to]] as const) {
          if (d < 0.05 || told.some((o) => near(o, 2 * d))) continue;
          told.push(2 * d);
          add({ kind: 'diameter', what: 'cone', value: val(2 * d), text: `⌀${val(2 * d)}`, view: viewOf(r.axis), rank: 1, group: `c${lineOf(r)} ${val(2 * d)}`, shape: { type: 'note', line: 0, spots: [spotOf(r, viewOf(r.axis), t, d)] }, key: [...r.at, d, t] });
        }
        const [p, q] = [rim(r, r.r, r.from, view)[0]!, rim(r, r.r2, r.to, view)[0]!];
        if (p && q) add({ kind: 'angle', what: 'cone', value: nice(2 * slant(r), 0.05), text: `${nice(2 * slant(r), 0.05)}°`, view, rank: 3, group: `k${lineOf(r)}`, shape: { type: 'note', line: 0, spots: rim(r, (r.r + r.r2) / 2, (r.from + r.to) / 2, view).map(point) }, key: [...r.at, r.from] });
      }
    }
  }
  for (const { parts, on } of holes.values()) {
    const first = on[0]!;
    // Ein Zapfen unter einem breiteren Stück ist nur von der Seite zu sehen.
    if (parts[0]!.what === 'boss' && on.length === 1 && along(first.axis) !== null) {
      const [ahead, side] = [viewOf(first.axis), besideOf(first.axis)];
      const t = front(first, ahead);
      const round = Array.from({ length: 16 }, (_, i) => rimAt(first, (i / 8) * Math.PI, t));
      if (seen(round, ahead) < 0.4) {
        const k = AXES.find((o) => Math.abs(cams[side].right[o]) > 0.9 || Math.abs(cams[side].up[o]) > 0.9 ? o !== along(first.axis) : false)!;
        const ends = (s: number): Vec3[] => [first.from, first.to].map((u) => plus(plus(first.at, times(first.axis, u)), times(E[k]!, s * first.r)));
        const p = parts[0]!;
        add({ kind: 'diameter', what: 'boss', value: p.value, text: p.text, view: side, rank: 1, shape: { type: 'linear', axis: k, a: ends(-1), b: ends(1) }, key: [...first.axis, ...first.at, p.value, p.line] });
        continue;
      }
    }
    const group = `h${lineOf(first)}${parts[0]!.text}`;
    for (const p of parts)
      add({ kind: p.kind, what: p.what, value: p.value, text: p.text, count: p.line === 0 && p.kind === 'diameter' ? on.length : 1, view: viewOf(first.axis), rank: p.kind === 'depth' ? 1.5 : 1, group, shape: { type: 'note', line: p.line, spots: on.map((r) => spotOf(r, viewOf(r.axis))) }, key: [...first.axis, ...first.at, p.value, p.line] });
  }

  // Rundungen: gleiche zusammengefasst, eine umlaufende Kante zählt einmal.
  const arcs = rounds.filter((r) => (r.kind === 'cylinder' && r.sweep < 360) || r.kind === 'torus');
  const radii = new Map<string, Round[]>();
  for (const r of arcs) {
    // Kette vor Einzelstück: Der Bogen steht dort, wo man ihn als Kreisbogen sieht.
    const key = `${val(r.r)} ${r.hollow} ${r.kind === 'torus' && near(r.r2, 0) ? 'ball' : ''}`;
    radii.set(key, [...(radii.get(key) ?? []), r]);
  }
  for (const group of radii.values()) {
    const chains = new Map<number, Round[]>();
    for (const r of group) chains.set(r.chain, [...(chains.get(r.chain) ?? []), r]);
    const views = new Map<View, { spots: Spot[]; n: number; key: Vec3 }>();
    for (const chain of chains.values()) {
      const flat = chain.filter((r) => r.kind === 'cylinder');
      const view = flat.length ? viewOf(flat.find((r) => along(r.axis) !== null)?.axis ?? flat[0]!.axis) : besideOf(chain[0]!.axis);
      const spots = flat.length
        ? flat.filter((r) => viewOf(r.axis) === view).map((r): Spot => ({ ...spotOf(r, view), mid: r.mid, half: r.sweep / 2 }))
        : chain.flatMap((r) => rim(r, r.top![0], r.top![1], view).filter((c) => r.sweep === 360 || dot(minus(c, r.at), r.mid) > -1e-6).map(point));
      const old = views.get(view) ?? { spots: [], n: 0, key: plus(chain[0]!.at, times(chain[0]!.axis, chain[0]!.from)) };
      old.spots.push(...spots);
      old.n++;
      views.set(view, old);
    }
    const r = group[0]!;
    const ball = r.kind === 'torus' && near(r.r2, 0);
    for (const [view, { spots, n, key }] of views) {
      if (!spots.length) continue;
      add({ kind: 'radius', what: ball ? 'ball' : r.hollow ? 'inside' : 'outside', value: val(r.r), count: n, text: `${ball ? 'SR' : 'R'}${val(r.r)}`, view, rank: 2, group: `r${view}${val(r.r)}${r.hollow}`, shape: { type: 'note', line: 0, spots }, key: [view, r.r, ...key] });
    }
  }

  // Lage der Mitten: von der Bezugskante zur ersten, dann von Mitte zu Mitte.
  interface Place {
    c: Vec3;
    r: number;
    k: Ax;
  }
  const places: Place[] = [];
  const locate = (r: Round): void => {
    const k = along(r.axis);
    if (k === null || places.some((p) => p.k === k && AXES.every((o) => o === k || near(p.c[o], r.at[o])))) return;
    places.push({ c: plus(r.at, times(r.axis, (r.from + r.to) / 2)), r: r.r, k });
  };
  const ringed = new Set<Round>();
  for (const { on } of holes.values()) {
    if (on.length < 3 || along(on[0]!.axis) === null) continue;
    const c = times(on.reduce<Vec3>((s, r) => plus(s, r.at), [0, 0, 0]), 1 / on.length);
    const far = on.map((r) => Math.hypot(...minus(r.at, c)));
    const hub = full.some((r) => !on.includes(r) && along(r.axis) === along(on[0]!.axis) && Math.hypot(...minus(r.at, c)) < 0.05);
    if (!hub || far.some((d) => !near(d, far[0]!, 0.02)) || far[0]! < on[0]!.r) continue;
    for (const r of on) ringed.add(r);
    const d = val(2 * far[0]!);
    add({ kind: 'distance', what: 'ring', value: d, text: `⌀${d}`, view: viewOf(on[0]!.axis), rank: 2, group: `t${lineOf(on[0]!)}`, shape: { type: 'note', line: 0, spots: [{ c: plus(c, times(on[0]!.axis, on[0]!.to)), r: far[0]!, axis: on[0]!.axis, mid: null, half: 180 }] }, key: [...c, d] });
  }
  for (const group of lines.values()) {
    const r = group.find((o) => o.hollow && o.kind === 'cylinder') ?? group.find((o) => o.kind === 'cylinder');
    if (r && !ringed.has(r)) locate(r);
  }
  for (const r of arcs) if (r.kind === 'cylinder' && (r.hollow ? r.sweep > 95 : !r.tangent)) locate(r);
  /** Kette aus Abständen; gleiche Teilungen hintereinander werden ein Maß. */
  const chain = (k: Ax, view: View, stops: readonly { at: number; points: readonly Vec3[]; center: boolean }[], what: 'place' | 'step', skip: number): void => {
    let i = 0;
    while (i + 1 < stops.length) {
      const [a, b] = [stops[i]!, stops[i + 1]!];
      const step = b.at - a.at;
      let j = i + 1;
      while (j + 1 < stops.length && stops[j]!.center && near(stops[j + 1]!.at - stops[j]!.at, step, 0.011)) j++;
      const many = a.center && j - i >= 3;
      const end = many ? stops[j]! : b;
      // Liegen zwei Mitten fast gleich, sagt das Maß ab der Kante mehr als der winzige Unterschied.
      const from = what === 'place' && i > 0 && !many && step < 0.06 * size[k] ? stops[0]! : a;
      if (i !== skip) {
        const total = val(end.at - from.at);
        add({ kind: 'distance', what, value: many ? val(step) : total, text: many ? `${j - i}×${val(step)} (=${total})` : `${total}`, view, rank: what === 'place' ? 2 : 3, shape: { type: 'linear', axis: k, a: from.points, b: end.points, mark: [from.center, end.center] }, key: [k, view, from.at - min[k], end.at - min[k]] });
      }
      i = many ? j : i + 1;
    }
  };
  const used: number[][] = [[], [], []];
  for (const view of ['front', 'side', 'top'] as const) {
    const look = LOOK[view];
    const here = places.filter((p) => p.k === look);
    for (const k of AXES) {
      if (k === look) continue;
      const stops: { at: number; points: Vec3[]; center: boolean }[] = [];
      for (const p of [...here].sort((a, b) => a.c[k] - b.c[k])) {
        // Mittig zum Umriss eines runden Teils braucht die Mitte kein Maß.
        if (disc && look === discAxis && near(p.c[k], mid[k])) continue;
        const old = stops.at(-1);
        if (old && near(old.at, p.c[k])) old.points.push(p.c);
        else stops.push({ at: p.c[k], points: [p.c], center: true });
      }
      const fresh = stops.filter((s) => !used[k]!.some((u) => near(u, s.at)));
      if (!fresh.length) continue;
      used[k]!.push(...fresh.map((s) => s.at));
      const base = disc && look === discAxis ? { at: mid[k], points: [plus(disc.at, times(disc.axis, disc.to))], center: true } : { at: min[k], points: edge.min[k]!, center: false };
      chain(k, view, base.center ? [...fresh, base].sort((a, b) => a.at - b.at) : [base, ...fresh], 'place', -1);
    }
  }

  // Absätze und Wandstärken: ebene Flächen quer zu einer Achse.
  const inHole = (f: Flat, k: Ax): boolean => full.some((r) => r.hollow && along(r.axis) === k && f.points.every((p) => Math.hypot(...AXES.filter((o) => o !== k).map((o) => p[o] - r.at[o])) <= r.r + 0.05));
  /** Die geraden Seiten eines Langlochs stehen schon im Radius. */
  const inSlot = (at: number, k: Ax, f: Flat): boolean => arcs.some((r) => r.kind === 'cylinder' && r.hollow && r.sweep > 95 && along(r.axis) !== null && along(r.axis) !== k && near(Math.abs(at - r.at[k]), r.r) && f.points.some((p) => AXES.every((o) => o === along(r.axis) || o === k || near(p[o], r.at[o], 0.05))));
  const slopes: Flat[] = [];
  const steps: { at: number; points: Vec3[]; area: number }[][] = [[], [], []];
  for (const f of flats) {
    const k = along(f.n);
    if (k === null) {
      if (AXES.some((o) => Math.abs(f.n[o]) < 1e-3) && f.area > mesh.size * mesh.size * 2e-4) slopes.push(f);
      continue;
    }
    const at = f.points[0]![k];
    if (near(at, min[k]) || near(at, max[k]) || inHole(f, k) || inSlot(at, k, f)) continue;
    const old = steps[k]!.find((s) => near(s.at, at));
    if (old) {
      old.points.push(...f.points);
      old.area += f.area;
    } else steps[k]!.push({ at, points: [...f.points], area: f.area });
  }
  const limit = mesh.size * mesh.size * 1e-4;
  /** Endet eine Schräge an einer Ebene quer zu dieser Achse? In freien Formen und bei gekippten Teilen nicht. */
  const levels = AXES.map((k) => flats.filter((f) => along(f.n) === k).map((f) => f.points[0]![k]));
  const ends = (k: Ax, at: number): boolean => levels[k]!.some((l) => near(l, at));
  // Schrägen: schmale sind Fasen, breite bekommen einen Winkel und feste Enden.
  const angles = new Map<string, { value: number; view: View; at: Vec3; u: Vec3; v: Vec3; reach: number; n: number }>();
  for (const f of slopes) {
    const look = AXES.find((o) => Math.abs(f.n[o]) < 1e-3)!;
    const [p, q] = AXES.filter((o) => o !== look) as [Ax, Ax];
    const range = (k: Ax): [number, number] => [Math.min(...f.points.map((c) => c[k])), Math.max(...f.points.map((c) => c[k]))];
    const [rp, rq] = [range(p), range(q)];
    const [dp, dq] = [rp[1] - rp[0], rq[1] - rq[0]];
    const view = VIEW_OF[look]!;
    if (Math.max(dp, dq) < 0.08 * Math.max(...size) && Math.max(dp, dq) < 0.34 * Math.min(...size) + 1e-6) {
      if (!rp.some((x) => ends(p, x)) || !rq.some((x) => ends(q, x))) continue;
      const at = f.points.reduce<Vec3>((s, c) => plus(s, times(c, 1 / f.points.length)), [0, 0, 0]);
      chamfer(Math.min(dp, dq), near(dp, dq) ? 45 : (Math.atan2(Math.min(dp, dq), Math.max(dp, dq)) * 180) / Math.PI, view, [at]);
      continue;
    }
    // Der Scheitel ist das untere Ende; gemessen wird gegen die Waagerechte.
    const low = f.points.reduce((a, b) => (b[q] < a[q] - 1e-6 ? b : a));
    const high = f.points.reduce((a, b) => (b[q] > a[q] + 1e-6 ? b : a));
    const u = times(E[p]!, Math.sign(high[p] - low[p]) || 1);
    const l = Math.hypot(high[p] - low[p], high[q] - low[q]);
    const v = AXES.map((k) => (k === look ? 0 : (high[k] - low[k]) / l)) as unknown as Vec3;
    const value = nice((Math.acos(Math.min(1, dot(u, v))) * 180) / Math.PI, 0.03);
    const old = angles.get(`${view} ${value}`);
    if (old) old.n++;
    // Bei einem gekippten Rechteck genügt einer der beiden Winkel.
    else if (!angles.has(`${view} ${nice(90 - value, 0.03)}`)) angles.set(`${view} ${value}`, { value, view, at: low, u, v, reach: l, n: 1 });
    for (const [k, o, r] of [[p, q, rp], [q, p, rq]] as const)
      for (const at of r) if (f.points.some((c) => near(c[k], at) && ends(o, c[o])) && !near(at, min[k]) && !near(at, max[k]) && !steps[k]!.some((s) => near(s.at, at))) steps[k]!.push({ at, points: f.points.filter((c) => near(c[k], at)), area: Infinity });
  }
  for (const a of angles.values()) add({ kind: 'angle', what: 'slope', value: a.value, count: a.n, text: `${a.value}°`, view: a.view, rank: 3, shape: { type: 'angle', at: a.at, u: a.u, v: a.v, reach: a.reach }, key: [a.view, a.value, ...a.at] });
  for (const c of chamfers.values()) add({ kind: 'angle', what: 'chamfer', value: c.width, text: `${c.width}×${c.angle}°`, view: c.view, rank: 4, group: `f${c.width} ${c.angle}`, shape: { type: 'note', line: 0, spots: c.points.map(point) }, key: [c.width, c.angle] });
  for (const k of AXES) {
    const here = steps[k]!.filter((s) => s.area > limit && !used[k]!.some((u) => near(u, s.at))).sort((a, b) => a.at - b.at);
    if (!here.length) continue;
    const options = (['front', 'side', 'top'] as const).filter((v) => LOOK[v] !== k);
    const score = options.map((v) => here.reduce((s, x) => s + seen(x.points, v), 0));
    const view = score[1]! > score[0]! + 0.05 ? options[1]! : options[0]!;
    const stops = [{ at: min[k], points: edge.min[k]!, center: false }, ...here.map((s) => ({ ...s, center: false })), { at: max[k], points: edge.max[k]!, center: false }];
    // Das größte Stück ergibt sich aus dem Außenmaß.
    const gaps = stops.slice(1).map((s, i) => s.at - stops[i]!.at);
    chain(k, view, stops, 'step', gaps.indexOf(Math.max(...gaps)));
    yield 0.95;
  }

  const axes = [...lines.values()].map((g): Axis => ({ c: g[0]!.at, axis: g[0]!.axis, r: Math.max(...g.map((r) => Math.max(r.r, r.r2))), from: Math.min(...g.map((r) => r.from)), to: Math.max(...g.map((r) => r.to)) }));
  for (const p of places) if (!axes.some((a) => along(a.axis) === p.k && Math.hypot(...minus(minus(p.c, a.c), times(a.axis, dot(minus(p.c, a.c), a.axis)))) < 0.05)) axes.push({ c: p.c, axis: E[p.k]!, r: p.r, from: 0, to: 0 });
  return { list, axes };
}
