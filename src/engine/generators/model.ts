import { EngineError } from '../errors.ts';
import { dist, lerp } from '../geometry.ts';
import { bool, flag, label as L, num, number, type ParamValues, select, str } from '../params.ts';
import type { Point, Stroke } from '../types.ts';
import { drawing, sizeParam } from './common.ts';
import type { Generator } from './types.ts';

export const MAX_TRIANGLES = 400_000;
export const MAX_STL_BYTES = 60e6;

/** Dreiecksnetz mit zusammengeführten Ecken, um die Mitte zentriert. */
export interface Mesh {
  verts: Float64Array;
  /** Drei Eckennummern je Dreieck. */
  faces: Int32Array;
  /** Je Kante Anfang, Ende und die beiden Dreiecke (-1 = Rand). */
  edges: Int32Array;
  normals: Float64Array;
  /** Halbmesser der Umkugel. */
  radius: number;
}

const bad = (de: string, en: string): EngineError => new EngineError('stl', { de, en });

function readTriangles(bytes: Uint8Array): Float32Array {
  if (bytes.length > MAX_STL_BYTES) throw bad('Die STL-Datei ist größer als 60 MB.', 'The STL file is larger than 60 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tooMany = (n: number): EngineError => bad(`Das Modell hat ${n.toLocaleString('de')} Dreiecke, mehr als ${MAX_TRIANGLES.toLocaleString('de')} gehen nicht.`, `The model has ${n.toLocaleString('en')} triangles; the limit is ${MAX_TRIANGLES.toLocaleString('en')}.`);
  const count = bytes.length >= 84 ? view.getUint32(80, true) : 0;
  // Die Zahl im Kopf gilt nur, wenn die Datei wirklich so viele Dreiecke enthält.
  if (count > 0 && 84 + count * 50 <= bytes.length && bytes.length - 84 - count * 50 < 1024) {
    if (count > MAX_TRIANGLES) throw tooMany(count);
    const out = new Float32Array(count * 9);
    for (let t = 0; t < count; t++) for (let k = 0; k < 9; k++) out[t * 9 + k] = view.getFloat32(84 + t * 50 + 12 + k * 4, true);
    return out;
  }
  const text = new TextDecoder().decode(bytes);
  if (!/^\s*solid/i.test(text)) throw bad('Das ist keine vollständige STL-Datei.', 'This is not a complete STL file.');
  const list: number[] = [];
  for (const m of text.matchAll(/vertex[ \t]+(\S{1,40})[ \t]+(\S{1,40})[ \t]+(\S{1,40})/gi)) {
    list.push(Number(m[1]), Number(m[2]), Number(m[3]));
    if (list.length > MAX_TRIANGLES * 9) throw tooMany(list.length / 9);
  }
  return Float32Array.from(list.slice(0, list.length - (list.length % 9)));
}

export function parseStl(bytes: Uint8Array): Mesh {
  const raw = readTriangles(bytes);
  if (raw.length < 9) throw bad('In der STL-Datei sind keine Dreiecke.', 'The STL file contains no triangles.');
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i]!;
    if (!Number.isFinite(v)) throw bad('Die STL-Datei enthält ungültige Zahlen.', 'The STL file contains invalid numbers.');
    lo[i % 3] = Math.min(lo[i % 3]!, v);
    hi[i % 3] = Math.max(hi[i % 3]!, v);
  }
  const span = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!);
  if (!(span > 0)) throw bad('Das Modell hat keine Ausdehnung.', 'The model has no extent.');
  // STL kennt keine gemeinsamen Ecken. Ein Raster von 1/100000 der Größe führt sie zusammen; drei 17-Bit-Zahlen passen in ein double.
  const grid = 1e5 / span;
  const seen = new Map<number, number>();
  const verts: number[] = [];
  const faces: number[] = [];
  for (let t = 0; t < raw.length; t += 9) {
    const ids = [0, 3, 6].map((o) => {
      const q = [0, 1, 2].map((k) => Math.round((raw[t + o + k]! - lo[k]!) * grid));
      const key = (q[0]! * 131072 + q[1]!) * 131072 + q[2]!;
      let id = seen.get(key);
      if (id === undefined) {
        id = verts.length / 3;
        seen.set(key, id);
        for (let k = 0; k < 3; k++) verts.push(raw[t + o + k]! - (lo[k]! + hi[k]!) / 2);
      }
      return id;
    });
    if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) faces.push(...ids);
  }
  if (!faces.length) throw bad('In der STL-Datei sind keine Dreiecke.', 'The STL file contains no triangles.');
  const n = verts.length / 3;
  let radius = 0;
  for (let i = 0; i < verts.length; i += 3) radius = Math.max(radius, Math.hypot(verts[i]!, verts[i + 1]!, verts[i + 2]!));
  const normals = new Float64Array(faces.length);
  const edgeAt = new Map<number, number>();
  const edges: number[] = [];
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [faces[f]! * 3, faces[f + 1]! * 3, faces[f + 2]! * 3];
    const u = [0, 1, 2].map((k) => verts[b + k]! - verts[a + k]!);
    const v = [0, 1, 2].map((k) => verts[c + k]! - verts[a + k]!);
    const m = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...m) || 1;
    for (let k = 0; k < 3; k++) normals[f + k] = m[k]! / l;
    for (let k = 0; k < 3; k++) {
      const p = faces[f + k]!;
      const q = faces[f + ((k + 1) % 3)]!;
      const key = Math.min(p, q) * n + Math.max(p, q);
      const at = edgeAt.get(key);
      if (at === undefined) {
        edgeAt.set(key, edges.length);
        edges.push(p, q, f / 3, -1);
      } else if (edges[at + 3] === -1) edges[at + 3] = f / 3;
    }
  }
  return { verts: Float64Array.from(verts), faces: Int32Array.from(faces), edges: Int32Array.from(edges), normals, radius };
}

type Matrix3 = readonly number[];
const DEG = Math.PI / 180;

/** Drehung wie in v1 (Euler XYZ), zeilenweise. */
function rotation(x: number, y: number, z: number): Matrix3 {
  const [a, b, c, d, e, f] = [Math.cos(x * DEG), Math.sin(x * DEG), Math.cos(y * DEG), Math.sin(y * DEG), Math.cos(z * DEG), Math.sin(z * DEG)];
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
}
const multiply = (p: Matrix3, q: Matrix3): Matrix3 => Array.from({ length: 9 }, (_, i) => [0, 1, 2].reduce((s, k) => s + p[Math.floor(i / 3) * 3 + k]! * q[k * 3 + (i % 3)]!, 0));

export interface View {
  rotX: number;
  rotY: number;
  rotZ: number;
}
export const MODEL_VIEWS = {
  default: { rotX: 25.7, rotY: 36, rotZ: 0 },
  front: { rotX: 0, rotY: 0, rotZ: 0 },
  top: { rotX: 90, rotY: 0, rotZ: 0 },
  iso: { rotX: 35.3, rotY: 45, rotZ: 0 },
} as const satisfies Record<string, View>;

/** Freies Drehen mit der Maus: `dx`, `dy` in Grad um die Bildschirmachsen. */
export function orbit(view: View, dx: number, dy: number): View {
  const m = multiply(multiply(rotation(0, dx, 0), rotation(dy, 0, 0)), rotation(view.rotX, view.rotY, view.rotZ));
  const y = Math.asin(Math.max(-1, Math.min(1, m[2]!)));
  const flat = Math.abs(m[2]!) > 0.99999;
  const round = (r: number): number => Math.round((r / DEG) * 100) / 100;
  return { rotX: round(flat ? Math.atan2(m[7]!, m[4]!) : Math.atan2(-m[5]!, m[8]!)), rotY: round(y), rotZ: round(flat ? 0 : Math.atan2(-m[1]!, m[0]!)) };
}

/** Kleinster Abstand, ab dem etwas als davor gilt, als Anteil des Halbmessers. */
const BIAS = 0.012;
const DEPTH_SIZE = 900;

/** Tiefenbild der gedrehten Ecken: je Pixel der Punkt, der dem Betrachter am nächsten ist. */
function depthMap(mesh: Mesh, view: Float64Array): Float32Array {
  const depth = new Float32Array(DEPTH_SIZE * DEPTH_SIZE).fill(-Infinity);
  const px = (v: number): number => ((v / mesh.radius + 1) / 2) * (DEPTH_SIZE - 1);
  for (let f = 0; f < mesh.faces.length; f += 3) {
    const [a, b, c] = [mesh.faces[f]! * 3, mesh.faces[f + 1]! * 3, mesh.faces[f + 2]! * 3];
    const [ax, ay, bx, by, cx, cy] = [px(view[a]!), px(view[a + 1]!), px(view[b]!), px(view[b + 1]!), px(view[c]!), px(view[c + 1]!)];
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(area) < 1e-9) continue;
    const y1 = Math.min(DEPTH_SIZE - 1, Math.ceil(Math.max(ay, by, cy)));
    const x1 = Math.min(DEPTH_SIZE - 1, Math.ceil(Math.max(ax, bx, cx)));
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= y1; y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= x1; x++) {
        const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area;
        const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area;
        if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
        const z = u * view[a + 2]! + v * view[b + 2]! + (1 - u - v) * view[c + 2]!;
        if (z > depth[y * DEPTH_SIZE + x]!) depth[y * DEPTH_SIZE + x] = z;
      }
  }
  return depth;
}

function dashes(a: Point, b: Point, dash: number): Stroke[] {
  const l = dist(a, b);
  const out: Stroke[] = [];
  for (let t = 0; t < l; t += dash * 1.7) out.push([lerp(a, b, t / l), lerp(a, b, Math.min(1, (t + dash) / l))]);
  return out;
}

export const model: Generator = {
  id: 'model',
  label: L('3D-Modell als Zeichnung', '3D model as drawing'),
  needs: { kind: 'mesh', label: L('STL-Datei', 'STL file'), accept: '.stl,model/stl' },
  params: [
    sizeParam(),
    number('crease', L('Kantenwinkel', 'Edge angle'), 1, 90, 1, 30, '°', { v1: 'inpModelCrease', hint: L('Kanten zwischen flacheren Flächen fallen weg.', 'Edges between flatter faces are dropped.') }),
    bool('silhouette', L('Außenkontur', 'Silhouette'), true, { v1: 'inpModelSilhouette' }),
    select('hidden', L('Verdeckte Kanten', 'Hidden edges'), [['all', 'Alle zeichnen (Drahtgitter)', 'Draw all (wireframe)'], ['visible', 'Nur sichtbare', 'Visible only'], ['dashed', 'Verdeckte gestrichelt', 'Hidden dashed']], 'visible', { v1: 'inpModelHidden' }),
    bool('zUp', L('Z zeigt nach oben', 'Z points up'), true, { v1: 'inpModelZup' }),
    number('rotX', L('Drehung X', 'Rotation X'), -180, 180, 0.1, MODEL_VIEWS.default.rotX, '°'),
    number('rotY', L('Drehung Y', 'Rotation Y'), -180, 180, 0.1, MODEL_VIEWS.default.rotY, '°'),
    number('rotZ', L('Drehung Z', 'Rotation Z'), -180, 180, 0.1, MODEL_VIEWS.default.rotZ, '°'),
  ],
  run(p, { input }) {
    if (input?.kind !== 'mesh') return drawing([], 0, 0);
    return projectMesh(input.mesh, p);
  },
};

function projectMesh(mesh: Mesh, p: ParamValues): ReturnType<Generator['run']> {
  const size = num(p, 'size');
  const turn = multiply(rotation(num(p, 'rotX'), num(p, 'rotY'), num(p, 'rotZ')), flag(p, 'zUp') ? [1, 0, 0, 0, 0, 1, 0, -1, 0] : [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const view = new Float64Array(mesh.verts.length);
  for (let i = 0; i < view.length; i += 3) for (let r = 0; r < 3; r++) view[i + r] = turn[r * 3]! * mesh.verts[i]! + turn[r * 3 + 1]! * mesh.verts[i + 1]! + turn[r * 3 + 2]! * mesh.verts[i + 2]!;
  const facing = (f: number): number => turn[6]! * mesh.normals[f * 3]! + turn[7]! * mesh.normals[f * 3 + 1]! + turn[8]! * mesh.normals[f * 3 + 2]!;
  const flat = Math.cos(num(p, 'crease') * DEG);
  const mode = str(p, 'hidden');
  const depth = mode === 'all' ? null : depthMap(mesh, view);
  const visible = (x: number, y: number, z: number): boolean => {
    const px = Math.round(((x / mesh.radius + 1) / 2) * (DEPTH_SIZE - 1));
    const py = Math.round(((y / mesh.radius + 1) / 2) * (DEPTH_SIZE - 1));
    // Die eigene Fläche liegt neben der Kante oft schon näher. Es zählt deshalb die fernste Fläche ringsum; Hintergrund macht sichtbar.
    let far = Infinity;
    for (let v = py - 1; v <= py + 1; v++)
      for (let u = px - 1; u <= px + 1; u++) {
        const d = u < 0 || v < 0 || u >= DEPTH_SIZE || v >= DEPTH_SIZE ? -Infinity : depth![v * DEPTH_SIZE + u]!;
        if (d < far) far = d;
      }
    return z >= far - BIAS * mesh.radius;
  };
  // Die Umkugel bestimmt die Größe: Beim Drehen bleibt das Modell gleich groß und an seinem Platz.
  const k = size / (2 * mesh.radius);
  const paper = (x: number, y: number): Point => [size / 2 + x * k, size / 2 - y * k];
  const dash = Math.max(1.2, size * 0.012);
  const out: Stroke[] = [];
  for (let e = 0; e < mesh.edges.length; e += 4) {
    const [f, g] = [mesh.edges[e + 2]!, mesh.edges[e + 3]!];
    const dot = g < 0 ? -1 : mesh.normals[f * 3]! * mesh.normals[g * 3]! + mesh.normals[f * 3 + 1]! * mesh.normals[g * 3 + 1]! + mesh.normals[f * 3 + 2]! * mesh.normals[g * 3 + 2]!;
    const outline = flag(p, 'silhouette') && g >= 0 && facing(f) > 1e-9 !== facing(g) > 1e-9 && dot < 0.99999;
    if (dot > flat && !outline) continue;
    const [a, b] = [mesh.edges[e]! * 3, mesh.edges[e + 1]! * 3];
    const at = (t: number): [number, number, number] => [view[a]! + (view[b]! - view[a]!) * t, view[a + 1]! + (view[b + 1]! - view[a + 1]!) * t, view[a + 2]! + (view[b + 2]! - view[a + 2]!) * t];
    const flatPoint = (t: number): Point => {
      const [x, y] = at(t);
      return paper(x, y);
    };
    const length = dist(flatPoint(0), flatPoint(1));
    if (length < 0.02) continue;
    if (!depth) {
      out.push([flatPoint(0), flatPoint(1)]);
      continue;
    }
    const n = Math.max(1, Math.min(400, Math.ceil((length / size) * 200)));
    const sight = Array.from({ length: n }, (_, i) => visible(...at((i + 0.5) / n)));
    const stub = Math.ceil(n * Math.min(1, (0.015 * size) / length));
    let from = 0;
    for (let i = 1; i <= n; i++) {
      if (i < n && sight[i] === sight[from]) continue;
      // Sehr kurze sichtbare Reste an verdeckten Kanten sind Rundungsfehler des Tiefenbilds.
      const seen = sight[from]! && (i - from === n || i - from > stub);
      if (seen) out.push([flatPoint(from / n), flatPoint(i / n)]);
      else if (mode === 'dashed') out.push(...dashes(flatPoint(from / n), flatPoint(i / n), dash));
      from = i;
    }
  }
  return drawing(out, size, size);
}
