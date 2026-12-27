import { EngineError } from '../errors.ts';
import type { Job } from '../job.ts';

/** Verschweißtes Dreiecksnetz in mm, Z zeigt nach oben. */
export interface Mesh {
  /** x, y, z je Ecke. */
  pos: Float64Array;
  /** Drei Ecken je Dreieck. */
  tri: Uint32Array;
  /** Einheitsnormale je Dreieck. */
  normal: Float32Array;
  edge: EdgeTable;
  min: [number, number, number];
  max: [number, number, number];
  /** Länge der Raumdiagonale. */
  size: number;
  report: MeshReport;
}

export interface EdgeTable {
  a: Uint32Array;
  b: Uint32Array;
  /** Angrenzende Dreiecke; -1 = offener Rand, bei f1 zusätzlich -2 = mehr als zwei Flächen. */
  f0: Int32Array;
  f1: Int32Array;
  /** Knick in Grad, 0 = eben; offene und mehrfach belegte Kanten zählen als 180. Unabhängig vom Drehsinn der Flächen. */
  bend: Float32Array;
  /** So viele Dreiecke sind in die Kanten eingegangen; danach folgen nur noch Schnittflächen. */
  faces: number;
}

export interface MeshReport {
  /** Dreiecke in der Datei. */
  read: number;
  /** Entartete und doppelte Dreiecke, die weggefallen sind. */
  dropped: number;
  openEdges: number;
  nonManifoldEdges: number;
}

export const MAX_TRIANGLES = 1_500_000;
/** Größte Koordinate in mm. Alles darüber ist kein druckbares Modell, sondern eine kaputte Datei. */
export const MAX_COORDINATE = 1e6;

export const tooManyTriangles = (n: number): EngineError =>
  new EngineError('model-too-large', {
    de: `Das Modell hat zu viele Dreiecke (${n.toLocaleString('de-DE')}, höchstens ${MAX_TRIANGLES.toLocaleString('de-DE')}). Verkleinere das Netz in deinem Slicer.`,
    en: `The model has too many triangles (${n.toLocaleString('en-GB')}, at most ${MAX_TRIANGLES.toLocaleString('en-GB')}). Simplify the mesh in your slicer.`,
  });
export const emptyModel = (): EngineError =>
  new EngineError('model-empty', { de: 'In der Datei steckt kein Netz aus Dreiecken.', en: 'The file contains no triangle mesh.' });
export const badNumbers = (): EngineError =>
  new EngineError('model-numbers', { de: 'Das Modell enthält ungültige Koordinaten.', en: 'The model contains invalid coordinates.' });

/** Rohe Dreiecke: Ecken und Verweise darauf, wie sie aus der Datei kommen. */
export interface Soup {
  pos: Float64Array;
  tri: Uint32Array;
}

const hash3 = (x: number, y: number, z: number): number => {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
};
const tableSize = (n: number): number => 1 << Math.ceil(Math.log2(Math.max(16, n * 2)));

function* weld(pos: Float64Array, eps: number): Job<{ pos: Float64Array; map: Uint32Array }> {
  const n = pos.length / 3;
  const map = new Uint32Array(n);
  const mask = tableSize(n) - 1;
  const table = new Int32Array(mask + 1).fill(-1);
  const next = new Int32Array(n).fill(-1);
  const out = new Float64Array(pos.length);
  // Zellen sind viermal so groß wie die Toleranz: fast immer genügt ein Blick in eine einzige.
  const cell = eps * 4;
  let count = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 0x3fff) === 0) yield i / n;
    const x = pos[i * 3]!;
    const y = pos[i * 3 + 1]!;
    const z = pos[i * 3 + 2]!;
    const x0 = Math.floor((x - eps) / cell);
    const x1 = Math.floor((x + eps) / cell);
    const y0 = Math.floor((y - eps) / cell);
    const y1 = Math.floor((y + eps) / cell);
    const z0 = Math.floor((z - eps) / cell);
    const z1 = Math.floor((z + eps) / cell);
    let found = -1;
    for (let cx = x0; cx <= x1 && found < 0; cx++)
      for (let cy = y0; cy <= y1 && found < 0; cy++)
        for (let cz = z0; cz <= z1 && found < 0; cz++)
          for (let k = table[hash3(cx, cy, cz) & mask]!; k >= 0; k = next[k]!) {
            if (Math.abs(out[k * 3]! - x) <= eps && Math.abs(out[k * 3 + 1]! - y) <= eps && Math.abs(out[k * 3 + 2]! - z) <= eps) {
              found = k;
              break;
            }
          }
    if (found < 0) {
      found = count++;
      out[found * 3] = x;
      out[found * 3 + 1] = y;
      out[found * 3 + 2] = z;
      const h = hash3(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)) & mask;
      next[found] = table[h]!;
      table[h] = found;
    }
    map[i] = found;
  }
  return { pos: out.slice(0, count * 3), map };
}

/** Prüft, verschweißt und räumt auf. Drehsinn und Lücken bleiben, wie sie sind: Die Zeichnung kommt damit zurecht. */
export function* buildMesh(soup: Soup): Job<Mesh> {
  const read = soup.tri.length / 3;
  if (read > MAX_TRIANGLES) throw tooManyTriangles(read);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const corners = soup.pos.length / 3;
  // Auch unbenutzte Ecken prüfen: Das Verschweißen zählt Zellen hoch und braucht dafür kleine Zahlen.
  for (const c of soup.pos) if (!(Math.abs(c) <= MAX_COORDINATE)) throw badNumbers();
  for (const v of soup.tri) {
    if (v >= corners) throw badNumbers();
    for (let k = 0; k < 3; k++) {
      const c = soup.pos[v * 3 + k]!;
      if (c < min[k]!) min[k] = c;
      if (c > max[k]!) max[k] = c;
    }
  }
  const size = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  if (!read || !(size > 0)) throw emptyModel();
  // Gleitkomma-Reste aus Float32-Dateien liegen bei rund 1e-7 des Abstands zum Nullpunkt.
  const reach = Math.max(size, ...max.map(Math.abs), ...min.map(Math.abs));
  const eps = Math.max(size * 1e-6, reach * 3e-7);
  const welder = weld(soup.pos, eps);
  let w = welder.next();
  while (!w.done) {
    yield w.value * 0.5;
    w = welder.next();
  }
  const { pos, map } = w.value;

  const tri = new Uint32Array(soup.tri.length);
  const normal = new Float32Array(soup.tri.length);
  const mask = tableSize(read) - 1;
  const seen = new Int32Array(mask + 1).fill(-1);
  const minArea = eps * eps;
  let n = 0;
  for (let t = 0; t < read; t++) {
    if ((t & 0x3fff) === 0) yield 0.5 + (0.2 * t) / read;
    const a = map[soup.tri[t * 3]!]!;
    const b = map[soup.tri[t * 3 + 1]!]!;
    const c = map[soup.tri[t * 3 + 2]!]!;
    if (a === b || b === c || a === c) continue;
    const ux = pos[b * 3]! - pos[a * 3]!;
    const uy = pos[b * 3 + 1]! - pos[a * 3 + 1]!;
    const uz = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
    const vx = pos[c * 3]! - pos[a * 3]!;
    const vy = pos[c * 3 + 1]! - pos[a * 3 + 1]!;
    const vz = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l <= minArea) continue;
    const lo = Math.min(a, b, c);
    const hi = Math.max(a, b, c);
    const mid = a + b + c - lo - hi;
    let h = hash3(lo, mid, hi) & mask;
    let twin = false;
    while (seen[h]! >= 0) {
      const o = seen[h]! * 3;
      const p = tri[o]!;
      const q = tri[o + 1]!;
      const r = tri[o + 2]!;
      if (Math.min(p, q, r) === lo && Math.max(p, q, r) === hi && p + q + r === lo + mid + hi) {
        twin = true;
        break;
      }
      h = (h + 1) & mask;
    }
    if (twin) continue;
    seen[h] = n;
    tri.set([a, b, c], n * 3);
    normal.set([nx / l, ny / l, nz / l], n * 3);
    n++;
  }
  if (!n) throw emptyModel();
  const kept = tri.slice(0, n * 3);
  const edge = yield* edgeTable(kept, pos);
  let openEdges = 0;
  let nonManifoldEdges = 0;
  for (const f of edge.f1) {
    if (f === -1) openEdges++;
    else if (f === -2) nonManifoldEdges++;
  }
  return { pos, tri: kept, normal: normal.slice(0, n * 3), edge, min, max, size, report: { read, dropped: read - n, openEdges, nonManifoldEdges } };
}

function* edgeTable(tri: Uint32Array, pos: Float64Array): Job<EdgeTable> {
  const m = tri.length;
  const mask = tableSize(m) - 1;
  const table = new Int32Array(mask + 1).fill(-1);
  const a = new Uint32Array(m);
  const b = new Uint32Array(m);
  const f0 = new Int32Array(m);
  const f1 = new Int32Array(m).fill(-1);
  let n = 0;
  for (let i = 0; i < m; i++) {
    if ((i & 0x7fff) === 0) yield 0.7 + (0.3 * i) / m;
    const t = (i / 3) | 0;
    const p = tri[i]!;
    const q = tri[t * 3 + ((i + 1) % 3)]!;
    const lo = Math.min(p, q);
    const hi = Math.max(p, q);
    let h = hash3(lo, hi, 7) & mask;
    while (table[h]! >= 0 && !(a[table[h]!] === lo && b[table[h]!] === hi)) h = (h + 1) & mask;
    const e = table[h]!;
    if (e < 0) {
      table[h] = n;
      a[n] = lo;
      b[n] = hi;
      f0[n] = t;
      n++;
    } else f1[e] = f1[e] === -1 ? t : -2;
  }
  const bend = new Float32Array(n).fill(180);
  for (let e = 0; e < n; e++) if (f1[e]! >= 0) bend[e] = bendAt(tri, pos, a[e]!, b[e]!, f0[e]!, f1[e]!);
  return { a: a.slice(0, n), b: b.slice(0, n), f0: f0.slice(0, n), f1: f1.slice(0, n), bend, faces: m / 3 };
}

/** Die Ecke von Dreieck `t`, die weder `a` noch `b` ist. */
export const apex = (tri: Uint32Array, t: number, a: number, b: number): number => {
  const p = tri[t * 3]!;
  const q = tri[t * 3 + 1]!;
  return p !== a && p !== b ? p : q !== a && q !== b ? q : tri[t * 3 + 2]!;
};

function bendAt(tri: Uint32Array, pos: Float64Array, a: number, b: number, t0: number, t1: number): number {
  const ex = pos[b * 3]! - pos[a * 3]!;
  const ey = pos[b * 3 + 1]! - pos[a * 3 + 1]!;
  const ez = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
  const l2 = ex * ex + ey * ey + ez * ez;
  const side = (t: number): [number, number, number] => {
    const c = apex(tri, t, a, b);
    const x = pos[c * 3]! - pos[a * 3]!;
    const y = pos[c * 3 + 1]! - pos[a * 3 + 1]!;
    const z = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
    const k = (x * ex + y * ey + z * ez) / l2;
    const v: [number, number, number] = [x - k * ex, y - k * ey, z - k * ez];
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const p = side(t0);
  const q = side(t1);
  const cos = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Kopie mit gedrehten Achsen für Dateien, in denen Y nach oben zeigt. */
export function yUpToZUp(m: Mesh): Mesh {
  const turn = (v: Float64Array | Float32Array): void => {
    for (let i = 0; i < v.length; i += 3) {
      const y = v[i + 1]!;
      v[i + 1] = -v[i + 2]!;
      v[i + 2] = y;
    }
  };
  const pos = m.pos.slice();
  const normal = m.normal.slice();
  turn(pos);
  turn(normal);
  return { ...m, pos, normal, min: [m.min[0], -m.max[2], m.min[1]], max: [m.max[0], -m.min[2], m.max[1]] };
}

/** Grobes Netz für die Vorschau beim Drehen: Ecken in Zellen zusammenfassen, bis höchstens `target` Dreiecke bleiben. */
export function* coarsen(m: Mesh, target: number): Job<Mesh> {
  if (m.tri.length / 3 <= target) return m;
  // Eine geschlossene Fläche füllt rund 2·(Größe/Zelle)² Dreiecke; danach nur noch nachregeln.
  let cells = Math.max(8, Math.sqrt(target / 2));
  for (let round = 0; ; round++) {
    const cell = m.size / cells;
    const ids = new Map<number, number>();
    const sum: number[] = [];
    const count: number[] = [];
    const map = new Uint32Array(m.pos.length / 3);
    for (let i = 0; i < map.length; i++) {
      if ((i & 0x3fff) === 0) yield 0.5;
      const x = Math.floor((m.pos[i * 3]! - m.min[0]) / cell);
      const y = Math.floor((m.pos[i * 3 + 1]! - m.min[1]) / cell);
      const z = Math.floor((m.pos[i * 3 + 2]! - m.min[2]) / cell);
      const key = (x * 4096 + y) * 4096 + z;
      let id = ids.get(key);
      if (id === undefined) {
        id = count.length;
        ids.set(key, id);
        sum.push(0, 0, 0);
        count.push(0);
      }
      for (let k = 0; k < 3; k++) sum[id * 3 + k]! += m.pos[i * 3 + k]!;
      count[id]!++;
      map[i] = id;
    }
    let left = 0;
    const tri = new Uint32Array(m.tri.length);
    for (let t = 0; t < m.tri.length; t += 3) {
      const a = map[m.tri[t]!]!;
      const b = map[m.tri[t + 1]!]!;
      const c = map[m.tri[t + 2]!]!;
      if (a !== b && b !== c && a !== c) {
        tri.set([a, b, c], left);
        left += 3;
      }
    }
    if (left / 3 > target && round < 6) {
      cells *= Math.sqrt(target / (left / 3)) * 0.95;
      continue;
    }
    if (!left) return m;
    const small = yield* buildMesh({ pos: Float64Array.from(sum, (v, i) => v / count[(i / 3) | 0]!), tri: tri.slice(0, left) });
    // Rahmen und Maße kommen vom Original, damit die Vorschau beim Umschalten nicht springt.
    return { ...small, min: m.min, max: m.max, size: m.size, report: m.report };
  }
}
