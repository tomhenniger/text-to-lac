import type { Job } from '../job.ts';
import { linkStrokes } from '../linking.ts';
import { simplify, strokeLength } from '../geometry.ts';
import { MAX_COVER, neededRank, rank, type Tone, toneAt } from '../tone.ts';
import type { Stroke } from '../types.ts';
import { type Camera, dot, extent, projectPoints, unit, type Vec3 } from './camera.ts';
import type { Mesh } from './mesh.ts';
import { Occluder, visibleParts } from './occluder.ts';
import type { Scene } from './scene.ts';

/** Weiche Normalen je Dreiecksecke: gemittelt über Nachbarn, die weniger als `crease` abknicken. */
function* cornerNormals(m: Mesh, crease: number): Job<Float32Array> {
  const corners = m.pos.length / 3;
  const start = new Uint32Array(corners + 1);
  for (const v of m.tri) start[v + 1]!++;
  for (let i = 0; i < corners; i++) start[i + 1]! += start[i]!;
  const fill = start.slice(0, corners);
  const at = new Uint32Array(m.tri.length);
  for (let i = 0; i < m.tri.length; i++) at[fill[m.tri[i]!]!++] = i;
  // Gewicht = Winkel des Dreiecks an der Ecke, sonst ziehen lange Splitter die Normale schief.
  const weight = new Float32Array(m.tri.length);
  for (let i = 0; i < m.tri.length; i++) {
    const t = i - (i % 3);
    const v = m.tri[i]! * 3;
    const p = m.tri[t + ((i + 1) % 3)]! * 3;
    const q = m.tri[t + ((i + 2) % 3)]! * 3;
    const a: Vec3 = [m.pos[p]! - m.pos[v]!, m.pos[p + 1]! - m.pos[v + 1]!, m.pos[p + 2]! - m.pos[v + 2]!];
    const b: Vec3 = [m.pos[q]! - m.pos[v]!, m.pos[q + 1]! - m.pos[v + 1]!, m.pos[q + 2]! - m.pos[v + 2]!];
    weight[i] = Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (Math.hypot(...a) * Math.hypot(...b) || 1))));
  }
  const cos = Math.cos((crease * Math.PI) / 180);
  const out = new Float32Array(m.tri.length * 3);
  for (let i = 0; i < m.tri.length; i++) {
    if ((i & 0x3fff) === 0) yield i / m.tri.length;
    const f = ((i / 3) | 0) * 3;
    const n: Vec3 = [m.normal[f]!, m.normal[f + 1]!, m.normal[f + 2]!];
    const sum = [0, 0, 0];
    const v = m.tri[i]!;
    // Fächer mit Tausenden Dreiecken um eine Ecke sind eben; ein Ausschnitt genügt.
    const end = Math.min(start[v + 1]!, start[v]! + 64);
    let own = false;
    for (let k = start[v]!; k < end; k++) {
      const g = ((at[k]! / 3) | 0) * 3;
      own ||= g === f;
      const c = n[0] * m.normal[g]! + n[1] * m.normal[g + 1]! + n[2] * m.normal[g + 2]!;
      if (Math.abs(c) < cos) continue;
      const w = weight[at[k]!]! * Math.sign(c);
      for (let q = 0; q < 3; q++) sum[q]! += m.normal[g + q]! * w;
    }
    const u = own ? unit(sum as unknown as Vec3) : n;
    out.set(u, i * 3);
  }
  return out;
}
const normalCache = new WeakMap<Mesh, { crease: number; normals: Float32Array }>();

export interface Light {
  /** Grad aus Sicht des Betrachters: 0 = von vorn, negativ = von links. */
  yaw: number;
  /** Höhe über dem Horizont in Grad. */
  pitch: number;
}

/** Richtung zum Licht in Modellkoordinaten. */
export function lightDirection(l: Light, c: Camera): Vec3 {
  const y = (l.yaw * Math.PI) / 180;
  const p = (l.pitch * Math.PI) / 180;
  const [r, u, f] = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
  return unit([0, 1, 2].map((k) => c.right[k]! * r + c.up[k]! * u + c.toward[k]! * f) as unknown as Vec3);
}

export interface ShadeOptions {
  light: Light;
  /** 0,5 = weich, 1,5 = hart. */
  contrast: number;
  shadow: boolean;
  /** Winkel, ab dem eine Kante hart bleibt. */
  crease: number;
  pen: number;
  /** Dreiecke ab dieser Nummer (Schnittflächen) bekommen keinen Ton. */
  skipFrom?: number;
  /** Bildpunkt als Vielfaches der Stiftbreite; größer = schneller und gröber. */
  grain: number;
}

export interface Shading {
  tone: Tone;
  /** Schlagschatten auf der Standfläche, eigener Ton mit derselben Auflösung; null ohne Schatten. */
  ground: Tone | null;
}

/** Berechnet den Ton je Bildpunkt aus Lichteinfall, Schatten und Verschattung in Winkeln. */
export function* shade(s: Scene, o: ShadeOptions): Job<Shading> {
  const { mesh, p, camera } = s;
  const known = normalCache.get(mesh);
  let normals = known?.crease === o.crease ? known.normals : null;
  if (!normals) {
    normals = yield* cornerNormals(mesh, o.crease);
    normalCache.set(mesh, { crease: o.crease, normals });
  }
  const light = lightDirection(o.light, camera);
  const onGround = o.shadow && camera.toward[2] > 0.12 && light[2] > 0.12;
  const box = extent(p);
  if (onGround) {
    const fallen = new Float64Array(mesh.pos.length);
    for (let i = 0; i < fallen.length; i += 3) {
      const k = (mesh.pos[i + 2]! - mesh.min[2]) / light[2];
      fallen[i] = mesh.pos[i]! - light[0] * k;
      fallen[i + 1] = mesh.pos[i + 1]! - light[1] * k;
      fallen[i + 2] = mesh.min[2];
    }
    const g = extent(projectPoints(fallen, s.center, camera, mesh.size, s.scale));
    // Sehr lange Schatten kappen, sie würden das Modell zur Nebensache machen.
    const w = (box.maxX - box.minX) * 0.8;
    const h = (box.maxY - box.minY) * 0.8;
    const minX = Math.max(box.minX - w, Math.min(box.minX, g.minX));
    const maxX = Math.min(box.maxX + w, Math.max(box.maxX, g.maxX));
    const minY = Math.max(box.minY - h, Math.min(box.minY, g.minY));
    const maxY = Math.min(box.maxY + h, Math.max(box.maxY, g.maxY));
    Object.assign(box, { minX, maxX, minY, maxY });
  }
  const area = (box.maxX - box.minX) * (box.maxY - box.minY);
  const pitch = Math.max(o.pen * o.grain, Math.sqrt(area / 2_000_000));
  const w = Math.ceil((box.maxX - box.minX) / pitch) + 2;
  const h = Math.ceil((box.maxY - box.minY) / pitch) + 2;
  const x0 = box.minX - pitch;
  const y0 = box.minY - pitch;

  const depth = new Float32Array(w * h).fill(-Infinity);
  const face = new Int32Array(w * h).fill(-1);
  for (let t = 0; t < mesh.tri.length; t += 3) {
    if ((t & 0x7fff) === 0) yield 0.1 + (0.25 * t) / mesh.tri.length;
    const a = mesh.tri[t]! * 3;
    const b = mesh.tri[t + 1]! * 3;
    const c = mesh.tri[t + 2]! * 3;
    const ax = (p[a]! - x0) / pitch - 0.5;
    const ay = (p[a + 1]! - y0) / pitch - 0.5;
    const ux = (p[b]! - p[a]!) / pitch;
    const uy = (p[b + 1]! - p[a + 1]!) / pitch;
    const vx = (p[c]! - p[a]!) / pitch;
    const vy = (p[c + 1]! - p[a + 1]!) / pitch;
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil(ax + Math.min(0, ux, vx)));
    const i1 = Math.min(w - 1, Math.floor(ax + Math.max(0, ux, vx)));
    const j0 = Math.max(0, Math.ceil(ay + Math.min(0, uy, vy)));
    const j1 = Math.min(h - 1, Math.floor(ay + Math.max(0, uy, vy)));
    const du = vy / det;
    const dv = -uy / det;
    for (let j = j0; j <= j1; j++) {
      let q = ((i0 - ax) * vy - (j - ay) * vx) / det;
      let r = (ux * (j - ay) - uy * (i0 - ax)) / det;
      for (let i = i0; i <= i1; i++, q += du, r += dv) {
        if (q < -1e-6 || r < -1e-6 || q + r > 1.000001) continue;
        const d = p[a + 2]! + q * (p[b + 2]! - p[a + 2]!) + r * (p[c + 2]! - p[a + 2]!);
        const at = j * w + i;
        if (d > depth[at]!) {
          depth[at] = d;
          face[at] = t;
        }
      }
    }
  }

  const eye = camera.distance === null ? 0 : camera.distance * mesh.size;
  /** Vom Bild zurück in den Raum. */
  const lift = (x: number, y: number, d: number): Vec3 => {
    const f = eye ? 1 + d / s.scale / eye : 1;
    const px = x / s.scale / f;
    const py = -y / s.scale / f;
    const pz = eye ? eye - eye / f : d / s.scale;
    return [0, 1, 2].map((k) => s.center[k]! + camera.right[k]! * px + camera.up[k]! * py + camera.toward[k]! * pz) as unknown as Vec3;
  };
  let sun: Occluder | null = null;
  const lightCamera: Camera = lookFrom(light);
  if (o.shadow) sun = yield* Occluder.build(projectPoints(mesh.pos, s.center, lightCamera, mesh.size, 1), mesh.tri, mesh.size * 2e-5);
  const inShadow = (q: Vec3, n: Vec3 | null): boolean => {
    // Etwas über die Fläche heben, sonst wirft jede Facette einen Schatten auf ihre Nachbarin.
    const k = n ? mesh.size * 0.006 : 0;
    const r: Vec3 = [q[0] - s.center[0] + (n ? n[0] * k : 0), q[1] - s.center[1] + (n ? n[1] * k : 0), q[2] - s.center[2] + (n ? n[2] * k : 0)];
    return sun !== null && sun.blocked(dot(r, lightCamera.right), -dot(r, lightCamera.up), dot(r, lightCamera.toward), mesh.size * 0.002);
  };

  const tone: Tone = { data: new Float32Array(w * h).fill(-1), w, h, pitch, x0, y0 };
  const hollow = yield* occlusion(depth, w, h, pitch, (mesh.size * s.scale) / 22);
  for (let j = 0; j < h; j++) {
    if ((j & 15) === 0) yield 0.5 + (0.35 * j) / h;
    for (let i = 0; i < w; i++) {
      const at = j * w + i;
      const t = face[at]!;
      if (t < 0 || t / 3 >= (o.skipFrom ?? Infinity)) continue;
      const x = x0 + (i + 0.5) * pitch;
      const y = y0 + (j + 0.5) * pitch;
      const a = mesh.tri[t]! * 3;
      const b = mesh.tri[t + 1]! * 3;
      const c = mesh.tri[t + 2]! * 3;
      const ux = p[b]! - p[a]!;
      const uy = p[b + 1]! - p[a + 1]!;
      const vx = p[c]! - p[a]!;
      const vy = p[c + 1]! - p[a + 1]!;
      const det = ux * vy - uy * vx;
      const q = ((x - p[a]!) * vy - (y - p[a + 1]!) * vx) / det;
      const r = (ux * (y - p[a + 1]!) - uy * (x - p[a]!)) / det;
      let n = unit([0, 1, 2].map((k) => normals[t * 3 + k]! * (1 - q - r) + normals[t * 3 + 3 + k]! * q + normals[t * 3 + 6 + k]! * r) as unknown as Vec3);
      // Der Drehsinn der Datei ist nicht verlässlich: Sichtbar ist immer die Seite zum Betrachter.
      const flat: Vec3 = [mesh.normal[t]!, mesh.normal[t + 1]!, mesh.normal[t + 2]!];
      const seen = lift(x, y, depth[at]!);
      const view: Vec3 = eye ? [0, 1, 2].map((k) => s.center[k]! + camera.toward[k]! * eye - seen[k]!) as unknown as Vec3 : camera.toward;
      if (dot(flat, view) < 0) n = [-n[0], -n[1], -n[2]];
      let bright = dot(n, light);
      if (bright > 0.02 && o.shadow && inShadow(seen, n)) bright = 0;
      // Kern des Schattens etwas aufhellen, damit abgewandte Flächen Form behalten.
      const lit = bright > 0 ? 0.24 + 0.76 * bright : 0.24 * (1 + bright * 0.55);
      const dark = 1 - lit * (1 - 0.5 * hollow[at]!);
      tone.data[at] = Math.min(1, Math.max(0, (dark - 0.1) / 0.8)) ** o.contrast;
    }
  }
  if (!onGround) return { tone, ground: null };
  const ground: Tone = { data: new Float32Array(w * h).fill(-1), w, h, pitch, x0, y0 };
  const floor = mesh.min[2];
  for (let j = 0; j < h; j++) {
    if ((j & 15) === 0) yield 0.85 + (0.15 * j) / h;
    for (let i = 0; i < w; i++) {
      const at = j * w + i;
      if (face[at]! >= 0) continue;
      const near = lift(x0 + (i + 0.5) * pitch, y0 + (j + 0.5) * pitch, 0);
      const dir: Vec3 = eye ? unit([0, 1, 2].map((k) => s.center[k]! + camera.toward[k]! * eye - near[k]!) as unknown as Vec3) : camera.toward;
      if (dir[2] < 0.05) continue;
      const k = (floor - near[2]) / dir[2];
      const q: Vec3 = [near[0] + dir[0] * k, near[1] + dir[1] * k, floor];
      if (inShadow(q, null)) ground.data[at] = 0.62;
    }
  }
  return { tone, ground };
}

function lookFrom(d: Vec3): Camera {
  const help: Vec3 = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const right = unit([help[1] * d[2] - help[2] * d[1], help[2] * d[0] - help[0] * d[2], help[0] * d[1] - help[1] * d[0]]);
  const up: Vec3 = [d[1] * right[2] - d[2] * right[1], d[2] * right[0] - d[0] * right[2], d[0] * right[1] - d[1] * right[0]];
  return { right, up, toward: d, distance: null };
}

/** Wie tief liegt ein Bildpunkt in einer Ecke? Vergleich der Tiefe mit der Umgebung, 0..1. */
function* occlusion(depth: Float32Array, w: number, h: number, pitch: number, radius: number): Job<Float32Array> {
  const out = new Float32Array(w * h);
  const rays: [number, number, number][] = [];
  for (let k = 0; k < 10; k++)
    for (const f of [0.35, 1]) {
      const a = ((k + (f === 1 ? 0.5 : 0)) / 10) * 2 * Math.PI;
      rays.push([Math.round((Math.cos(a) * radius * f) / pitch), Math.round((Math.sin(a) * radius * f) / pitch), radius * f]);
    }
  for (let j = 0; j < h; j++) {
    if ((j & 31) === 0) yield 0.35 + (0.15 * j) / h;
    for (let i = 0; i < w; i++) {
      const d = depth[j * w + i]!;
      if (d === -Infinity) continue;
      let sum = 0;
      // Gegenüberliegende Proben gemeinsam: Eine schräge Ebene hebt sich auf, nur Kehlen bleiben übrig.
      for (const [dx, dy, r] of rays) {
        const x = i + dx;
        const y = j + dy;
        const u = i - dx;
        const v = j - dy;
        if (x < 0 || y < 0 || x >= w || y >= h || u < 0 || v < 0 || u >= w || v >= h) continue;
        const e = depth[y * w + x]!;
        const g = depth[v * w + u]!;
        if (e === -Infinity || g === -Infinity) continue;
        const rise = (e + g) / 2 - d;
        if (rise > r * 0.03) sum += Math.min(1, rise / r) * Math.max(0, 1 - Math.max(0, rise - 2 * r) / (3 * r));
      }
      out[j * w + i] = Math.min(1, (2.2 * sum) / rays.length);
    }
  }
  return out;
}

/**
 * Schraffur, die sich um die Form legt: Schnitte des Modells mit parallelen Ebenen, wie die Bahnen eines Drucks.
 * Der Abstand auf dem Papier ändert sich mit der Neigung der Fläche; der Rang der Linie gleicht das aus.
 */
export function* surfaceLines(s: Scene, tone: Tone, pen: number, spacing: number, density = 1, turn = 0): Job<Stroke[]> {
  const { mesh, p, camera } = s;
  // Ebenen leicht zum Betrachter gekippt, damit Schnitte als Bögen und nicht als Geraden erscheinen.
  const a = (turn * Math.PI) / 180;
  const axis = unit([0, 1, 2].map((k) => camera.up[k]! * Math.cos(a) * 0.8 + camera.right[k]! * (Math.sin(a) * 0.8 + 0.22) + camera.toward[k]! * 0.55) as unknown as Vec3);
  const fine = spacing * 0.55;
  const per = s.scale / fine;
  const out: Stroke[] = [];
  const v = new Float64Array(mesh.pos.length / 3);
  // Eine krumme Verschiebung, damit keine Ebene genau durch Eckpunkte läuft.
  for (let i = 0; i < v.length; i++) v[i] = (mesh.pos[i * 3]! * axis[0] + mesh.pos[i * 3 + 1]! * axis[1] + mesh.pos[i * 3 + 2]! * axis[2]) * per + 1000.3183;
  for (let t = 0; t < mesh.tri.length; t += 3) {
    if ((t & 0xfff) === 0) yield (0.9 * t) / mesh.tri.length;
    const ids = [mesh.tri[t]!, mesh.tri[t + 1]!, mesh.tri[t + 2]!].sort((q, r) => v[q]! - v[r]!) as [number, number, number];
    const [lo, mid, hi] = ids;
    const from = Math.ceil(v[lo]!);
    const to = Math.floor(v[hi]!);
    if (from > to) continue;
    const [l, m, h] = [lo * 3, mid * 3, hi * 3];
    // Wie dicht liegen die Schnitte hier auf dem Papier? Steigung von v im Bild.
    const ux = p[m]! - p[l]!;
    const uy = p[m + 1]! - p[l + 1]!;
    const wx = p[h]! - p[l]!;
    const wy = p[h + 1]! - p[l + 1]!;
    const det = ux * wy - uy * wx;
    if (Math.abs(det) < 1e-12) continue;
    const du = v[mid]! - v[lo]!;
    const dw = v[hi]! - v[lo]!;
    const local = 1 / Math.hypot((du * wy - dw * uy) / det, (dw * ux - du * wx) / det);
    for (let i = from; i <= to; i++) {
      const r = rank(i, 7);
      const k = (i - v[lo]!) / dw;
      const upper = i > v[mid]!;
      const j = upper ? (i - v[mid]!) / (v[hi]! - v[mid]!) : (i - v[lo]!) / (v[mid]! - v[lo]! || 1);
      const [f, g] = upper ? [m, h] : [l, m];
      const ax = p[l]! + wx * k;
      const ay = p[l + 1]! + wy * k;
      const bx = p[f]! + (p[g]! - p[f]!) * j;
      const by = p[f + 1]! + (p[g + 1]! - p[f + 1]!) * j;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-9) continue;
      const wanted = (x: number, y: number): boolean => {
        const d = toneAt(tone, x, y);
        return d >= 0 && r >= neededRank(Math.min(MAX_COVER * Math.SQRT2, d * MAX_COVER * 0.85 * density), pen, local);
      };
      const parts = Math.max(1, Math.ceil(len / (pen * 0.8)));
      let gone: Stroke | null = null;
      const flush = (): void => {
        if (gone) out.push(gone);
        gone = null;
      };
      if (parts === 1 && !wanted((ax + bx) / 2, (ay + by) / 2)) continue;
      const ad = p[l + 2]! + (p[h + 2]! - p[l + 2]!) * k;
      const bd = p[f + 2]! + (p[g + 2]! - p[f + 2]!) * j;
      for (const [q0, q1] of visibleParts(s.occluder.hidden(ax, ay, ad, bx, by, bd, -1, -1, t / 3))) {
        for (let c = 0; c < parts; c++) {
          const e0 = Math.max(q0, c / parts);
          const e1 = Math.min(q1, (c + 1) / parts);
          if (e1 <= e0) continue;
          const at = (e0 + e1) / 2;
          if (!wanted(ax + (bx - ax) * at, ay + (by - ay) * at)) {
            flush();
            continue;
          }
          if (!gone) gone = [[ax + (bx - ax) * e0, ay + (by - ay) * e0]];
          (gone as Stroke)[1] = [ax + (bx - ax) * e1, ay + (by - ay) * e1];
        }
        flush();
      }
    }
  }
  yield 0.92;
  const joined = linkStrokes(linkStrokes(out, 1e-4), pen * 1.5, 0.8);
  return joined.filter((q) => strokeLength(q) > pen * 4).map((q) => simplify(q, pen * 0.06));
}
