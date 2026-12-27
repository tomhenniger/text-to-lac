import { flattenCubic } from '../centerline/bezier.ts';
import { EngineError } from '../errors.ts';
import type { Point, Stroke } from '../types.ts';

export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
export const multiply = (m: Matrix, n: Matrix): Matrix => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const apply = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
export const numbers = (s: string): number[] => (s.match(NUMBER) ?? []).map(Number);

/** Punkte, die eine Datei insgesamt noch erzeugen darf; wird beim Lesen heruntergezählt. */
export interface Budget {
  points: number;
}
export const tooComplex = (): EngineError => new EngineError('svg-too-complex', { de: 'Die SVG-Datei ist zu umfangreich.', en: 'The SVG file is too complex.' });

export function parseTransform(s: string | undefined): Matrix {
  let m = IDENTITY;
  for (const [, name, args] of (s ?? '').slice(0, 5000).matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = numbers(args!);
    const r = ((v[0] ?? 0) * Math.PI) / 180;
    let t: Matrix = IDENTITY;
    if (name === 'matrix' && v.length === 6) t = v as unknown as Matrix;
    else if (name === 'translate') t = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
    else if (name === 'scale') t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (name === 'rotate') {
      const [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
      t = multiply(multiply([1, 0, 0, 1, cx, cy], [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else if (name === 'skewX') t = [1, 0, Math.tan(r), 1, 0, 0];
    else if (name === 'skewY') t = [1, Math.tan(r), 0, 1, 0, 0];
    m = multiply(m, t);
  }
  return m;
}

const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

/** Pfaddaten → Polylinien. Wie im Browser gilt bei einem Fehler alles, was davor steht. */
export function parsePath(d: string, tol: number, budget: Budget): Stroke[] {
  const out: Stroke[] = [];
  let cur: Stroke = [];
  let p: Point = [0, 0];
  let start: Point = [0, 0];
  let handle: Point | null = null;
  let handleOf = '';
  const flush = (): void => {
    if (cur.length > 1) out.push(cur);
    cur = [];
  };
  const begin = (): void => {
    if (!cur.length) cur = [p];
  };
  for (const { cmd, args } of commands(d)) {
    const before = cur.length;
    const low = cmd.toLowerCase();
    const rel = cmd === low;
    const at = (i: number): Point => (rel ? [args[i]! + p[0], args[i + 1]! + p[1]] : [args[i]!, args[i + 1]!]);
    const mirrored = (kinds: string): Point => (handle && kinds.includes(handleOf) ? [2 * p[0] - handle[0], 2 * p[1] - handle[1]] : p);
    const cubic = (b: Point, c: Point, e: Point): void => {
      begin();
      flattenCubic([p, b, c, e], tol, cur);
      p = e;
    };
    const quad = (q: Point, e: Point): void => cubic([p[0] + ((q[0] - p[0]) * 2) / 3, p[1] + ((q[1] - p[1]) * 2) / 3], [e[0] + ((q[0] - e[0]) * 2) / 3, e[1] + ((q[1] - e[1]) * 2) / 3], e);
    let next: Point | null = null;
    switch (low) {
      case 'm':
        flush();
        p = start = at(0);
        break;
      case 'z':
        if (cur.length) {
          if (cur[cur.length - 1]![0] !== start[0] || cur[cur.length - 1]![1] !== start[1]) cur.push(start);
          flush();
        }
        p = start;
        break;
      case 'l':
      case 'h':
      case 'v': {
        begin();
        p = low === 'l' ? at(0) : low === 'h' ? [args[0]! + (rel ? p[0] : 0), p[1]] : [p[0], args[0]! + (rel ? p[1] : 0)];
        cur.push(p);
        break;
      }
      case 'c':
        next = at(2);
        cubic(at(0), next, at(4));
        break;
      case 's': {
        const first = mirrored('cs');
        next = at(0);
        cubic(first, next, at(2));
        break;
      }
      case 'q':
        next = at(0);
        quad(next, at(2));
        break;
      case 't':
        next = mirrored('qt');
        quad(next, at(0));
        break;
      case 'a': {
        const end = at(5);
        begin();
        cur.push(...arc(p, args[0]!, args[1]!, args[2]!, args[3] === 1, args[4] === 1, end, tol));
        p = end;
        break;
      }
    }
    budget.points -= Math.max(1, cur.length - before);
    if (budget.points < 0) throw tooComplex();
    handle = next;
    handleOf = low;
  }
  flush();
  return out;
}

function* commands(d: string): Generator<{ cmd: string; args: number[] }> {
  let i = 0;
  let cmd = '';
  const skip = (): void => {
    while (i < d.length && /[\s,]/.test(d[i]!)) i++;
  };
  const number = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/iy;
  for (;;) {
    skip();
    if (i >= d.length) return;
    if (/[a-z]/i.test(d[i]!)) {
      cmd = d[i++]!;
      if (!Object.hasOwn(ARGS, cmd.toLowerCase())) return;
    } else if (!cmd || cmd.toLowerCase() === 'z') return;
    const args: number[] = [];
    const need = ARGS[cmd.toLowerCase()]!;
    while (args.length < need) {
      skip();
      // Die beiden Schalter des Bogens dürfen ohne Trennung stehen: „a1 1 0 0110 10“.
      if (cmd.toLowerCase() === 'a' && (args.length === 3 || args.length === 4)) {
        if (d[i] !== '0' && d[i] !== '1') return;
        args.push(Number(d[i++]));
        continue;
      }
      number.lastIndex = i;
      const m = number.exec(d);
      if (!m) return;
      i = number.lastIndex;
      const v = Number(m[0]);
      if (!Number.isFinite(v) || Math.abs(v) > 1e9) return;
      args.push(v);
    }
    yield { cmd, args };
    // Weitere Zahlenpaare nach M sind Linien.
    if (cmd === 'm') cmd = 'l';
    if (cmd === 'M') cmd = 'L';
  }
}

/** Elliptischer Bogen nach der Umrechnung in SVG 1.1, Anhang F.6. */
export function arc(p: Point, rx: number, ry: number, tilt: number, large: boolean, sweep: boolean, e: Point, tol: number): Stroke {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry || (p[0] === e[0] && p[1] === e[1])) return [e];
  const [c, s] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
  const dx = (p[0] - e[0]) / 2;
  const dy = (p[1] - e[1]) / 2;
  const x = c * dx + s * dy;
  const y = -s * dx + c * dy;
  const grow = Math.sqrt(Math.max(1, (x * x) / (rx * rx) + (y * y) / (ry * ry)));
  rx *= grow;
  ry *= grow;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y * y - ry * ry * x * x) / (rx * rx * y * y + ry * ry * x * x)));
  const ux = (k * rx * y) / ry;
  const uy = (-k * ry * x) / rx;
  const cx = c * ux - s * uy + (p[0] + e[0]) / 2;
  const cy = s * ux + c * uy + (p[1] + e[1]) / 2;
  const a0 = Math.atan2((y - uy) / ry, (x - ux) / rx);
  let sweepBy = Math.atan2((-y - uy) / ry, (-x - ux) / rx) - a0;
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI;
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI;
  const n = Math.max(2, Math.min(720, Math.ceil(Math.abs(sweepBy) / (2 * Math.acos(Math.max(0.5, 1 - tol / Math.max(rx, ry)))))));
  return Array.from({ length: n }, (_, i): Point => {
    if (i === n - 1) return e;
    const a = a0 + (sweepBy * (i + 1)) / n;
    return [cx + rx * Math.cos(a) * c - ry * Math.sin(a) * s, cy + rx * Math.cos(a) * s + ry * Math.sin(a) * c];
  });
}
