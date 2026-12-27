import { bbox, simplify } from '../geometry.ts';
import type { Job } from '../job.ts';
import { linkStrokes } from '../linking.ts';
import type { Point, Stroke } from '../types.ts';
import { buildMesh, type Mesh } from './mesh.ts';

export interface Section {
  /** Rest des Modells samt Schnittfläche. Die Schnittfläche verdeckt, trägt aber keine Kanten bei. */
  mesh: Mesh;
  /** Umrisse der Schnittfläche in Modellkoordinaten, je Ring x, y, z hintereinander. */
  rings: Float64Array[];
}

/**
 * Schneidet alles weg, was auf der Achse über `at` liegt (`above`) oder darunter. Offene und löchrige Netze
 * ergeben offene Ränder; die werden mit einer Geraden geschlossen.
 */
export function* cut(m: Mesh, axis: 0 | 1 | 2, at: number, above: boolean): Job<Section | null> {
  // Ein Hauch Versatz, damit keine Ecke genau auf der Ebene liegt; sonst zerfällt der Rand.
  const level = at + m.size * 1.37e-6;
  const sign = above ? 1 : -1;
  const far = (v: number): number => (m.pos[v * 3 + axis]! - level) * sign;
  const pos: number[] = [];
  const tri: number[] = [];
  const old = new Map<number, number>();
  const fresh = new Map<number, number>();
  const corner = (v: number): number => {
    let id = old.get(v);
    if (id === undefined) {
      id = pos.length / 3;
      pos.push(m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!);
      old.set(v, id);
    }
    return id;
  };
  const between = (v: number, w: number): number => {
    const [lo, hi] = v < w ? [v, w] : [w, v];
    const key = lo * 0x4000000 + hi;
    let id = fresh.get(key);
    if (id === undefined) {
      const t = far(lo) / (far(lo) - far(hi));
      id = pos.length / 3;
      for (let k = 0; k < 3; k++) pos.push(k === axis ? level : m.pos[lo * 3 + k]! + (m.pos[hi * 3 + k]! - m.pos[lo * 3 + k]!) * t);
      fresh.set(key, id);
    }
    return id;
  };
  const rim: Stroke[] = [];
  const [ua, va] = axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1];
  const flat = (id: number): Point => [pos[id * 3 + ua]!, pos[id * 3 + va]!];
  for (let t = 0; t < m.tri.length; t += 3) {
    if ((t & 0xffff) === 0) yield (0.4 * t) / m.tri.length;
    const v = [m.tri[t]!, m.tri[t + 1]!, m.tri[t + 2]!];
    const over = v.map((x) => far(x) > 0);
    const n = over.filter(Boolean).length;
    if (n === 3) continue;
    if (n === 0) {
      tri.push(...v.map(corner));
      continue;
    }
    // Die einzelne Ecke nach vorn drehen, Drehsinn bleibt.
    const k = n === 1 ? over.indexOf(true) : over.indexOf(false);
    const [a, b, c] = [v[k]!, v[(k + 1) % 3]!, v[(k + 2) % 3]!];
    const p = between(a, b);
    const q = between(a, c);
    if (n === 1) tri.push(p, corner(b), corner(c), p, corner(c), q);
    else tri.push(corner(a), p, q);
    rim.push([flat(p), flat(q)]);
  }
  if (!tri.length || !rim.length) return null;
  const rest = yield* buildMesh({ pos: Float64Array.from(pos), tri: Uint32Array.from(tri) });
  const loops = linkStrokes(linkStrokes(rim, m.size * 1e-6), m.size * 0.02)
    .map((s) => simplify(s, m.size * 1e-4))
    .filter((s) => s.length > 2);
  const lift = (p: Point): [number, number, number] => {
    const out: [number, number, number] = [0, 0, 0];
    out[axis] = level;
    out[ua] = p[0];
    out[va] = p[1];
    return out;
  };
  const cap = trapezoids(loops);
  const base = rest.pos.length / 3;
  const capPos = new Float64Array(rest.pos.length + cap.length * 3);
  capPos.set(rest.pos);
  cap.forEach((p, i) => capPos.set(lift(p), (base + i) * 3));
  const allTri = new Uint32Array(rest.tri.length + cap.length);
  allTri.set(rest.tri);
  for (let i = 0; i < cap.length; i++) allTri[rest.tri.length + i] = base + i;
  const normal = new Float32Array(allTri.length);
  normal.set(rest.normal);
  for (let i = rest.normal.length; i < normal.length; i += 3) normal[i + axis] = sign;
  return {
    mesh: { ...rest, pos: capPos, tri: allTri, normal, min: m.min, max: m.max, size: m.size },
    rings: loops.map((l) => Float64Array.from(l.flatMap(lift))),
  };
}

/** Zerlegt die Fläche zwischen den Ringen (gerade-ungerade) in waagerechte Trapeze, je zwei Dreiecke. */
function trapezoids(rings: readonly Stroke[]): Point[] {
  const box = bbox(rings);
  if (!box) return [];
  const thin = (box.maxY - box.minY) * 1e-7;
  const ys = [...new Set(rings.flat().map((p) => p[1]))].sort((a, b) => a - b);
  const edges = rings.flatMap((r) => r.map((p, i): [Point, Point] => [p, r[(i + 1) % r.length]!])).filter(([a, b]) => a[1] !== b[1]);
  for (const e of edges) if (e[0][1] > e[1][1]) e.reverse();
  edges.sort((a, b) => a[0][1] - b[0][1]);
  const out: Point[] = [];
  let active: [Point, Point][] = [];
  let next = 0;
  for (let k = 0; k + 1 < ys.length; k++) {
    const y0 = ys[k]!;
    const y1 = ys[k + 1]!;
    while (next < edges.length && edges[next]![0][1] <= y0) active.push(edges[next++]!);
    active = active.filter((e) => e[1][1] > y0);
    if (y1 - y0 < thin) continue;
    const x = ([a, b]: [Point, Point], y: number): number => a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
    const cuts = active.map((e): [number, number] => [x(e, y0), x(e, y1)]).sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const [a0, a1] = cuts[i]!;
      const [b0, b1] = cuts[i + 1]!;
      out.push([a0, y0], [b0, y0], [b1, y1], [a0, y0], [b1, y1], [a1, y1]);
    }
  }
  return out;
}
