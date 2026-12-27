import { dist, resample, strokeLength } from '../geometry.ts';
import type { Field } from '../imaging/raster.ts';
import type { Point, Stroke } from '../types.ts';
import { type Cubic, flattenCubics, smoothCurves } from './bezier.ts';
import { buildGraph, type GraphEdge, type GraphNode } from './graph.ts';
import { clearBorder, components, distanceTransform, type Mask } from './mask.ts';
import { thin } from './thin.ts';

export interface CenterlineOptions {
  /** Größte Abweichung der geglätteten Kurve in Pixeln. */
  tolerance: number;
  /** Kürzere Striche fallen weg, Punkte (kurz, aber rund) nicht. */
  minLength: number;
  keepDots: boolean;
}

export interface Traced {
  curves: Cubic[];
  points: Stroke;
  /** Mittlere Strichbreite in Pixeln. */
  width: number;
  dot: boolean;
}

/** Ab diesem Knick setzt ein Strich an einer Kreuzung eher ab, als dass er abbiegt. */
const LIFT_COST = 48;
const DEG = 180 / Math.PI;

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const along = (a: Point, d: Point, l: number): Point => [a[0] + d[0] * l, a[1] + d[1] * l];
const unit = (a: Point): Point => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};
const angle = (a: Point, b: Point): number => {
  const la = Math.hypot(a[0], a[1]);
  const lb = Math.hypot(b[0], b[1]);
  return la && lb ? Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (la * lb)))) * DEG : 0;
};
const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1]! : 0;
};

export function sampleInk(f: Field, x: number, y: number): number {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  if (x0 < 0 || y0 < 0 || x0 >= f.w - 1 || y0 >= f.h - 1) return 0;
  const u = fx - x0;
  const v = fy - y0;
  const i = y0 * f.w + x0;
  const d = f.data;
  return (d[i]! * (1 - u) + d[i + 1]! * u) * (1 - v) + (d[i + f.w]! * (1 - u) + d[i + f.w + 1]! * u) * v;
}

/** Ein Ende einer Linie an einer Kreuzung. */
interface Port {
  edge: number;
  side: 0 | 1;
  tip?: Point | undefined;
  /** Erster verlässlicher Punkt außerhalb der Kreuzung und Richtung von ihr weg. */
  p: Point;
  dir: Point;
  width: number;
}

interface Edge extends GraphEdge {
  width: number;
  length: number;
}

/**
 * Mittellinien eines Tintenbilds in Pixelkoordinaten. `ink` ist die Deckung 0..1, `mask` ihre Schwelle.
 *
 * Das Skelett liefert nur den Zusammenhang. Die Lage der Linie kommt aus dem Schwerpunkt der Tinte quer zum
 * Strich, und an Kreuzungen, wo ein Skelett immer verzerrt, aus der Richtung der ankommenden Striche.
 */
export function centerlines(ink: Field, mask: Mask, opt: CenterlineOptions): Traced[] {
  const { w } = mask;
  clearBorder(mask);
  const radius = distanceTransform(mask);
  const skeleton: Mask = { ...mask, data: mask.data.slice() };
  thin(skeleton);
  const graph = buildGraph(skeleton, radius);
  const radiusAt = (p: Point): number => radius[Math.floor(p[1]) * w + Math.floor(p[0])] ?? 0;
  const widthOf = (pts: Stroke): number => Math.max(1, 2 * median(pts.map(radiusAt)) - 0.5);

  const nodes = graph.nodes;
  let edges: Edge[] = graph.edges.map((e) => ({ ...e, width: widthOf(e.pts), length: strokeLength(e.pts) }));
  const solid = edges.filter((e) => e.length > e.width);
  const pen = median((solid.length ? solid : edges).flatMap((e) => Array.from({ length: Math.ceil(e.length / 4) }, () => e.width))) || 2;
  edges = pruneSpurs(ink, nodes, edges, pen);

  const hub = mergeHubs(nodes, edges, pen);
  const inner = hub.bridges;
  const trimmed = edges.map((e) => trimEnds(nodes, e, pen, radiusAt));
  const ports = new Map<number, Port[]>();
  edges.forEach((e, i) => {
    if (inner.has(i)) return;
    for (const side of [0, 1] as const) {
      const n = side ? e.b : e.a;
      if (nodes[n]!.end) continue;
      const key = hub.of(n);
      const port = makePort(i, side, trimmed[i]!, Math.max(e.width, pen * 0.6));
      port.tip = nodes[n]!.tip;
      ports.set(key, [...(ports.get(key) ?? []), port]);
    }
  });

  const link = new Map<string, Port>();
  const id = (p: { edge: number; side: number }): string => `${p.edge}:${p.side}`;
  for (const list of ports.values())
    for (const [a, b] of matchPorts(list)) {
      link.set(id(a), b);
      link.set(id(b), a);
    }

  const portOf = new Map([...ports.values()].flat().map((p) => [id(p), p]));
  const refined = trimmed.map((pts, i) => (inner.has(i) ? pts : recentre(ink, pts, edges[i]!.width, false, [portOf.has(`${i}:0`), portOf.has(`${i}:1`)])));
  refined.forEach((_, i) => {
    // Nach dem Zentrieren die Anschlusspunkte nachführen.
    for (const side of [0, 1] as const) {
      const port = portOf.get(`${i}:${side}`);
      if (!port) continue;
      Object.assign(port, makePort(i, side, refined[i]!, Math.max(edges[i]!.width, pen * 0.6)));
    }
  });

  // Stummel, die ganz in der Kreuzungszone liegen, tragen keine eigene Richtung: überspringen.
  const stub = (s: { edge: number }): boolean => edges[s.edge]!.length < pen * 2.4 && strokeLength(refined[s.edge]!) < pen * 0.6 && portOf.has(`${s.edge}:0`) && portOf.has(`${s.edge}:1`);
  const chains = buildChains(edges, inner, link, id).map((c) => (c.steps.every(stub) ? c : { ...c, steps: c.steps.filter((s) => !stub(s)) }));
  const lines = chains.map((chain) => {
    const width = weightedWidth(chain.steps.map((s) => edges[s.edge]!));
    let pts: Stroke = [];
    chain.steps.forEach((s, k) => {
      const seg = s.reverse ? [...refined[s.edge]!].reverse() : refined[s.edge]!;
      if (k > 0) {
        const prev = chain.steps[k - 1]!;
        pts.push(...bridge(ink, portOf.get(id({ edge: prev.edge, side: prev.reverse ? 0 : 1 }))!, portOf.get(id({ edge: s.edge, side: s.reverse ? 1 : 0 }))!, width));
      }
      pts.push(...seg);
    });
    if (chain.closed) {
      const s0 = chain.steps[0]!;
      const s1 = chain.steps[chain.steps.length - 1]!;
      pts.push(...bridge(ink, portOf.get(id({ edge: s1.edge, side: s1.reverse ? 0 : 1 }))!, portOf.get(id({ edge: s0.edge, side: s0.reverse ? 1 : 0 }))!, width), pts[0]!);
    }
    pts = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]!) > 1e-6);
    return { pts, width, chain };
  });
  for (const pts of graph.loops) {
    // Ein Ring kaum größer als der Stift ist ein ausgemalter Punkt.
    if (opt.keepDots && strokeLength(pts) < pen * 5) continue;
    const width = widthOf(pts);
    const ring = recentre(ink, resample(pts, 1.5), width, true);
    lines.push({ pts: ring, width, chain: { steps: [], closed: true } });
  }

  // Freie Enden bis zum Stiftmittelpunkt verlängern, angesetzte Enden bis auf den durchlaufenden Strich.
  const near = pointIndex(lines.map((l) => l.pts), pen * 4);
  lines.forEach((l, i) => {
    if (l.chain.closed || l.pts.length < 2) return;
    const first = l.chain.steps[0]!;
    const last = l.chain.steps[l.chain.steps.length - 1]!;
    for (const atEnd of [true, false]) {
      const s = atEnd ? last : first;
      const port = portOf.get(id({ edge: s.edge, side: atEnd === s.reverse ? 0 : 1 }));
      const pts = atEnd ? l.pts : [...l.pts].reverse();
      const done = port ? attach(pts, port, near(pts[pts.length - 1]!, i), pen) : extendTip(ink, pts, edges[s.edge]!.width);
      l.pts = atEnd ? done : done.reverse();
    }
  });

  const out: Traced[] = [];
  for (const l of lines) {
    const length = strokeLength(l.pts);
    if (l.pts.length < 2 || length < opt.minLength) continue;
    const curves = smoothCurves(resample(l.pts, 1), { tolerance: opt.tolerance, cornerReach: Math.max(3, l.width * 0.8) });
    if (curves.length) out.push({ curves, points: flattenCubics(curves, opt.tolerance / 4), width: l.width, dot: false });
  }
  if (opt.keepDots) out.push(...findDots(ink, mask, radius, out, pen));
  return out;
}

/**
 * Kurze Auswüchse entstehen an Randunebenheiten; echte Striche ragen deutlich aus dem Hauptstrich heraus.
 * In spitzen Ecken (V, W, M) läuft das Skelett von der Gabel bis in die Spitze: auch das ist kein Strich,
 * sondern der Umkehrpunkt der beiden Schenkel.
 */
function pruneSpurs(ink: Field, nodes: GraphNode[], edges: Edge[], pen: number): Edge[] {
  const at = incidence(nodes, edges);
  const dead = new Set<number>();
  const alive = (n: number): { k: number; side: 0 | 1 }[] => at[n]!.filter((p) => !dead.has(p.k));
  const spurs = edges.flatMap((e, i): { i: number; tip: number; root: number }[] => {
    const [tip, root] = nodes[e.a]!.end ? [e.a, e.b] : [e.b, e.a];
    return nodes[tip]!.end && !nodes[root]!.end ? [{ i, tip, root }] : [];
  });
  const sticksOut = (s: (typeof spurs)[number]): number => edges[s.i]!.length + nodes[s.tip]!.r - nodes[s.root]!.r;
  for (const s of spurs.map((x) => ({ ...x, out: sticksOut(x) })).sort((a, b) => a.out - b.out)) if (s.out < pen * 0.5 && alive(s.root).length >= 3) dead.add(s.i);
  for (const { i, tip, root } of spurs) {
    const e = edges[i]!;
    if (dead.has(i) || e.length > pen * 1.9) continue;
    const around = alive(root);
    if (around.length !== 3) continue;
    const arms = around.filter((p) => p.k !== i && edges[p.k]!.length > e.length * 1.5).map((p) => makePort(p.k, p.side, edges[p.k]!.pts, pen * 1.6));
    if (arms.length !== 2 || angle(arms[0]!.dir, arms[1]!.dir) > 75) continue;
    const outward = e.a === tip ? [...e.pts].reverse() : e.pts;
    nodes[root]!.tip = extendTip(ink, outward.slice(0, Math.max(2, outward.length - Math.round(e.width * 0.3))), e.width).at(-1)!;
    dead.add(i);
  }
  return edges.filter((_, i) => !dead.has(i));
}

/** Je Knoten die Linien, die dort enden, mit der Seite. */
function incidence(nodes: GraphNode[], edges: Edge[]): { k: number; side: 0 | 1 }[][] {
  const at: { k: number; side: 0 | 1 }[][] = nodes.map(() => []);
  edges.forEach((e, k) => {
    at[e.a]!.push({ k, side: 0 });
    at[e.b]!.push({ k, side: 1 });
  });
  return at;
}

/**
 * Eine Kreuzung zweier Striche zerfällt im Skelett in zwei Gabeln mit einem Steg dazwischen. Kurze Stege
 * werden immer aufgelöst, längere nur, wenn die Striche darüber hinweg geradeaus weiterlaufen (spitze Kreuzung).
 */
function mergeHubs(nodes: GraphNode[], edges: Edge[], pen: number): { of: (n: number) => number; bridges: Set<number> } {
  const parent = nodes.map((_, i) => i);
  const of = (n: number): number => {
    while (parent[n] !== n) n = parent[n] = parent[parent[n]!]!;
    return n;
  };
  const bridges = new Set<number>();
  const at = incidence(nodes, edges);
  const members = nodes.map((_, i) => [i]);
  const portsOf = (hub: number): Port[] =>
    members[hub]!.flatMap((n) => at[n]!)
      .filter((p) => !bridges.has(p.k))
      .map(({ k, side }) => makePort(k, side, trimEnds(nodes, edges[k]!, pen, () => 0), Math.max(edges[k]!.width, pen * 0.6)));
  const order = edges.map((_, i) => i).sort((a, b) => edges[a]!.length - edges[b]!.length);
  for (const i of order) {
    const e = edges[i]!;
    if (nodes[e.a]!.end || nodes[e.b]!.end || e.a === e.b || e.length > pen * 5) continue;
    const [a, b] = [of(e.a), of(e.b)];
    if (a === b) {
      if (e.length < pen * 1.2) bridges.add(i);
      continue;
    }
    bridges.add(i);
    if (e.length < pen * 1.1 || crossesOver(portsOf(a), portsOf(b))) {
      parent[a] = b;
      members[b]!.push(...members[a]!);
    } else bridges.delete(i);
  }
  return { of, bridges };
}

/** Laufen alle Striche geradeaus über den Steg hinweg weiter, ist er nur die verzerrte Mitte einer spitzen Kreuzung. */
function crossesOver(a: Port[], b: Port[]): boolean {
  if (a.length < 2 || b.length < 2 || (a.length + b.length) % 2 || a.length + b.length > 8) return false;
  const pairs = matchPorts([...a, ...b]);
  const across = pairs.filter(([p, q]) => a.includes(p) !== a.includes(q)).length;
  return pairs.length * 2 === a.length + b.length && across > 1 && pairs.every(([p, q]) => turnCost(p, q) < 24);
}

/** Schneidet die verzerrte Zone an Kreuzungen ab und gibt gleichmäßig verteilte Punkte zurück. */
function trimEnds(nodes: GraphNode[], e: Edge, pen: number, radiusAt: (p: Point) => number): Stroke {
  const pts = resample(e.pts, 1);
  const n = pts.length;
  const cut = (node: GraphNode, fromStart: boolean): number => {
    // Freie Enden biegt das Skelett zur nächsten Ecke der Tinte; die Verlängerung holt das Stück zurück.
    if (node.end) return Math.min(Math.round(e.width * 0.45), Math.floor(n / 4));
    const wide = (e.width / 2) * 1.18 + 0.4;
    let k = Math.round(Math.max(e.width, pen * 0.5) * 0.6);
    const most = Math.min(Math.round(pen * 3), Math.floor(n * 0.42));
    while (k < most && radiusAt(pts[fromStart ? k : n - 1 - k]!) > wide) k++;
    return Math.min(k, most);
  };
  const a = cut(nodes[e.a]!, true);
  const b = cut(nodes[e.b]!, false);
  const kept = pts.slice(a, n - b);
  return kept.length >= 2 ? kept : [pts[(n - 1) >> 1]!, pts[Math.min(n - 1, ((n - 1) >> 1) + 1)]!];
}

function makePort(edge: number, side: 0 | 1, pts: Stroke, width: number): Port {
  const at = (i: number): Point => pts[side ? pts.length - 1 - i : i]!;
  const p = at(0);
  const reach = Math.max(3, width * 1.5);
  let sum: Point = [0, 0];
  let l = 0;
  for (let i = 1; i < pts.length && l < reach; i++) {
    l += dist(at(i), at(i - 1));
    const v = sub(at(i), p);
    // Punkte nahe der Kreuzung zählen stärker, sonst verfälscht die Krümmung dahinter die Richtung.
    const weight = 1 / (1 + l / width);
    sum = [sum[0] + v[0] * weight, sum[1] + v[1] * weight];
  }
  return { edge, side, p, dir: unit(sum), width };
}

/** Wie stark ein Strich abknicken müsste, um von a nach b zu laufen, in Grad. */
function turnCost(a: Port, b: Port): number {
  const back: Point = [-a.dir[0], -a.dir[1]];
  const chord = sub(b.p, a.p);
  const direct = angle(back, b.dir);
  if (Math.hypot(chord[0], chord[1]) < 1) return direct;
  // Ein seitlicher Versatz weit unter der Strichbreite ist Messfehler, kein Knick.
  const lateral = Math.min(1, Math.abs(back[0] * chord[1] - back[1] * chord[0]) / (Math.min(a.width, b.width) * 0.8));
  return Math.max(direct, (angle(back, chord) + angle(chord, b.dir)) * 0.85 * lateral);
}

function matchPorts(list: Port[]): [Port, Port][] {
  if (list.length === 2) return [[list[0]!, list[1]!]];
  if (list.length > 8) {
    const pairs = list.flatMap((a, i) => list.slice(i + 1).map((b): [number, Port, Port] => [turnCost(a, b), a, b])).sort((x, y) => x[0] - y[0]);
    const taken = new Set<Port>();
    return pairs.flatMap(([cost, a, b]): [Port, Port][] => {
      if (cost > LIFT_COST * 2 || taken.has(a) || taken.has(b)) return [];
      taken.add(a).add(b);
      return [[a, b]];
    });
  }
  let best: { cost: number; pairs: [Port, Port][] } = { cost: Infinity, pairs: [] };
  const search = (rest: Port[], cost: number, pairs: [Port, Port][]): void => {
    if (cost >= best.cost) return;
    const [a, ...others] = rest;
    if (!a) {
      best = { cost, pairs };
      return;
    }
    others.forEach((b, i) => search(others.filter((_, k) => k !== i), cost + turnCost(a, b), [...pairs, [a, b]]));
    search(others, cost + LIFT_COST, pairs);
  };
  search(list, 0, []);
  return best.pairs;
}

interface Chain {
  steps: { edge: number; reverse: boolean }[];
  closed: boolean;
}

function buildChains(edges: Edge[], inner: Set<number>, link: Map<string, Port>, id: (p: { edge: number; side: number }) => string): Chain[] {
  const seen = new Set<number>(inner);
  const chains: Chain[] = [];
  const walk = (start: number, reverse: boolean): Chain => {
    const steps = [{ edge: start, reverse }];
    seen.add(start);
    for (;;) {
      const s = steps[steps.length - 1]!;
      const next = link.get(id({ edge: s.edge, side: s.reverse ? 0 : 1 }));
      if (!next) return { steps, closed: false };
      if (seen.has(next.edge)) return { steps, closed: next.edge === start && next.side === (reverse ? 1 : 0) };
      seen.add(next.edge);
      steps.push({ edge: next.edge, reverse: next.side === 1 });
    }
  };
  edges.forEach((_, i) => {
    if (seen.has(i)) return;
    if (!link.has(`${i}:0`)) chains.push(walk(i, false));
    else if (!link.has(`${i}:1`)) chains.push(walk(i, true));
  });
  edges.forEach((_, i) => {
    if (!seen.has(i)) chains.push(walk(i, false));
  });
  return chains;
}

const weightedWidth = (list: Edge[]): number => list.reduce((s, e) => s + e.width * e.length, 0) / (list.reduce((s, e) => s + e.length, 0) || 1);

/**
 * Schiebt jeden Punkt quer zum Strich auf den Schwerpunkt der Tinte. Wo der Querschnitt in einen anderen Strich
 * hineinläuft, gilt der Schwerpunkt nicht: dort zählt der Versatz der Nachbarn, und am Rand einer Kreuzung
 * (`ports`) fällt das Stück weg, statt als Haken zum anderen Strich zu ziehen.
 */
function recentre(ink: Field, input: Stroke, width: number, closed = false, ports: [boolean, boolean] = [false, false]): Stroke {
  let pts = resample(input, 1.5);
  const reach = width * 0.75 + 1.5;
  for (let round = 0; round < 3; round++) {
    const n = pts.length;
    if (n < 3) return pts;
    const get = (i: number): Point => (closed ? pts[(((i % (n - 1)) + n - 1) % (n - 1))]! : pts[Math.max(0, Math.min(n - 1, i))]!);
    const span = Math.max(1, Math.round(width / 3));
    const clean = new Array<boolean>(n).fill(true);
    const normals = pts.map((_, i): Point => {
      const t = unit(sub(get(i + span), get(i - span)));
      return [-t[1], t[0]];
    });
    const shift = pts.map((p, i) => {
      const nrm = normals[i]!;
      const profile = (d: number): number => {
        const q = along(p, nrm, d);
        return sampleInk(ink, q[0], q[1]);
      };
      const centre = Math.max(profile(0), profile(0.5), profile(-0.5));
      if (centre < 0.05) return 0;
      let m = profile(0);
      let s = 0;
      for (const dir of [1, -1]) {
        let low = centre;
        for (let d = 0.5; d <= reach; d += 0.5) {
          const v = profile(d * dir);
          if (v < 0.12 * centre || (low < 0.6 * centre && v > low + 0.08 * centre)) break;
          low = Math.min(low, v);
          m += v;
          s += v * d * dir;
        }
      }
      clean[i] = m * 0.5 < centre * (width * 1.3 + 0.5);
      return m ? Math.max(-width / 2, Math.min(width / 2, s / m)) : 0;
    });
    const most = Math.min(width * 2.5, n * 0.4, (n - 3) / 2);
    let from = 0;
    let to = n;
    if (ports[0]) while (from < most && !clean[from]) from++;
    if (ports[1]) while (n - to < most && !clean[to - 1]) to--;
    // Rauschen mittelt sich längs des Strichs heraus, ein echter Versatz bleibt.
    const sigma = Math.max(1, width / 3);
    const R = Math.ceil(sigma * 2);
    pts = pts.map((p, i) => {
      let s = 0;
      let m = 0;
      for (let k = -R; k <= R; k++) {
        if (!closed && (i + k < 0 || i + k >= n)) continue;
        const j = closed ? (((i + k) % (n - 1)) + n - 1) % (n - 1) : i + k;
        const weight = Math.exp(-(k * k) / (2 * sigma * sigma)) * (clean[j] ? 1 : 0.02);
        s += weight * shift[j]!;
        m += weight;
      }
      return along(p, normals[i]!, s / m);
    });
    if (closed) pts[n - 1] = pts[0]!;
    pts = resample(closed ? pts : pts.slice(from, to), 1.5);
  }
  return pts;
}

/** Verbindung zweier Striche durch eine Kreuzung: Bogen, oder Spitze, wenn die Tinte bis in die Ecke reicht. */
function bridge(ink: Field, a: Port, b: Port, width: number): Stroke {
  const gap = dist(a.p, b.p);
  if (gap < 0.5) return [];
  const into: Point = [-a.dir[0], -a.dir[1]];
  const turn = angle(into, b.dir);
  if (turn > 40) {
    if (a.tip && a.tip === b.tip) return [a.tip];
    const tip = meet(a.p, into, b.p, [-b.dir[0], -b.dir[1]]);
    if (tip && Math.max(dist(tip, a.p), dist(tip, b.p)) < width * 5 && sampleInk(ink, tip[0], tip[1]) > 0.35) return [tip];
  }
  const reach = gap / 3;
  const c: Cubic = [a.p, along(a.p, into, reach), along(b.p, [-b.dir[0], -b.dir[1]], reach), b.p];
  return flattenCubics([c], 0.05).slice(1, -1);
}

function meet(p: Point, u: Point, q: Point, v: Point): Point | null {
  const det = u[0] * -v[1] + u[1] * v[0];
  if (Math.abs(det) < 0.05) return null;
  const d = sub(q, p);
  const s = (d[0] * -v[1] + d[1] * v[0]) / det;
  const t = (u[0] * d[1] - u[1] * d[0]) / det;
  return s > -0.5 && t > -0.5 ? along(p, u, s) : null;
}

function endDirection(pts: Stroke, reach: number): Point {
  const last = pts[pts.length - 1]!;
  let sum: Point = [0, 0];
  let l = 0;
  for (let i = pts.length - 2; i >= 0 && l < reach; i--) {
    l += dist(pts[i]!, pts[i + 1]!);
    const v = sub(last, pts[i]!);
    const weight = 1 / (1 + (2 * l) / reach);
    sum = [sum[0] + v[0] * weight, sum[1] + v[1] * weight];
  }
  return unit(sum);
}

/** Der Stift malt an jedem Ende einen halben Kreis über den Mittelpunkt hinaus; dort endet der Strich nicht. */
function extendTip(ink: Field, pts: Stroke, width: number): Stroke {
  const last = pts[pts.length - 1]!;
  const dir = endDirection(pts, width * 1.6);
  const level = 0.5 * Math.max(0.2, sampleInk(ink, last[0], last[1]));
  let d = 0;
  while (d < width * 2.5 && sampleInk(ink, last[0] + dir[0] * d, last[1] + dir[1] * d) > level) d += 0.25;
  const more = d - width / 2;
  if (more > 0.25) return [...pts, along(last, dir, more)];
  if (more > -0.25) return pts;
  let cut = -more;
  const out = [...pts];
  while (out.length > 2 && cut > 0) {
    cut -= dist(out[out.length - 1]!, out[out.length - 2]!);
    out.pop();
  }
  return out;
}

/** Punkte aller Linien in einem Raster; liefert die in der Umgebung außer denen der eigenen Linie. */
function pointIndex(lines: Stroke[], cell: number): (p: Point, own: number) => Point[] {
  const grid = new Map<string, { p: Point; line: number }[]>();
  const key = (x: number, y: number): string => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  lines.forEach((l, line) => {
    for (const p of resample(l, 0.5)) {
      const k = key(p[0], p[1]);
      const list = grid.get(k);
      if (list) list.push({ p, line });
      else grid.set(k, [{ p, line }]);
    }
  });
  return ([x, y], own) =>
    [-1, 0, 1].flatMap((dy) => [-1, 0, 1].flatMap((dx) => grid.get(key(x + dx * cell, y + dy * cell)) ?? [])).flatMap((q) => (q.line === own ? [] : [q.p]));
}

/** Zieht ein angesetztes Ende bis auf den Strich, an dem es ansetzt, möglichst ohne Knick. */
function attach(pts: Stroke, port: Port, others: Point[], pen: number): Stroke {
  const last = pts[pts.length - 1]!;
  const dir: Point = [-port.dir[0], -port.dir[1]];
  let best = pen * 4;
  let target: Point | null = null;
  for (const q of others) {
    const d = dist(last, q);
    if (d >= best) continue;
    const cost = d < 0.3 ? d : d * (1 + (angle(dir, sub(q, last)) / 25) ** 2);
    if (cost < best) {
      best = cost;
      target = q;
    }
  }
  return target && dist(last, target) > 0.3 ? [...pts, target] : pts;
}

/** i-Punkte, Satzzeichen: Tinte, aus der keine Linie geworden ist. */
function findDots(ink: Field, mask: Mask, radius: Float32Array, lines: Traced[], pen: number): Traced[] {
  const covered = new Set(lines.flatMap((l) => l.points.map((p) => Math.floor(p[1]) * mask.w + Math.floor(p[0]))));
  return components(mask).flatMap((c): Traced[] => {
    if (c.pixels.some((i) => covered.has(i))) return [];
    let m = 0;
    let sx = 0;
    let sy = 0;
    for (const i of c.pixels) {
      const v = ink.data[i]!;
      m += v;
      sx += v * ((i % mask.w) + 0.5);
      sy += v * (Math.floor(i / mask.w) + 0.5);
    }
    if (!m) return [];
    const cx = sx / m;
    const cy = sy / m;
    let xx = 0;
    let xy = 0;
    let yy = 0;
    for (const i of c.pixels) {
      const v = ink.data[i]! / m;
      const dx = (i % mask.w) + 0.5 - cx;
      const dy = Math.floor(i / mask.w) + 0.5 - cy;
      xx += v * dx * dx;
      xy += v * dx * dy;
      yy += v * dy * dy;
    }
    const a = 0.5 * Math.atan2(2 * xy, xx - yy);
    const root = Math.hypot((xx - yy) / 2, xy);
    const [major, minor] = [Math.sqrt((xx + yy) / 2 + root) * 4, Math.sqrt(Math.max(0, (xx + yy) / 2 - root)) * 4];
    // Ein Punkt braucht zwei Punkte, damit er in der .lac ein Pfad ist.
    const half = Math.max((major - minor) * 0.55, pen * 0.12);
    const d: Point = [Math.cos(a) * half, Math.sin(a) * half];
    const from: Point = [cx - d[0], cy - d[1]];
    const to: Point = [cx + d[0], cy + d[1]];
    const width = 2 * Math.max(...c.pixels.map((i) => radius[i]!));
    return [{ curves: [[from, [cx - d[0] / 3, cy - d[1] / 3], [cx + d[0] / 3, cy + d[1] / 3], to]], points: [from, to], width, dot: true }];
  });
}
