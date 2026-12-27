import type { Paper, Point, Stroke, Transform } from './types.ts';

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function strokeLength(s: Stroke): number {
  let l = 0;
  for (let i = 1; i < s.length; i++) l += dist(s[i - 1]!, s[i]!);
  return l;
}

export function bbox(strokes: readonly Stroke[]): Box | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    for (const [x, y] of s) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return minX <= maxX ? { minX, minY, maxX, maxY } : null;
}

export const isClosed = (s: Stroke, eps = 1e-6): boolean => s.length > 2 && dist(s[0]!, s[s.length - 1]!) <= eps;

export const mapStrokes = (strokes: readonly Stroke[], f: (p: Point) => Point): Stroke[] => strokes.map((s) => s.map(f));

export function transformer(t: Transform): (p: Point) => Point {
  const a = (t.rotation * Math.PI) / 180;
  const c = Math.cos(a) * t.scale;
  const s = Math.sin(a) * t.scale;
  return ([x, y]) => [t.x + x * c - y * s, t.y + x * s + y * c];
}

/** Punkt auf dem Blatt (mm ab seiner oberen linken Ecke) → Matten-mm. */
export const sheetToMat = (p: Pick<Paper, 'matX' | 'matY' | 'rotation'>): ((p: Point) => Point) => transformer({ x: p.matX, y: p.matY, scale: 1, rotation: p.rotation });

export function inverseTransformer(t: Transform): (p: Point) => Point {
  const a = (-t.rotation * Math.PI) / 180;
  const c = Math.cos(a) / t.scale;
  const s = Math.sin(a) / t.scale;
  return ([x, y]) => {
    const dx = x - t.x;
    const dy = y - t.y;
    return [dx * c - dy * s, dx * s + dy * c];
  };
}

/** Abstand eines Punkts zur Strecke. */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

/**
 * Ramer-Douglas-Peucker ohne Rekursion: lange Kurven dürfen den Aufrufstapel nicht sprengen. Es zählt der Abstand
 * zur Strecke, nicht zur Geraden: Sonst fiele die Spitze eines Strichs weg, der auf sich selbst umkehrt.
 */
export function simplify(pts: Stroke, eps: number): Stroke {
  const n = pts.length;
  if (n < 3 || !(eps > 0)) return pts.map((p) => [p[0], p[1]]);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    let far = -1;
    let max = eps;
    for (let i = lo + 1; i < hi; i++) {
      const d = distToSegment(pts[i]!, pts[lo]!, pts[hi]!);
      if (d > max) {
        max = d;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([lo, far], [far, hi]);
    }
  }
  return pts.filter((_, i) => keep[i]).map((p) => [p[0], p[1]]);
}

/** Punkte in gleichem Abstand entlang der Linie; Anfang und Ende bleiben. */
export function resample(s: Stroke, step: number): Stroke {
  const total = strokeLength(s);
  if (s.length < 2 || total === 0) return s.map((p) => [p[0], p[1]]);
  const n = Math.max(1, Math.round(total / step));
  const out: Stroke = [[s[0]![0], s[0]![1]]];
  let seg = 1;
  let done = 0;
  for (let k = 1; k < n; k++) {
    const target = (total * k) / n;
    let len = dist(s[seg - 1]!, s[seg]!);
    while (seg < s.length - 1 && done + len < target) {
      done += len;
      seg++;
      len = dist(s[seg - 1]!, s[seg]!);
    }
    out.push(lerp(s[seg - 1]!, s[seg]!, len ? clamp((target - done) / len, 0, 1) : 0));
  }
  const last = s[s.length - 1]!;
  out.push([last[0], last[1]]);
  return out;
}

/** Lange Segmente unterteilen, vorhandene Punkte behalten. */
export function subdivide(s: Stroke, maxSeg: number): Stroke {
  if (s.length < 2) return s;
  const out: Stroke = [s[0]!];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1]!;
    const b = s[i]!;
    const n = Math.max(1, Math.ceil(dist(a, b) / maxSeg));
    for (let k = 1; k <= n; k++) out.push(lerp(a, b, k / n));
  }
  return out;
}

/** Schneidet eine Polylinie am Rechteck ab; aus einer Linie können mehrere werden. */
export function clipStroke(s: Stroke, r: Box): Stroke[] {
  const out: Stroke[] = [];
  let cur: Stroke = [];
  for (let i = 1; i < s.length; i++) {
    const seg = clipSegment(s[i - 1]!, s[i]!, r);
    if (!seg) {
      if (cur.length > 1) out.push(cur);
      cur = [];
      continue;
    }
    const [a, b] = seg;
    const last = cur[cur.length - 1];
    if (!last || last[0] !== a[0] || last[1] !== a[1]) {
      if (cur.length > 1) out.push(cur);
      cur = [a];
    }
    cur.push(b);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** Liang-Barsky. Unveränderte Endpunkte bleiben bitgleich, daran hängt clipStroke die Teile zusammen. */
export function clipSegment(a: Point, b: Point, r: Box): [Point, Point] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const edges: [number, number][] = [
    [-dx, a[0] - r.minX],
    [dx, r.maxX - a[0]],
    [-dy, a[1] - r.minY],
    [dy, r.maxY - a[1]],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  const at = (t: number): Point => (t === 0 ? a : t === 1 ? b : [clamp(a[0] + dx * t, r.minX, r.maxX), clamp(a[1] + dy * t, r.minY, r.maxY)]);
  return [at(t0), at(t1)];
}

/** Schraffur innerhalb geschlossener Konturen (gerade-ungerade-Regel, Löcher bleiben frei). */
export function hatchPolygons(polys: readonly Stroke[], spacing: number, angleDeg: number): Stroke[] {
  const a = (angleDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const rot = polys.map((p) => p.map(([x, y]): Point => [x * c + y * s, -x * s + y * c]));
  const box = bbox(rot);
  if (!box || !(spacing > 0)) return [];
  const out: Stroke[] = [];
  let flip = false;
  for (let yy = box.minY + spacing / 2; yy < box.maxY; yy += spacing) {
    const xs: number[] = [];
    for (const p of rot) {
      for (let i = 0; i < p.length; i++) {
        const [x1, y1] = p[i]!;
        const [x2, y2] = p[(i + 1) % p.length]!;
        if (y1 <= yy !== y2 <= yy) xs.push(x1 + ((yy - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((p, q) => p - q);
    const row: Stroke[] = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = xs[i]!;
      const to = xs[i + 1]!;
      if (to - from < 1e-6) continue;
      const back = (x: number): Point => [x * c - yy * s, x * s + yy * c];
      row.push(flip ? [back(to), back(from)] : [back(from), back(to)]);
    }
    out.push(...(flip ? row.reverse() : row));
    flip = !flip;
  }
  return out;
}
