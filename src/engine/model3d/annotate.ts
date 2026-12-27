import type { Lettering } from '../lettering.ts';
import type { Lang, Point, Stroke } from '../types.ts';
import { type Camera, dot, minus, type Vec3 } from './camera.ts';
import { dashStroke } from './dash.ts';
import type { Rect } from './layout.ts';
import { type Axis, localText, type Measure } from './measures.ts';

/**
 * Setzt Maße um eine Ansicht, nach ISO 129-1: Maßlinien außerhalb des Umrisses, gestaffelt, das kleinste innen, Zahlen
 * über der Linie und lesbar von unten oder rechts, Durchmesser und Radien an Hinweislinien. Jedes Maß probiert Plätze der
 * Reihe nach durch und nimmt den ersten, an dem nichts anderes liegt. Findet es keinen, bleibt es weg und wird gemeldet.
 */

export const TEXT = 3.2;
const FIRST = 8.25;
const ROW = 6.6;
const LINE = 4.8;
type Seg = readonly [Point, Point];

export interface Field {
  camera: Camera;
  /** Mitte des Modells. */
  center: Vec3;
  scale: number;
  /** Umriss der Ansicht um ihre Mitte. */
  half: readonly [number, number];
  /** Belegt, etwa durch die Marken der Schnittlinie. */
  blocks: readonly Rect[];
  pen: number;
  lang: Lang;
  lettering: Lettering;
}
export interface Annotation {
  /** Striche je Maß. */
  dims: Map<string, Stroke[]>;
  /** Hinweislinien, die sich mehrere Maße teilen: Striche und die Maße dazu. */
  leaders: { ids: string[]; strokes: Stroke[] }[];
  /** Mittenkreuze und Mittellinien. */
  centers: Stroke[];
  /** Maße, für die kein Platz war. */
  crowded: string[];
  /** Für Prüfungen: Kästen der Zahlen und die Maßlinien. */
  texts: { id: string; rect: Rect }[];
  lines: { id: string; kind: 'dim' | 'help' | 'leader'; seg: Seg }[];
}

const seg = (x0: number, y0: number, x1: number, y1: number): Seg => [[x0, y0], [x1, y1]];
const hits = (p: Rect, q: Rect, pad: number): boolean => p.x < q.x + q.w + pad && q.x < p.x + p.w + pad && p.y < q.y + q.h + pad && q.y < p.y + p.h + pad;
/** Schneidet die Strecke den um `pad` vergrößerten Kasten? */
export function cutsRect([a, b]: Seg, r: Rect, pad = 0): boolean {
  let [lo, hi] = [0, 1];
  for (const [k, from, size] of [[0, r.x - pad, r.w + 2 * pad], [1, r.y - pad, r.h + 2 * pad]] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] <= from || a[k] >= from + size) return false;
      continue;
    }
    const [t0, t1] = [(from - a[k]) / d, (from + size - a[k]) / d];
    lo = Math.max(lo, Math.min(t0, t1));
    hi = Math.min(hi, Math.max(t0, t1));
  }
  return hi - lo > 1e-6;
}
/** Kreuzen sich die Strecken oder liegen sie aufeinander? Gemeinsame Endpunkte zählen nicht. */
export function cuts([a, b]: Seg, [c, d]: Seg): boolean {
  const side = (p: Point, q: Point, r: Point): number => ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1);
  const [s0, s1, s2, s3] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)];
  if ([s0, s1, s2, s3].every((v) => Math.abs(v) < 0.02)) {
    const k = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 0 : 1;
    return Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])) - Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k])) > 0.05;
  }
  return s0 * s1 < -1e-4 && s2 * s3 < -1e-4;
}

/** Zeichen, die in keiner Handschrift vorkommen, werden gezeichnet: Durchmesser, Tiefe, Senkung und Ansenkung. */
const SIGNS: Record<string, { w: number; draw: () => Stroke[] }> = {
  '⌀': { w: 1.02, draw: () => [Array.from({ length: 25 }, (_, i): Point => [0.42 + Math.cos((i / 12) * Math.PI) * 0.36, 0.5 + Math.sin((i / 12) * Math.PI) * 0.36]), [[0.08, 1], [0.76, 0]]] },
  '↧': { w: 0.95, draw: () => [[[0.08, 0.02], [0.72, 0.02]], [[0.4, 0.02], [0.4, 0.98]], [[0.18, 0.66], [0.4, 0.98], [0.62, 0.66]]] },
  '⌵': { w: 1, draw: () => [[[0.06, 0.2], [0.42, 0.86], [0.78, 0.2]]] },
  '⌴': { w: 1.05, draw: () => [[[0.08, 0.2], [0.08, 0.85], [0.8, 0.85], [0.8, 0.2]]] },
};
export function write(text: string, height: number, lettering: Lettering): { strokes: Stroke[]; width: number } {
  const strokes: Stroke[] = [];
  let x = 0;
  for (const piece of text.split(/([⌀↧⌵⌴])/)) {
    if (!piece) continue;
    const sign = SIGNS[piece];
    const r = sign ? { strokes: sign.draw().map((s) => s.map(([u, v]): Point => [u * height, v * height])), width: sign.w * height } : lettering(piece, height);
    strokes.push(...r.strokes.map((s) => s.map(([u, v]): Point => [u + x, v])));
    x += r.width;
  }
  return { strokes, width: x };
}

/** Von Hand gesetzte Lage in mm: −1..1 liegt innerhalb der Ansicht, darüber hinaus zählt der Abstand vom Rand. */
export const fromPut = (u: number, half: number): number => (Math.abs(u) <= 1 ? u * half : Math.sign(u) * (half + (Math.abs(u) - 1) * 100));
export const toPut = (v: number, half: number): number => (Math.abs(v) <= half ? v / (half || 1) : Math.sign(v) * (1 + (Math.abs(v) - half) / 100));

interface Placed {
  strokes: Stroke[];
  text: Rect[];
  lines: { kind: 'dim' | 'help' | 'leader'; seg: Seg }[];
}

export function annotate(list: readonly Measure[], axes: readonly Axis[], f: Field): Annotation {
  const { scale: s, half, pen } = f;
  const [hx, hy] = half;
  const view: Rect = { x: -hx, y: -hy, w: 2 * hx, h: 2 * hy };
  const flat = (p: Vec3): Point => {
    const d = minus(p, f.center);
    return [dot(d, f.camera.right) * s, -dot(d, f.camera.up) * s];
  };
  const arrow = Math.max(2.4, pen * 5);
  const out: Annotation = { dims: new Map(), leaders: [], centers: [], crowded: [], texts: [], lines: [] };
  const texts: Rect[] = [...f.blocks];
  const centers: Seg[] = [];
  /** Kreise, durch die keine fremde Hinweislinie laufen soll. */
  const rings: { c: Point; r: number }[] = [];

  /** Ist alles frei? `strict` lässt auch keine Hilfslinie über eine fremde Maßlinie laufen. */
  const free = (p: Placed, strict: boolean): boolean => {
    for (const t of p.text) {
      if (hits(t, view, 0.8) || texts.some((o) => hits(t, o, 1)) || centers.some((c) => cutsRect(c, t, 0.3))) return false;
      if (out.lines.some((l) => cutsRect(l.seg, t, 0.5))) return false;
    }
    for (const l of p.lines) {
      if (texts.some((o) => cutsRect(l.seg, o, 0.5))) return false;
      for (const o of out.lines) {
        // Hilfslinien dürfen sich kreuzen, Maßlinien und Hinweislinien nicht.
        if ((l.kind === 'help' && o.kind === 'help') || (!strict && (l.kind === 'help' || o.kind === 'help'))) continue;
        if (cuts(l.seg, o.seg)) return false;
      }
    }
    return true;
  };
  const take = (id: string, p: Placed): Stroke[] => {
    texts.push(...p.text);
    for (const rect of p.text) out.texts.push({ id, rect });
    for (const l of p.lines) out.lines.push({ id, ...l });
    return p.strokes;
  };
  const head = (tip: Point, dir: Point): Stroke => {
    const n: Point = [-dir[1], dir[0]];
    return [1, 0, -1].map((k): Point => (k === 0 ? tip : [tip[0] - dir[0] * arrow + n[0] * k * arrow * 0.17, tip[1] - dir[1] * arrow + n[1] * k * arrow * 0.17]));
  };

  // Mittenkreuze und Mittellinien
  const CHAIN = [5, 1.2, 0.7, 1.2];
  for (const a of axes) {
    const along = Math.abs(dot(a.axis, f.camera.toward));
    const p = flat(a.c);
    if (along > 0.999) {
      rings.push({ c: p, r: a.r * s });
      const l = a.r * s + 2.2;
      for (const c of [seg(p[0] - l, p[1], p[0] + l, p[1]), seg(p[0], p[1] - l, p[0], p[1] + l)]) centers.push(c);
    } else if (along < 1e-3 && a.to > a.from) {
      const at = (t: number): Vec3 => [0, 1, 2].map((k) => a.c[k]! + a.axis[k]! * (t - dot(a.c, a.axis))) as unknown as Vec3;
      const [u, v] = [flat(at(a.from)), flat(at(a.to))];
      const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      const e: Point = [((v[0] - u[0]) / l) * 2, ((v[1] - u[1]) / l) * 2];
      const c: Seg = [[u[0] - e[0], u[1] - e[1]], [v[0] + e[0], v[1] + e[1]]];
      if (!centers.some((o) => cuts(o, c) && Math.hypot(o[0][0] - c[0][0], o[0][1] - c[0][1]) < 0.1)) centers.push(c);
    }
  }
  out.centers = centers.flatMap((c) => dashStroke([...c], CHAIN));

  // Geradlinige Maße
  interface Line {
    m: Measure;
    level: boolean;
    from: number;
    to: number;
    a: Point[];
    b: Point[];
    marks: readonly [boolean, boolean];
  }
  const linear: Line[] = [];
  const direct: Measure[] = [];
  const notes = new Map<string, Measure[]>();
  const angles: Measure[] = [];
  for (const m of list) {
    const { shape } = m;
    if (shape.type === 'linear') {
      const e: Vec3 = [0, 1, 2].map((k) => (k === shape.axis ? 1 : 0)) as unknown as Vec3;
      const level = Math.abs(dot(e, f.camera.right)) > 0.9;
      if (!level && Math.abs(dot(e, f.camera.up)) < 0.9) continue;
      const [a, b] = [shape.a.map(flat), shape.b.map(flat)];
      const k = level ? 0 : 1;
      const [p, q] = [a[0]![k], b[0]![k]];
      const marks = shape.mark ?? [false, false];
      linear.push(p <= q ? { m, level, from: p, to: q, a, b, marks } : { m, level, from: q, to: p, a: b, b: a, marks: [marks[1], marks[0]] });
    } else if (shape.type === 'direct') direct.push(m);
    else if (shape.type === 'angle') angles.push(m);
    else notes.set(m.group ?? m.id, [...(notes.get(m.group ?? m.id) ?? []), m]);
  }

  /** Eine Maßlinie auf Höhe `at` (quer zur Laufrichtung); `slide` schiebt die Zahl. */
  const rowOf = (l: Line, at: number, slide: number): Placed => {
    const t = write(localText(l.m.text, f.lang), TEXT, f.lettering);
    const long = l.to - l.from;
    const inside = long > arrow * 2 + 0.5;
    const roomy = long > t.width + 0.8;
    const xy = (u: number, v: number): Point => (l.level ? [u, v] : [v, u]);
    // Senkrechte Maße liest man von rechts, dort beginnt die Zahl unten.
    const [low, high] = [l.from, l.to];
    const tail = t.width + 1.6;
    const before = slide < 0 && !roomy;
    const [u0, u1] = roomy ? [low, high] : before ? [low - tail, high] : [low, high + tail];
    const room = Math.max(0, long - t.width - 1.5) / 2;
    const middle = roomy ? (l.from + l.to) / 2 + slide * room : before ? low - tail / 2 - 0.3 : high + tail / 2 + 0.3;
    // Ist es für zwei Pfeile zu eng, begrenzen Schrägstriche die Maßlinie.
    const end = (u: number, dir: 1 | -1): Stroke => (inside ? head(xy(u, at), l.level ? [dir, 0] : [0, dir]) : [[xy(u, at)[0] - 0.9, xy(u, at)[1] + 0.9], [xy(u, at)[0] + 0.9, xy(u, at)[1] - 0.9]]);
    const strokes: Stroke[] = [[xy(u0, at), xy(u1, at)], end(l.from, -1), end(l.to, 1)];
    const lines: Placed['lines'] = [{ kind: 'dim', seg: [xy(u0, at), xy(u1, at)] }];
    for (const [points, u, center] of [[l.a, l.from, l.marks[0]], [l.b, l.to, l.marks[1]]] as const) {
      const [k, v] = l.level ? ([0, 1] as const) : ([1, 0] as const);
      // Die Hilfslinie beginnt am nächsten Punkt der Form, bei einer Mitte am Mittenkreuz.
      const start = points.reduce((x, p) => (Math.abs(p[v] - at) < Math.abs(x - at) ? p[v] : x), points[0]![v]);
      const dir = Math.sign(at - start) || 1;
      // Am Mittenkreuz schließt sie an die Mittellinie an, statt sie zu übermalen.
      const cross = center ? centers.filter((c) => Math.abs(c[0][k] - u) < 0.05 && Math.abs(c[1][k] - u) < 0.05 && Math.min(c[0][v], c[1][v]) <= start + 0.05 && Math.max(c[0][v], c[1][v]) >= start - 0.05) : [];
      const from = cross.reduce((x, c) => Math.max(x * dir, c[0][v] * dir, c[1][v] * dir) * dir, start) + dir * (center ? 0.6 : 1);
      if ((at - from) * dir <= 0) continue;
      const help: Seg = [xy(u, from), xy(u, at + dir * 1.5)];
      strokes.push([...help]);
      lines.push({ kind: 'help', seg: help });
    }
    const pose = ([x, y]: Point): Point => (l.level ? [middle + x - t.width / 2, at + y - TEXT - 1.1] : [at + y - TEXT - 1.1, middle - x + t.width / 2]);
    strokes.push(...t.strokes.map((q) => q.map(pose)));
    const rect: Rect = l.level ? { x: middle - t.width / 2, y: at - TEXT - 1.1, w: t.width, h: TEXT + 0.4 } : { x: at - TEXT - 1.1, y: middle - t.width / 2, w: TEXT + 0.4, h: t.width };
    return { strokes, text: [rect], lines };
  };
  const byHand = linear.filter((l) => l.m.put);
  for (const l of byHand) {
    const [u, v] = l.m.put!;
    const at = l.level ? fromPut(v, hy) : fromPut(u, hx);
    out.dims.set(l.m.id, take(l.m.id, rowOf(l, at, 0)));
  }
  // Ketten bleiben zusammen auf einer Seite: der, zu der die Hilfslinien kürzer sind.
  const sideOf = new Map<string, 1 | -1>();
  const chainOf = (l: Line): string => `${l.level} ${l.m.kind === 'outer' || l.m.rank === 0 ? 'outer' : l.m.what === 'own' ? l.m.id : l.m.what}`;
  for (const l of linear) {
    const key = chainOf(l);
    if (sideOf.has(key)) continue;
    const natural = l.level ? 1 : -1;
    const [h, v] = l.level ? [hy, 1] : [hx, 0];
    let [plus, less] = [0, 0];
    for (const o of linear.filter((x) => chainOf(x) === key))
      for (const points of [o.a, o.b]) {
        plus += h - Math.max(...points.map((p) => p[v]!));
        less += h + Math.min(...points.map((p) => p[v]!));
      }
    const [own, other] = natural > 0 ? [plus, less] : [less, plus];
    sideOf.set(key, key.endsWith('outer') || own <= other * 1.6 + 1 ? natural : natural > 0 ? -1 : 1);
  }
  for (const l of linear.filter((x) => !x.m.put).sort((p, q) => (p.m.rank === 0 ? 1e6 : 0) + p.to - p.from - (q.m.rank === 0 ? 1e6 : 0) - (q.to - q.from))) {
    const side = sideOf.get(chainOf(l))!;
    const h = l.level ? hy : hx;
    let done: Placed | null = null;
    for (const strict of [true, false])
      for (const sign of [side, -side])
        for (let row = 0; row < 9 && !done; row++)
          for (const slide of [0, -0.5, 0.5, -1, 1]) {
            const p = rowOf(l, sign * (h + FIRST + row * ROW), slide);
            if (!free(p, strict)) continue;
            done = p;
            break;
          }
    if (done) out.dims.set(l.m.id, take(l.m.id, done));
    else out.crowded.push(l.m.id);
  }

  // Freie Abstände liegen parallel zur gemessenen Strecke.
  for (const m of direct) {
    if (m.shape.type !== 'direct') continue;
    const [a, b] = [flat(m.shape.a), flat(m.shape.b)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let e: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    if (e[0] < -1e-6 || (Math.abs(e[0]) <= 1e-6 && e[1] > 0)) e = [-e[0], -e[1]];
    const n: Point = [e[1], -e[0]];
    const t = write(localText(m.text, f.lang), TEXT, f.lettering);
    const build = (off: number): Placed => {
      const [p, q] = [a, b].map((c): Point => [c[0] + n[0] * off, c[1] + n[1] * off]) as [Point, Point];
      const middle: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const dir: Point = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const sign = Math.sign(off) || 1;
      const pose = ([x, y]: Point): Point => {
        const [u, v] = [x - t.width / 2, TEXT + 1.1 - y];
        return [middle[0] + e[0] * u + n[0] * v, middle[1] + e[1] * u + n[1] * v];
      };
      const box = [[0, 0], [t.width, 0], [0, TEXT], [t.width, TEXT]].map((c) => pose(c as unknown as Point));
      const [x0, x1] = [Math.min(...box.map((c) => c[0])), Math.max(...box.map((c) => c[0]))];
      const [y0, y1] = [Math.min(...box.map((c) => c[1])), Math.max(...box.map((c) => c[1]))];
      const helps = [[a, p], [b, q]].flatMap(([c, d]): Seg[] => (Math.abs(off) > 1 ? [[[c![0] + n[0] * sign, c![1] + n[1] * sign], [d![0] + n[0] * sign * 1.5, d![1] + n[1] * sign * 1.5]]] : []));
      return { strokes: [[p, q], head(p, [-dir[0], -dir[1]]), head(q, dir), ...helps.map((h): Stroke => [...h]), ...t.strokes.map((c) => c.map(pose))], text: [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }], lines: [{ kind: 'dim', seg: [p, q] }, ...helps.map((h) => ({ kind: 'help' as const, seg: h }))] };
    };
    if (m.put) {
      const at: Point = [fromPut(m.put[0], hx), fromPut(m.put[1], hy)];
      out.dims.set(m.id, take(m.id, build((at[0] - (a[0] + b[0]) / 2) * n[0] + (at[1] - (a[1] + b[1]) / 2) * n[1])));
      continue;
    }
    const all = Array.from({ length: 40 }, (_, i) => (i % 2 ? -1 : 1) * (FIRST + (i >> 1) * 4));
    const p = all.map(build).find((x) => free(x, true)) ?? all.map(build).find((x) => free(x, false));
    if (p) out.dims.set(m.id, take(m.id, p));
    else out.crowded.push(m.id);
  }

  // Winkel: der Bogen sitzt außerhalb der Ansicht im Winkelfeld oder im gleich großen gegenüber.
  for (const m of angles) {
    if (m.shape.type !== 'angle') continue;
    const { shape } = m;
    const at = flat(shape.at);
    const dir = (v: Vec3): Point => [dot(v, f.camera.right), -dot(v, f.camera.up)];
    const [u, v] = [dir(shape.u), dir(shape.v)];
    const t = write(`${m.count > 1 ? `${m.count}× ` : ''}${localText(m.text, f.lang)}`, TEXT, f.lettering);
    const build = (rho: number, sign: number): Placed => {
      const [p, q] = [Math.atan2(u[1] * sign, u[0] * sign), Math.atan2(v[1] * sign, v[0] * sign)];
      const sweep = Math.atan2(Math.sin(q - p), Math.cos(q - p));
      const n = Math.max(6, Math.ceil(Math.abs(sweep) * 12));
      const on = (k: number, r = rho): Point => [at[0] + Math.cos(p + sweep * k) * r, at[1] + Math.sin(p + sweep * k) * r];
      const curve = Array.from({ length: n + 1 }, (_, i) => on(i / n));
      const spin = Math.sign(sweep) || 1;
      const tangent = (k: number, way: number): Point => [-Math.sin(p + sweep * k) * spin * way, Math.cos(p + sweep * k) * spin * way];
      const middle = on(0.5, rho + 2 + (Math.abs(Math.cos(p + sweep / 2)) * t.width + Math.abs(Math.sin(p + sweep / 2)) * TEXT) / 2);
      const rect: Rect = { x: middle[0] - t.width / 2, y: middle[1] - TEXT / 2, w: t.width, h: TEXT };
      const reach = shape.reach * s;
      const legs: Seg[] = [[on(0, 1), on(0, rho + 1.5)], sign > 0 && rho <= reach ? [on(1, 1), on(1, 1.01)] : [on(1, sign > 0 ? reach + 1 : 1), on(1, rho + 1.5)]];
      const wide = Math.abs(sweep) * rho > arrow * 2.4;
      return {
        strokes: [curve, head(on(0), tangent(0, wide ? -1 : 1)), head(on(1), tangent(1, wide ? 1 : -1)), ...legs.filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.1).map((l): Stroke => [...l]), ...t.strokes.map((c) => c.map(([x, y]): Point => [x + rect.x, y + rect.y]))],
        text: [rect],
        lines: [...curve.slice(1).map((b, i) => ({ kind: 'dim' as const, seg: [curve[i]!, b] as const })), ...legs.map((l) => ({ kind: 'help' as const, seg: l }))],
      };
    };
    if (m.put) {
      const to: Point = [fromPut(m.put[0], hx) - at[0], fromPut(m.put[1], hy) - at[1]];
      const bisect: Point = [u[0] + v[0], u[1] + v[1]];
      out.dims.set(m.id, take(m.id, build(Math.max(4, Math.hypot(...to)), to[0] * bisect[0] + to[1] * bisect[1] < 0 ? -1 : 1)));
      continue;
    }
    const all = [8, 11, 14, 18, 23, 29, 36, 44, 55, 70].flatMap((r) => [build(r, 1), build(r, -1)]);
    const p = all.find((x) => free(x, true)) ?? all.find((x) => free(x, false));
    if (p) out.dims.set(m.id, take(m.id, p));
    else out.crowded.push(m.id);
  }

  /** So lang läuft die Strecke durch die Ansicht. */
  const inside = ([a, b]: Seg): number => {
    let n = 0;
    for (let i = 0; i < 20; i++) {
      const k = (i + 0.5) / 20;
      if (Math.abs(a[0] + (b[0] - a[0]) * k) < hx - 0.3 && Math.abs(a[1] + (b[1] - a[1]) * k) < hy - 0.3) n++;
    }
    return (n / 20) * Math.hypot(b[0] - a[0], b[1] - a[1]);
  };
  /** Dicht an einer Maßlinie läse sich ein Hinweis wie ihre Zahl. */
  const beside = (r: Rect): boolean => out.lines.some(({ kind, seg: [a, b] }) => kind === 'dim' && hits(r, { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }, 3));
  // Hinweislinien: Kandidaten rund um die Ansicht, die kürzeste freie gewinnt.
  const reach = { x0: -hx, x1: hx, y0: -hy, y1: hy };
  const grow = (r: Rect): void => {
    reach.x0 = Math.min(reach.x0, r.x);
    reach.x1 = Math.max(reach.x1, r.x + r.w);
    reach.y0 = Math.min(reach.y0, r.y);
    reach.y1 = Math.max(reach.y1, r.y + r.h);
  };
  for (const t of out.texts) grow(t.rect);
  for (const l of out.lines) for (const [x, y] of l.seg) grow({ x, y, w: 0, h: 0 });
  const ordered = [...notes.values()].sort((a, b) => Number(Boolean(b[0]!.put)) - Number(Boolean(a[0]!.put)) || a[0]!.rank - b[0]!.rank);
  for (const group of ordered) {
    const { shape } = group[0]!;
    if (shape.type !== 'note') continue;
    const rows = new Map<number, Measure[]>();
    for (const m of group) if (m.shape.type === 'note') rows.set(m.shape.line, [...(rows.get(m.shape.line) ?? []), m]);
    const own = new Map<string, Stroke[]>();
    let width = 0;
    let y = 0;
    for (const [, row] of [...rows].sort((a, b) => a[0] - b[0])) {
      let x = 0;
      for (const m of row) {
        const t = write(`${x ? ' ' : ''}${m.count > 1 ? `${m.count}× ` : ''}${localText(m.text, f.lang)}`, TEXT, f.lettering);
        own.set(m.id, t.strokes.map((q) => q.map(([u, v]): Point => [u + x, v + y])));
        x += t.width;
      }
      width = Math.max(width, x);
      y += LINE;
    }
    const height = y - LINE + TEXT;
    const ids = group.map((m) => m.id);
    const spots = shape.spots.map((o) => {
      const mid = o.mid ? ([dot(o.mid, f.camera.right), -dot(o.mid, f.camera.up)] as const) : null;
      const look = [dot(o.axis, f.camera.right), -dot(o.axis, f.camera.up)] as const;
      const tilt = Math.hypot(...look);
      return { c: flat(o.c), r: o.r * s, tilt, look: Math.atan2(look[1], look[0]), mid, half: (o.half * Math.PI) / 180 };
    });
    // Viele gleiche Löcher: Die am Rand sind am besten zu erreichen.
    const some = [...spots].sort((a, b) => Math.min(hx - Math.abs(a.c[0]), hy - Math.abs(a.c[1])) - Math.min(hx - Math.abs(b.c[0]), hy - Math.abs(b.c[1]))).slice(0, 8);
    /** Kasten der Zahl mit Mitte (cx, cy), Hinweislinie zur nächsten Stelle. */
    const build = (cx: number, cy: number, spot: (typeof spots)[number]): { p: Placed; long: number; steep: number } | null => {
      const rect: Rect = { x: cx - width / 2, y: cy - height / 2, w: width, h: height };
      const right = spot.c[0] < cx;
      const elbow: Point = [right ? rect.x - 2.6 : rect.x + width + 2.6, rect.y + TEXT / 2];
      const landing: Point = [right ? rect.x - 0.8 : rect.x + width + 0.8, elbow[1]];
      let away: Point = [elbow[0] - spot.c[0], elbow[1] - spot.c[1]];
      const l = Math.hypot(...away);
      if (l < spot.r + 2 && spot.r > 0) return null;
      away = [away[0] / (l || 1), away[1] / (l || 1)];
      if (spot.mid && spot.r > 0) {
        // Der Pfeil steht senkrecht auf dem Bogen; außerhalb des Bogens gäbe es dort keinen.
        const turn = Math.atan2(spot.mid[0] * away[1] - spot.mid[1] * away[0], spot.mid[0] * away[0] + spot.mid[1] * away[1]);
        const k = Math.max(-spot.half * 0.8, Math.min(spot.half * 0.8, turn));
        const a = Math.atan2(spot.mid[1], spot.mid[0]) + k;
        away = [Math.cos(a), Math.sin(a)];
        if (Math.abs(turn - k) > 0.9) return null;
      }
      // Schräg gesehen ist der Kreis eine Ellipse, entlang der Achse gestaucht.
      const turned = Math.atan2(away[1], away[0]) - spot.look;
      const radius = spot.tilt < 1e-3 ? spot.r : spot.r / Math.hypot(Math.cos(turned) / Math.max(0.02, Math.sqrt(1 - Math.min(1, spot.tilt ** 2))), Math.sin(turned));
      const tip: Point = [spot.c[0] + away[0] * radius, spot.c[1] + away[1] * radius];
      const run = Math.hypot(elbow[0] - tip[0], elbow[1] - tip[1]);
      if (run < arrow * 1.3 || cutsRect([elbow, tip], rect, 0.5)) return null;
      const dir: Point = [(tip[0] - elbow[0]) / run, (tip[1] - elbow[1]) / run];
      const lean = Math.min(Math.abs(dir[0]), Math.abs(dir[1]));
      return {
        p: { strokes: [[landing, elbow, tip], head(tip, dir)], text: [rect], lines: [{ kind: 'leader', seg: [elbow, tip] }, { kind: 'leader', seg: [landing, elbow] }] },
        long: run,
        // Fast waagerecht oder senkrecht sähe sie wie eine Kante aus, quer durchs Teil verdeckt sie andere.
        steep: (lean < 0.2 ? 8 : 0) + (spot.r > 0 && !spot.mid ? 0 : inside([elbow, tip]) * 1.5) + rings.filter((o) => Math.hypot(o.c[0] - spot.c[0], o.c[1] - spot.c[1]) > 0.1 && cutsRect([elbow, tip], { x: o.c[0] - o.r * 0.8, y: o.c[1] - o.r * 0.8, w: o.r * 1.6, h: o.r * 1.6 })).length * 40,
      };
    };
    const settle = (p: Placed): void => {
      const rect = p.text[0]!;
      out.leaders.push({ ids, strokes: take(ids[0]!, p) });
      for (const [id, q] of own) out.dims.set(id, q.map((c) => c.map(([u, v]): Point => [u + rect.x, v + rect.y])));
      grow(rect);
    };
    const put = group.find((m) => m.put)?.put;
    if (put) {
      const [cx, cy] = [fromPut(put[0], hx), fromPut(put[1], hy)];
      const best = spots.flatMap((o) => build(cx, cy, o) ?? []).sort((a, b) => a.long - b.long)[0];
      if (best) settle(best.p);
      else out.crowded.push(...ids);
      continue;
    }
    const tries: { p: Placed; cost: number }[] = [];
    const consider = (cx: number, cy: number): void => {
      const x = [cx - width / 2, cx + width / 2] as const;
      const y0 = [cy - height / 2, cy + height / 2] as const;
      // Jedes Stück, um das die Ansicht samt Maßen wächst, kostet Maßstab.
      const bigger = Math.max(0, reach.x0 - x[0]) + Math.max(0, x[1] - reach.x1) + Math.max(0, reach.y0 - y0[0]) + Math.max(0, y0[1] - reach.y1);
      const near = beside({ x: x[0], y: y0[0], w: width, h: height }) ? 30 : 0;
      let best: { p: Placed; cost: number } | null = null;
      for (const o of some) {
        const b = build(cx, cy, o);
        if (!b) continue;
        const cost = b.long + b.steep + bigger * 0.9 + near;
        if (!best || cost < best.cost) best = { p: b.p, cost };
      }
      if (best) tries.push(best);
    };
    for (const d of [4, 7.5, 11, 15, 20, 26, 33, 41]) {
      for (let x = -hx - 24; x <= hx + 24; x += 4) for (const side of [-1, 1]) consider(x, side * (hy + d + height / 2));
      for (let cy = -hy - 12; cy <= hy + 12; cy += 3.2) for (const side of [-1, 1]) consider(side * (hx + d + width / 2), cy);
    }
    tries.sort((a, b) => a.cost - b.cost);
    const good = tries.find((t) => free(t.p, true)) ?? tries.find((t) => free(t.p, false));
    if (good) settle(good.p);
    else out.crowded.push(...ids);
  }
  return out;
}

/** Was gezeichnet wird, auf Wunsch nur die Maße, die `keep` nimmt. */
export const inkOf = (a: Annotation, keep: (id: string) => boolean = () => true, centers = true): Stroke[] => [
  ...(centers ? a.centers : []),
  ...a.leaders.filter((l) => keep(l.ids[0]!)).flatMap((l) => l.strokes),
  ...[...a.dims].flatMap(([id, s]) => (keep(id) ? s : [])),
];
