import type { Job } from '../job.ts';
import { linkStrokes } from '../linking.ts';
import { bbox, dist, simplify, strokeLength } from '../geometry.ts';
import type { Point, Stroke } from '../types.ts';
import { type Camera, center, projectPoints, type Vec3 } from './camera.ts';
import { InkMap } from './dash.ts';
import { apex, type Mesh } from './mesh.ts';
import { type Interval, merge, Occluder, visibleParts } from './occluder.ts';

/** Ein Modell aus einem Blickwinkel, fertig für Verdeckung und Schattierung. Maße in mm auf dem Papier. */
export interface Scene {
  mesh: Mesh;
  camera: Camera;
  scale: number;
  center: Vec3;
  /** x, y, Tiefe je Ecke. */
  p: Float64Array;
  occluder: Occluder;
  /** Toleranz der Tiefe. */
  eps: number;
}

export function* makeScene(mesh: Mesh, camera: Camera, scale: number): Job<Scene> {
  const c = center(mesh);
  const p = projectPoints(mesh.pos, c, camera, mesh.size, scale);
  const eps = mesh.size * scale * 2e-5;
  return { mesh, camera, scale, center: c, p, eps, occluder: yield* Occluder.build(p, mesh.tri, eps) };
}

export interface LineOptions {
  /** Knicke ab diesem Winkel (Grad) werden gezeichnet. */
  crease: number;
  outline: boolean;
  edges: boolean;
  /** Auch verdeckte Linien ausrechnen. */
  hidden: boolean;
  /** Stiftbreite in mm; kürzere Reste und Lücken fallen weg. */
  pen: number;
}

export interface LineWork {
  /** Rand gegen den Hintergrund. */
  contour: Stroke[];
  /** Knicke und innere Umrisse. */
  inner: Stroke[];
  hidden: Stroke[];
}

/**
 * Welche Kanten sind echte Knicke? Splitter und einzelne fehlende Dreiecke erzeugen ebenfalls harte Winkel, aber nur
 * winzige, lose Gruppen. Bleiben dürfen Gruppen mit mindestens 5 % der Modellgröße Ausdehnung und kleine Ringe wie Bohrungen.
 */
function sharpEdges(mesh: Mesh, crease: number): Sharp {
  const { a, b, bend } = mesh.edge;
  const span = (e: number): number => {
    const i = a[e]! * 3;
    const j = b[e]! * 3;
    return Math.hypot(mesh.pos[i]! - mesh.pos[j]!, mesh.pos[i + 1]! - mesh.pos[j + 1]!, mesh.pos[i + 2]! - mesh.pos[j + 2]!);
  };
  const parent = new Int32Array(mesh.pos.length / 3).fill(-1);
  const degree = new Uint16Array(parent.length);
  const root = (v: number): number => {
    while (parent[v]! >= 0) {
      const up = parent[parent[v]!]!;
      if (up >= 0) parent[v] = up;
      v = parent[v]!;
    }
    return v;
  };
  const sharp = Uint8Array.from(bend, (v) => (v >= crease ? 1 : 0));
  const smooth = straightenSaws(mesh, sharp, span);
  for (let round = 0; round < 4; round++) if (!pruneSpurs(mesh, sharp, span, mesh.size * 0.04)) break;
  closeGaps(mesh, sharp, crease / 3);
  for (let e = 0; e < a.length; e++) {
    if (!sharp[e]) continue;
    degree[a[e]!]!++;
    degree[b[e]!]!++;
    const p = root(a[e]!);
    const q = root(b[e]!);
    if (p !== q) parent[p] = q;
  }
  const groups = new Map<number, { min: number[]; max: number[]; n: number; ring: boolean }>();
  for (let e = 0; e < a.length; e++) {
    if (!sharp[e]) continue;
    const r = root(a[e]!);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], n: 0, ring: true }));
    for (const v of [a[e]!, b[e]!]) {
      for (let k = 0; k < 3; k++) {
        g.min[k] = Math.min(g.min[k]!, mesh.pos[v * 3 + k]!);
        g.max[k] = Math.max(g.max[k]!, mesh.pos[v * 3 + k]!);
      }
      if (degree[v] !== 2) g.ring = false;
    }
    g.n++;
  }
  for (let e = 0; e < a.length; e++) {
    if (!sharp[e]) continue;
    const g = groups.get(root(a[e]!))!;
    const extent = Math.hypot(g.max[0]! - g.min[0]!, g.max[1]! - g.min[1]!, g.max[2]! - g.min[2]!);
    if (extent < mesh.size * 0.05 && !(g.ring && g.n >= 8)) sharp[e] = 0;
  }
  return { sharp, smooth };
}

interface Sharp {
  sharp: Uint8Array;
  /** Begradigte Knicke: je zwei Kanten desselben Dreiecks, deren Mitten verbunden werden. */
  smooth: [e: number, f: number][];
}

/**
 * Liegt eine Rundung schräg im Netz, springt der Knick von Dreieck zu Dreieck hin und her und würde als Säge
 * gezeichnet. Solche Kanten fallen weg, dafür läuft eine Linie durch ihre Mitten; sie liegt genau auf der Fläche.
 * Echte Ecken bleiben: Dort stehen die Kanten eines Dreiecks nicht spitz zueinander oder sind länger.
 */
function straightenSaws(mesh: Mesh, sharp: Uint8Array, span: (e: number) => number): Sharp['smooth'] {
  const { a, b, f0, f1 } = mesh.edge;
  const inFace = new Map<number, number[]>();
  for (let e = 0; e < a.length; e++) {
    if (!sharp[e]) continue;
    for (const t of [f0[e]!, f1[e]!]) {
      if (t < 0) continue;
      const list = inFace.get(t);
      if (list) list.push(e);
      else inFace.set(t, [e]);
    }
  }
  const next = new Map<number, number[]>();
  for (const pair of inFace.values()) {
    if (pair.length !== 2) continue;
    const [e, f] = pair as [number, number];
    const [l, m] = [span(e), span(f)];
    if (Math.max(l, m) > mesh.size * 0.04) continue;
    const v = a[e] === a[f] || a[e] === b[f] ? a[e]! : b[e]!;
    const p = (a[e] === v ? b[e]! : a[e]!) * 3;
    const q = (a[f] === v ? b[f]! : a[f]!) * 3;
    const o = v * 3;
    let dot = 0;
    for (let k = 0; k < 3; k++) dot += (mesh.pos[p + k]! - mesh.pos[o + k]!) * (mesh.pos[q + k]! - mesh.pos[o + k]!);
    if (dot < 0.26 * l * m) continue;
    for (const [x, y] of [pair, [f, e]] as [number, number][]) {
      const list = next.get(x);
      if (list) list.push(y);
      else next.set(x, [y]);
    }
  }
  const smooth: Sharp['smooth'] = [];
  const seen = new Set<number>();
  for (const first of next.keys()) {
    if (seen.has(first)) continue;
    const strip = [first];
    seen.add(first);
    for (let i = 0; i < strip.length; i++)
      for (const f of next.get(strip[i]!)!)
        if (!seen.has(f)) {
          seen.add(f);
          strip.push(f);
        }
    if (strip.length < 3) continue;
    for (const e of strip) {
      sharp[e] = 0;
      for (const f of next.get(e)!) if (e < f) smooth.push([e, f]);
    }
  }
  return smooth;
}

/**
 * Trifft eine Mulde stellenweise flach auf eine Fläche, sinkt der Knick ihres Rands unter die Grenze und der Zug reißt ab.
 * Vom losen Ende geht es deshalb über schwächere Knicke geradeaus weiter, aber nur, wenn das wieder auf einen Zug führt.
 */
function closeGaps(mesh: Mesh, sharp: Uint8Array, least: number): void {
  const { a, b, bend } = mesh.edge;
  const degree = new Uint16Array(mesh.pos.length / 3);
  const weak = new Map<number, number[]>();
  for (let e = 0; e < a.length; e++)
    for (const v of [a[e]!, b[e]!]) {
      if (sharp[e]) degree[v]!++;
      else if (bend[e]! >= least) weak.set(v, [...(weak.get(v) ?? []), e]);
    }
  const way = (e: number, v: number): number[] => {
    const [i, j] = [v * 3, (a[e] === v ? b[e]! : a[e]!) * 3];
    const d = [0, 1, 2].map((k) => mesh.pos[j + k]! - mesh.pos[i + k]!);
    const l = Math.hypot(...d) || 1;
    return d.map((c) => c / l);
  };
  for (let e = 0; e < a.length; e++)
    for (const tip of sharp[e] === 1 ? [a[e]!, b[e]!] : []) {
      if (degree[tip] !== 1) continue;
      const path: number[] = [];
      let v = tip;
      let dir = way(e, tip).map((c) => -c);
      do {
        let best = -1;
        for (const f of weak.get(v) ?? [])
          if (!path.includes(f) && way(f, v).reduce((sum, c, k) => sum + c * dir[k]!, 0) > 0.7 && (best < 0 || bend[f]! > bend[best]!)) best = f;
        if (best < 0) break;
        path.push(best);
        dir = way(best, v);
        v = a[best] === v ? b[best]! : a[best]!;
      } while (!degree[v] && path.length < 200);
      if (!degree[v] || v === tip) continue;
      for (const f of path) {
        sharp[f] = 1;
        degree[a[f]!]!++;
        degree[b[f]!]!++;
      }
    }
}

/** Kurze Stichel abschneiden, die von einem Knickzug abzweigen und im Nichts enden. */
function pruneSpurs(mesh: Mesh, sharp: Uint8Array, span: (e: number) => number, limit: number): boolean {
  const { a, b } = mesh.edge;
  const at = new Map<number, number[]>();
  for (let e = 0; e < a.length; e++) {
    if (!sharp[e]) continue;
    for (const v of [a[e]!, b[e]!]) {
      const list = at.get(v);
      if (list) list.push(e);
      else at.set(v, [e]);
    }
  }
  let cut = false;
  for (const [tip, first] of at) {
    if (first.length !== 1) continue;
    const path: number[] = [];
    let v = tip;
    let e = first[0]!;
    let l = 0;
    for (;;) {
      path.push(e);
      l += span(e);
      v = a[e] === v ? b[e]! : a[e]!;
      const here = at.get(v)!;
      if (l > limit || here.length !== 2) break;
      e = here[0] === e ? here[1]! : here[0]!;
    }
    if (l <= limit && at.get(v)!.length > 2) {
      for (const q of path) sharp[q] = 0;
      cut = true;
    }
  }
  return cut;
}

const sharpCache = new WeakMap<Mesh, Sharp & { crease: number }>();
function cachedSharp(mesh: Mesh, crease: number): Sharp {
  const known = sharpCache.get(mesh);
  if (known?.crease === crease) return known;
  const sharp = sharpEdges(mesh, crease);
  sharpCache.set(mesh, { crease, ...sharp });
  return sharp;
}

export function* traceLines(s: Scene, o: LineOptions): Job<LineWork> {
  const { mesh, p } = s;
  const { a, b, f0, f1 } = mesh.edge;
  const { sharp: sharps, smooth } = cachedSharp(mesh, o.crease);
  const reach = mesh.size * s.scale;
  const contour: Stroke[] = [];
  const inner: Stroke[] = [];
  const folds: Stroke[] = [];
  const hidden: Stroke[] = [];
  const hiddenFolds: Stroke[] = [];
  const emit = (ax: number, ay: number, bx: number, by: number, gone: readonly Interval[], into: Stroke[], under = hidden): void => {
    const cut = ([from, to]: Interval): Stroke => [
      [ax + (bx - ax) * from, ay + (by - ay) * from],
      [ax + (bx - ax) * to, ay + (by - ay) * to],
    ];
    for (const part of visibleParts(gone)) into.push(cut(part));
    if (o.hidden) for (const part of gone) under.push(cut(part));
  };
  for (let e = 0; e < a.length; e++) {
    if ((e & 0x3ff) === 0) yield (0.8 * e) / a.length;
    const i = a[e]! * 3;
    const j = b[e]! * 3;
    const ax = p[i]!;
    const ay = p[i + 1]!;
    const bx = p[j]!;
    const by = p[j + 1]!;
    const l = Math.hypot(bx - ax, by - ay);
    if (l < reach * 1e-7) continue;
    const sharp = sharps[e] === 1;
    const rim = f1[e]! < 0;
    if (!(o.edges && sharp) && !o.outline) continue;
    // Umrisskante: Beide Nachbarflächen liegen im Bild auf derselben Seite. Das gilt ohne Rücksicht auf den Drehsinn.
    let silhouette = rim;
    if (!rim) {
      const side = (t: number): number => {
        const c = apex(mesh.tri, t, a[e]!, b[e]!) * 3;
        const d = ((bx - ax) * (p[c + 1]! - ay) - (by - ay) * (p[c]! - ax)) / l;
        return Math.abs(d) < reach * 1e-6 ? 0 : Math.sign(d);
      };
      const s0 = side(f0[e]!);
      const s1 = side(f1[e]!);
      silhouette = s0 === s1 ? s0 !== 0 : s0 === 0 || s1 === 0;
    }
    if (!(o.edges && sharp) && !silhouette) continue;
    const gone = s.occluder.hidden(ax, ay, p[i + 2]!, bx, by, p[j + 2]!, a[e], b[e]);
    const full = gone.length === 1 && gone[0]![0] <= 0 && gone[0]![1] >= 1;
    if (full && !o.hidden) continue;
    const outer = silhouette && !full && atBackground(s, ax, ay, bx, by, l, o.pen);
    // Kleines Loch im Netz statt echter Rand: nur zeigen, wo es den Umriss bildet.
    if (rim && !sharp && !outer) continue;
    if (!sharp && !outer && !full && !stepsBack(s, ax, ay, bx, by, l, (p[i + 2]! + p[j + 2]!) / 2, o.pen)) continue;
    emit(ax, ay, bx, by, gone, outer ? contour : sharp ? inner : folds, sharp ? hidden : hiddenFolds);
  }
  if (o.edges)
    for (const [e, f] of smooth) {
      const [i, j, k, l] = [a[e]! * 3, b[e]! * 3, a[f]! * 3, b[f]! * 3];
      const mid = (n: number): [number, number] => [(p[i + n]! + p[j + n]!) / 2, (p[k + n]! + p[l + n]!) / 2];
      const [[ax, bx], [ay, by], [az, bz]] = [mid(0), mid(1), mid(2)];
      emit(ax, ay, bx, by, s.occluder.hidden(ax, ay, az, bx, by, bz), inner);
    }
  yield 0.85;
  const lines = tidy(contour, o.pen);
  yield 0.92;
  // Weiche Umrisse im Inneren zerfallen an unruhigen Netzen in Krümel, die keine Form zeigen.
  const inside = [...withoutLooseBits(tidy(inner, o.pen), lines, o.pen), ...tidy(folds, o.pen).filter((f) => strokeLength(f) > o.pen * 7)];
  yield 0.97;
  if (!o.hidden) return { contour: lines, inner: inside, hidden };
  const edges = tidy(mergeCollinear(hidden), o.pen);
  return { contour: lines, inner: inside, hidden: [...edges, ...withoutCrumbs(tidy(mergeCollinear(hiddenFolds), o.pen), [...lines, ...inside, ...edges], o.pen)] };
}

/** Weiche Umrisse verdeckter Freiformen zerfallen genauso. Kurze Stücke bleiben, wenn sie eine Kante oder einen langen Zug fortsetzen. */
function withoutCrumbs(folds: readonly Stroke[], edges: readonly Stroke[], pen: number): Stroke[] {
  const ink = new InkMap(pen);
  for (const s of edges) ink.add(s);
  const ends = (s: Stroke): [Point, Point] => [s[0]!, s[s.length - 1]!];
  const open = (s: Stroke): boolean => dist(...ends(s)) > pen * 2;
  const span = (s: Stroke): number => {
    const b = bbox([s])!;
    return Math.hypot(b.maxX - b.minX, b.maxY - b.minY);
  };
  const kept = folds.filter((s) => span(s) > pen * 24 || (open(s) && ends(s).some((p) => ink.has(p))));
  let rest = folds.filter((s) => !kept.includes(s) && open(s));
  for (let i = 0; i < kept.length && rest.length; i++) {
    const near = rest.filter((s) => ends(s).some((p) => ends(kept[i]!).some((q) => dist(p, q) < pen * 5)));
    kept.push(...near);
    rest = rest.filter((s) => !near.includes(s));
  }
  return kept;
}

/** Liegt neben der Kante der Hintergrund? */
function atBackground(s: Scene, ax: number, ay: number, bx: number, by: number, l: number, pen: number): boolean {
  const off = pen * 0.25;
  const nx = (-(by - ay) / l) * off;
  const ny = ((bx - ax) / l) * off;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  return s.occluder.frontAt(mx + nx, my + ny) === -Infinity || s.occluder.frontAt(mx - nx, my - ny) === -Infinity;
}

/**
 * Fällt die Fläche hinter einem inneren Umriss merklich zurück? An unruhigen Netzen kippen sonst lauter kleine
 * Flächen über die Kante und füllen flache Stellen mit Gekritzel.
 */
function stepsBack(s: Scene, ax: number, ay: number, bx: number, by: number, l: number, d: number, pen: number): boolean {
  const off = pen * 0.2;
  const nx = (-(by - ay) / l) * off;
  const ny = ((bx - ax) / l) * off;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  return d - Math.min(s.occluder.frontAt(mx + nx, my + ny), s.occluder.frontAt(mx - nx, my - ny)) > s.mesh.size * s.scale * 0.008;
}

/** Kurze Knicke bleiben nur, wenn sie geschlossen sind oder an etwas Größerem hängen; einzelne Häkchen sind Netzfehler. */
function withoutLooseBits(inner: readonly Stroke[], contour: readonly Stroke[], pen: number): Stroke[] {
  const long = (s: Stroke): boolean => strokeLength(s) > pen * (dist(s[0]!, s[s.length - 1]!) < pen * 0.1 ? 3 : 6);
  const ink = new InkMap(pen);
  for (const s of contour) ink.add(s);
  for (const s of inner) if (long(s)) ink.add(s);
  return inner.filter((s) => long(s) || (strokeLength(s) > pen * 2 && (ink.has(s[0]!) || ink.has(s[s.length - 1]!))));
}

/**
 * In geraden Ansichten liegen viele verdeckte Kanten genau übereinander, etwa beide Ränder einer Bohrung.
 * Strecken auf derselben Geraden werden vereinigt, sonst fährt der Stift dieselbe Stelle mehrmals ab.
 */
function mergeCollinear(pieces: readonly Stroke[]): Stroke[] {
  const lines = new Map<string, { u: Point; off: number; spans: Interval[] }>();
  for (const [p, q] of pieces as [Point, Point][]) {
    const l = dist(p, q);
    if (l < 1e-6) continue;
    let u: Point = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    if (u[0] < -1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] < 0)) u = [-u[0], -u[1]];
    const off = p[0] * -u[1] + p[1] * u[0];
    const key = `${Math.round((Math.atan2(u[1], u[0]) * 180) / Math.PI)}|${Math.round(off / 0.05)}`;
    const a = p[0] * u[0] + p[1] * u[1];
    const b = q[0] * u[0] + q[1] * u[1];
    const line = lines.get(key);
    if (line) line.spans.push([Math.min(a, b), Math.max(a, b)]);
    else lines.set(key, { u, off, spans: [[Math.min(a, b), Math.max(a, b)]] });
  }
  return [...lines.values()].flatMap(({ u, off, spans }) =>
    merge(spans).map(([a, b]): Stroke => [
      [u[0] * a - u[1] * off, u[1] * a + u[0] * off],
      [u[0] * b - u[1] * off, u[1] * b + u[0] * off],
    ]),
  );
}

/** Einzelne Kantenstücke zu langen Zügen verbinden, Krümel entfernen, überflüssige Punkte streichen. */
export function tidy(pieces: readonly Stroke[], pen: number): Stroke[] {
  const joined = linkStrokes(linkStrokes(pieces, 1e-4), pen * 0.12);
  const long = linkStrokes(
    joined.filter((s) => strokeLength(s) > pen * 0.25),
    pen * 0.7,
    0.5,
  );
  return long.filter((s) => strokeLength(s) > pen * 0.8 || dist(s[0]!, s[s.length - 1]!) > pen * 0.5).map((s) => simplify(s, pen * 0.04));
}
