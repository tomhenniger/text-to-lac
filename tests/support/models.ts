import { mulberry32 } from '../../src/engine/rng.ts';
import type { Soup } from '../../src/engine/model3d/mesh.ts';

/** Prüfmodelle, alle hier erzeugt: eckig, rund, gelocht, organisch, kaputt. */

export const soup = (pos: number[], tri: number[]): Soup => ({ pos: Float64Array.from(pos), tri: Uint32Array.from(tri) });

export function box(w: number, d: number, h: number, x = 0, y = 0, z = 0): Soup {
  const pos: number[] = [];
  for (let i = 0; i < 8; i++) pos.push(x + (i & 1 ? w : 0), y + (i & 2 ? d : 0), z + (i & 4 ? h : 0));
  return soup(pos, [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]);
}

export function join(...parts: Soup[]): Soup {
  const pos: number[] = [];
  const tri: number[] = [];
  for (const p of parts) {
    const base = pos.length / 3;
    for (const v of p.pos) pos.push(v);
    for (const t of p.tri) tri.push(base + t);
  }
  return soup(pos, tri);
}

/** Drehkörper aus einem Profil [Radius, Höhe] um die Z-Achse. */
export function lathe(profile: readonly [r: number, z: number][], n: number, wave: (a: number, z: number) => number = () => 1): Soup {
  const pos: number[] = [];
  const tri: number[] = [];
  const m = profile.length;
  for (const [r, z] of profile)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      const k = r * wave(a, z);
      pos.push(Math.cos(a) * k, Math.sin(a) * k, z);
    }
  for (let j = 0; j + 1 < m; j++)
    for (let i = 0; i < n; i++) {
      const p = j * n + i;
      const q = j * n + ((i + 1) % n);
      tri.push(p, q, p + n, q, q + n, p + n);
    }
  return soup(pos, tri);
}

export const sphere = (r: number, n: number): Soup =>
  lathe(
    Array.from({ length: n / 2 + 1 }, (_, i): [number, number] => [Math.sin((i / (n / 2)) * Math.PI) * r, -Math.cos((i / (n / 2)) * Math.PI) * r]),
    n,
  );

export function torus(R: number, r: number, n: number, m: number): Soup {
  return lathe(
    Array.from({ length: m + 1 }, (_, i): [number, number] => {
      const a = ((i % m) / m) * 2 * Math.PI;
      return [R + Math.cos(a) * r, Math.sin(a) * r];
    }),
    n,
  );
}

/** Vase mit Drall und Wandstärke. */
export function vase(n = 120, m = 80): Soup {
  const outer = Array.from({ length: m + 1 }, (_, i): [number, number] => {
    const t = i / m;
    return [22 + 13 * Math.sin(t * 3.6 + 0.35) - 5 * t, t * 90];
  });
  const inner = outer
    .slice(4)
    .map(([r, z]): [number, number] => [r - 2.4, z])
    .reverse();
  return lathe([[0, 0], ...outer, ...inner, [0, inner[inner.length - 1]![1]]], n, (a, z) => 1 + 0.055 * Math.sin(a * 9 + z * 0.055));
}

/** Fläche F = 0 als Dreiecksnetz über Tetraeder; F < 0 ist innen. */
export function isosurface(f: (x: number, y: number, z: number) => number, min: readonly number[], max: readonly number[], step: number): Soup {
  const n = [0, 1, 2].map((k) => Math.ceil((max[k]! - min[k]!) / step) + 1);
  const [nx, ny, nz] = n as [number, number, number];
  const at = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  const v = new Float64Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(min[0]! + i * step, min[1]! + j * step, min[2]! + k * step) || 1e-9;
  const pos: number[] = [];
  const tri: number[] = [];
  const mids = new Map<number, number>();
  const mid = (a: number, b: number): number => {
    const key = Math.min(a, b) * v.length + Math.max(a, b);
    let id = mids.get(key);
    if (id === undefined) {
      const t = Math.min(0.98, Math.max(0.02, v[a]! / (v[a]! - v[b]!)));
      const xyz = (q: number): number[] => [q % nx, Math.floor(q / nx) % ny, Math.floor(q / nx / ny)];
      const p = xyz(a);
      const q = xyz(b);
      id = pos.length / 3;
      for (let c = 0; c < 3; c++) pos.push(min[c]! + step * (p[c]! + (q[c]! - p[c]!) * t));
      mids.set(key, id);
    }
    return id;
  };
  const TETS = [
    [0, 5, 1, 6],
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
  ];
  const face = (a: number, b: number, c: number, inside: number): void => {
    const P = (q: number, o: number): number => pos[q * 3 + o]!;
    const u = [0, 1, 2].map((o) => P(b, o) - P(a, o));
    const w = [0, 1, 2].map((o) => P(c, o) - P(a, o));
    const normal = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const g = [inside % nx, Math.floor(inside / nx) % ny, Math.floor(inside / nx / ny)].map((q, o) => min[o]! + q * step - P(a, o));
    const facing = normal[0]! * g[0]! + normal[1]! * g[1]! + normal[2]! * g[2]!;
    if (facing > 0) tri.push(a, c, b);
    else tri.push(a, b, c);
  };
  for (let k = 0; k + 1 < nz; k++)
    for (let j = 0; j + 1 < ny; j++)
      for (let i = 0; i + 1 < nx; i++) {
        const c = [at(i, j, k), at(i + 1, j, k), at(i + 1, j + 1, k), at(i, j + 1, k), at(i, j, k + 1), at(i + 1, j, k + 1), at(i + 1, j + 1, k + 1), at(i, j + 1, k + 1)];
        for (const t of TETS) {
          const q = t.map((x) => c[x]!);
          const inn = q.filter((x) => v[x]! < 0);
          const out = q.filter((x) => v[x]! >= 0);
          if (!inn.length || !out.length) continue;
          if (inn.length === 1) face(mid(inn[0]!, out[0]!), mid(inn[0]!, out[1]!), mid(inn[0]!, out[2]!), inn[0]!);
          else if (out.length === 1) face(mid(out[0]!, inn[0]!), mid(out[0]!, inn[1]!), mid(out[0]!, inn[2]!), inn[0]!);
          else {
            const [a, b] = inn as [number, number];
            const [d, e] = out as [number, number];
            face(mid(a, d), mid(a, e), mid(b, d), a);
            face(mid(b, d), mid(a, e), mid(b, e), b);
          }
        }
      }
  return soup(pos, tri);
}

const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
};
const capsule = (x: number, y: number, z: number, a: readonly number[], b: readonly number[], r0: number, r1 = r0): number => {
  const d = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
  const l2 = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
  const t = Math.max(0, Math.min(1, ((x - a[0]!) * d[0]! + (y - a[1]!) * d[1]! + (z - a[2]!) * d[2]!) / l2));
  return Math.hypot(x - a[0]! - d[0]! * t, y - a[1]! - d[1]! * t, z - a[2]! - d[2]! * t) - (r0 + (r1 - r0) * t);
};

/** Sitzender Hund aus weich verschmolzenen Körpern: organisch, mit Selbstverdeckung. */
export function dog(step = 1.1): Soup {
  const f = (x: number, y: number, z: number): number => {
    const m = Math.abs(x);
    let d = capsule(x, y, z, [0, 8, 18], [0, -8, 42], 15, 11);
    d = smin(d, capsule(m, y, z, [12, 8, 9], [13, -8, 6], 8.5, 6), 5);
    d = smin(d, capsule(m, y, z, [7, -13, 36], [8, -17, 5], 5, 4.2), 4);
    d = smin(d, capsule(m, y, z, [8, -17, 4], [8.5, -22, 3.5], 4.4, 4), 2);
    d = smin(d, capsule(x, y, z, [0, -9, 45], [0, -12, 57], 8.5, 8), 5);
    d = smin(d, capsule(x, y, z, [0, -13, 63], [0, -15, 62], 12.5, 11), 3);
    d = smin(d, capsule(x, y, z, [0, -20, 60], [0, -30, 57.5], 6.8, 4.8), 3);
    d = smin(d, Math.hypot(x, y + 34.5, z - 60) - 2.6, 0.8);
    d = smin(d, capsule(m, y, z, [10, -10, 70], [16.5, -11, 55], 3.6, 5), 1.6);
    d = smin(d, capsule(m, y, z, [1.5, 20, 12], [0, 33, 22], 4, 2.6), 3);
    d = Math.max(d, -(Math.hypot(m - 5.4, y + 24.6, z - 66) - 1.9));
    return Math.max(d, 0.4 - z);
  };
  return isosurface(f, [-26, -41, -1.5], [26, 38, 80], step);
}

/** Hohle Kugel mit vierzehn runden Fenstern: viele Löcher und Durchblicke. */
export const lantern = (step = 1.2): Soup => {
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1], ...[1, -1].flatMap((a) => [1, -1].map((b) => [1 / Math.sqrt(3), a / Math.sqrt(3), b / Math.sqrt(3)]))];
  return isosurface(
    (x, y, z) => {
      const r = Math.hypot(x, y, z);
      let d = Math.min(34 - r, r - 27);
      for (const [a, b, c] of axes) {
        const along = x * a! + y * b! + z * c!;
        d = smin(d, Math.sqrt(Math.max(0, r * r - along * along)) - 9.5, 2);
      }
      return -d;
    },
    [-36, -36, -36],
    [36, 36, 36],
    step,
  );
};

/** Drehsinn würfeln, Löcher reißen, Ecken verrauschen, Dreiecke doppeln. */
export function wreck(s: Soup, seed = 7): Soup {
  const r = mulberry32(seed);
  const pos: number[] = [];
  const tri: number[] = [];
  for (let t = 0; t < s.tri.length; t += 3) {
    if (r() < 0.01) continue;
    const ids = [s.tri[t]!, s.tri[t + 1]!, s.tri[t + 2]!];
    if (r() < 0.5) ids.reverse();
    for (let twice = r() < 0.02 ? 2 : 1; twice > 0; twice--)
      for (const v of ids) {
        tri.push(pos.length / 3);
        for (let c = 0; c < 3; c++) pos.push(Math.fround(s.pos[v * 3 + c]!));
      }
  }
  return soup(pos, tri);
}

export function toStl(s: Soup): Uint8Array {
  const n = s.tri.length / 3;
  const out = new Uint8Array(84 + n * 50);
  const v = new DataView(out.buffer);
  v.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) v.setFloat32(84 + t * 50 + 12 + k * 4, s.pos[s.tri[t * 3 + ((k / 3) | 0)]! * 3 + (k % 3)]!, true);
  return out;
}
