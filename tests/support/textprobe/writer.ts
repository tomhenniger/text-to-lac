import { bbox, strokeLength } from '../../../src/engine/geometry.ts';
import { hashString, type Rng, rngAt, spread } from '../../../src/engine/rng.ts';
import type { Point, Stroke } from '../../../src/engine/types.ts';
import { words } from '../../../src/engine/align/texts.ts';
import { type Script, smooth } from './scripts.ts';

/** Ein simulierter Schreiber. Alle Längen in x-Höhen, solange nichts anderes dasteht. */
export interface Hand {
  /** Anteil verbundener Buchstabenpaare, 0 = Druckschrift. */
  connect: number;
  slantDeg: number;
  /** Faktoren auf Laufweite und Wortabstand. */
  spacing: number;
  wordGap: number;
  /** Eigene Form dieses Schreibers gegenüber der Schrift, je Buchstabe fest. */
  habit: number;
  /** Schwankung von Mal zu Mal. */
  jitter: number;
  skewDeg: number;
  xHeightMm: number;
  pitchMm: number;
  /** Häufigkeit von Auslassung, Doppelung, Streichung, Buchstabenfehler; je Wort. */
  trouble: number;
  /** Verschiebung nachgesetzter Punkte nach rechts. */
  dotDrift: number;
}

export const HAND: Hand = { connect: 0, slantDeg: 0, spacing: 1, wordGap: 1, habit: 1, jitter: 1, skewDeg: 0, xHeightMm: 2.6, pitchMm: 9.5, trouble: 0.02, dotDrift: 0.1 };

export interface Instance {
  char: string;
  /** Laufende Nummer des Worts in der Vorlage. */
  word: number;
  struck: boolean;
}
export interface InkStroke {
  points: Stroke;
  t?: number[];
  /** Je Punkt die Nummer des Buchstabens, −1 = Verbindung oder Streichung. */
  owner: number[];
}
export interface Page {
  text: string;
  strokes: InkStroke[];
  instances: Instance[];
  baselines: number[];
  xHeight: number;
}

type Warp = (p: Point) => Point;

function warp(r: Rng, amp: number, h: number): Warp {
  const c = Array.from({ length: 8 }, () => spread(r) * amp);
  const f = Array.from({ length: 8 }, () => 1 + r() * 1.6);
  const ph = Array.from({ length: 8 }, () => r() * 6.283);
  const sx = 1 + spread(r) * amp * 1.4;
  const sy = 1 + spread(r) * amp * 0.7;
  const shear = spread(r) * amp * 0.7;
  const dy = spread(r) * amp * h;
  return ([x, y]) => [
    x * sx + y * shear + c[0]! * Math.sin(f[0]! * y + ph[0]!) * 0.7 + c[1]! * Math.sin(f[1]! * x + ph[1]!) * 0.5,
    y * sy + dy + c[2]! * Math.sin(f[2]! * x + ph[2]!) * 0.6 + c[3]! * Math.sin(f[3]! * y + ph[3]!) * 0.4,
  ];
}

interface Drawn {
  strokes: Stroke[];
  advance: number;
}

/** Ein Schreiber mit festen Eigenheiten; `draw` liefert jedes Mal eine etwas andere Form. */
export function writer(script: Script, hand: Hand, seed: number): (c: string, r: Rng) => Drawn | null {
  const own = new Map<string, Warp[]>();
  return (c, r) => {
    const set = script.glyphs.get(c);
    if (!set?.length) return null;
    const code = hashString(c);
    if (!own.has(c)) own.set(c, [warp(rngAt(seed, code, 1), 0.13 * hand.habit, 0), warp(rngAt(seed, code, 2), 0.13 * hand.habit, 0)]);
    const g = set[Math.floor(r() * set.length)]!;
    const w1 = own.get(c)![r() < 0.75 ? 0 : 1]!;
    const w2 = warp(r, 0.055 * hand.jitter, 0.6);
    const tan = Math.tan((hand.slantDeg * Math.PI) / 180);
    const strokes = g.strokes.map((s) => smooth(s, 0.05).map((p): Point => {
      const [x, y] = w2(w1(p));
      return [x + y * tan, y];
    }));
    return { strokes, advance: g.advance };
  };
}

/** i- und Umlautpunkte sowie kurze Querstriche kommen beim verbundenen Schreiben erst am Wortende. */
const isDeferred = (s: Stroke): boolean => {
  const b = bbox([s])!;
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  return (b.minY > 0.95 && w < 0.6 && h < 0.6) || (h < 0.3 && b.minY > 0.55 && w < 1.5);
};
const isDot = (s: Stroke): boolean => bbox([s])!.minY > 0.95;

export interface WriteOptions {
  /** Wie aus einem Scan: Reihenfolge und Richtung beliebig, an Knicken geteilt, ohne Zeit. */
  scan?: boolean;
  widthMm?: number;
}

export function writePage(text: string, script: Script, hand: Hand, seed: number, opts: WriteOptions = {}): Page {
  const draw = writer(script, hand, seed);
  const r = rngAt(seed, 5);
  const u = hand.xHeightMm;
  const instances: Instance[] = [];
  const baselines: number[] = [];
  const out: InkStroke[] = [];
  const width = opts.widthMm ?? 175;
  let x = 0;
  let line = 0;
  let drift = 0;
  const newLine = (): void => {
    x = r() * 0.6;
    line++;
    drift = spread(r) * 0.006 * hand.jitter;
  };
  const skew = Math.tan((hand.skewDeg * Math.PI) / 180);
  const place = ([px, py]: Point): Point => {
    const mx = 15 + px * u;
    return [mx, 20 + line * hand.pitchMm - py * u + mx * (skew + drift)];
  };
  const emit = (s: { p: Stroke; o: number[] }): void => {
    if (s.p.length > 1) out.push({ points: s.p.map(place), owner: s.o });
  };
  const measure = (chars: string[]): number => chars.reduce((w, c) => w + (script.glyphs.get(c)?.[0]?.advance ?? 0) * hand.spacing, 0);

  const put = (chars: string[], word: number, struck = false): void => {
    const x0 = x;
    let cur: { p: Stroke; o: number[] } | null = null;
    const later: { p: Stroke; o: number[] }[] = [];
    chars.forEach((char, k) => {
      const g = draw(char, r);
      if (!g) return;
      const id = instances.push({ char, word, struck }) - 1;
      const strokes = g.strokes.map((s) => ({ p: s.map(([a, b]): Point => [a + x, b]), o: s.map(() => id) }));
      const dots = strokes.filter((s) => isDot(s.p) && isDeferred(s.p));
      const shift = r() * hand.dotDrift + spread(r) * 0.05;
      for (const d of dots) d.p = d.p.map(([a, b]) => [a + shift, b]);
      const defer = hand.connect > 0 ? strokes.filter((s) => strokes.length > 1 && isDeferred(s.p)) : dots;
      const body = strokes.filter((s) => !defer.includes(s));
      later.push(...defer);
      const first = body[0];
      if (cur && first) {
        const a = cur.p.at(-1)!;
        const b = first.p[0]!;
        const gap = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(2, Math.round(gap / 0.05));
        for (let i = 1; i < n; i++) {
          const t = i / n;
          const e = t * t * (3 - 2 * t);
          cur.p.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * e]);
          cur.o.push(-1);
        }
        cur.p.push(...first.p);
        cur.o.push(...first.o);
        body.shift();
      }
      x += g.advance * hand.spacing + spread(r) * 0.06 * hand.jitter;
      // Weiter ohne Absetzen, wenn der letzte Strich rechts endet und ein Buchstabe folgt.
      const last = body.at(-1) ?? null;
      const next = chars[k + 1];
      if (last) {
        if (cur) emit(cur);
        cur = null;
        for (const s of body.slice(0, -1)) emit(s);
      }
      const tail: { p: Stroke; o: number[] } | null = last ?? cur;
      const box = bbox(strokes.map((s) => s.p))!;
      const ends = tail?.p.at(-1);
      const can = next !== undefined && /\p{L}/u.test(char) && /\p{Ll}/u.test(next) && ends && ends[0] > box.minX + 0.55 * (box.maxX - box.minX) && ends[1] > -0.4;
      if (can && r() < hand.connect) cur = tail;
      else {
        if (tail) emit(tail);
        cur = null;
      }
    });
    if (cur) emit(cur);
    for (const s of later) emit(s);
    if (struck) {
      const n = r() < 0.5 ? 1 : 2;
      for (let i = 0; i < n; i++) {
        const y = 0.35 + 0.25 * i + spread(r) * 0.1;
        const p: Stroke = [];
        for (let a = x0 - 0.1; a < x; a += 0.05) p.push([a, y + 0.05 * Math.sin(a * 2 + i)]);
        emit({ p, o: p.map(() => -1) });
      }
    }
  };

  const gapAfter = (): void => {
    x += (script.space * 0.6 + 0.55) * hand.wordGap * (1 + spread(r) * 0.25 * hand.jitter);
  };
  const fits = (chars: string[]): boolean => (x + measure(chars)) * u <= width;
  newLine();
  line = 0;
  baselines.push(place([0, 0])[1]);
  const wrap = (): void => {
    newLine();
    baselines.push(place([0, 0])[1]);
  };
  words(text).forEach((w, word) => {
    const chars = [...w];
    const what = r() / Math.max(1e-9, hand.trouble);
    if (what < 1) return; // ausgelassen
    if (!fits(chars)) {
      // Trennung am Zeilenende, wie im Alltag nicht immer sauber.
      if (hand.trouble && chars.length > 7 && r() < 0.3 && fits(chars.slice(0, 4))) {
        const at = 3 + Math.floor(r() * (chars.length - 6));
        put([...chars.slice(0, at), '-'], word);
        wrap();
        put(chars.slice(at), word);
        gapAfter();
        return;
      }
      wrap();
    }
    if (what < 2) {
      put(chars, word);
      gapAfter();
      if (!fits(chars)) wrap();
    } else if (what < 3) {
      put(chars.slice(0, Math.max(2, Math.ceil(chars.length * (0.4 + 0.6 * r())))), word, true);
      gapAfter();
      if (!fits(chars)) wrap();
    } else if (what < 3.6 && chars.length > 3) {
      chars.splice(1 + Math.floor(r() * (chars.length - 2)), 1);
    } else if (what < 4.2 && chars.length > 3) {
      chars[1 + Math.floor(r() * (chars.length - 2))] = 'enrstam'[Math.floor(r() * 7)]!;
    }
    put(chars, word);
    gapAfter();
  });

  const strokes = opts.scan ? asScan(out, r) : withTime(out);
  return { text, strokes, instances, baselines, xHeight: u };
}

function withTime(strokes: InkStroke[]): InkStroke[] {
  let t = 0;
  for (const s of strokes) {
    s.t = s.points.map((p, i) => {
      if (i) t += Math.hypot(p[0] - s.points[i - 1]![0], p[1] - s.points[i - 1]![1]) * 25;
      return t;
    });
    t += 120;
  }
  return strokes;
}

function asScan(strokes: InkStroke[], r: Rng): InkStroke[] {
  const out: InkStroke[] = [];
  for (const s of strokes) {
    let at = 0;
    const n = s.points.length;
    const cut = (to: number): void => {
      if (to - at < 3 && (at || to < n - 1)) return;
      const part = { points: s.points.slice(at, to + 1).map(([x, y]): Point => [x + spread(r) * 0.03, y + spread(r) * 0.03]), owner: s.owner.slice(at, to + 1) };
      if (r() < 0.5) {
        part.points.reverse();
        part.owner.reverse();
      }
      out.push(part);
      at = to;
    };
    for (let i = 4; i < n - 4; i++) {
      const [a, b, c] = [s.points[i - 3]!, s.points[i]!, s.points[i + 3]!];
      const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 1.7 && r() < 0.5) cut(i);
    }
    cut(n - 1);
  }
  return out
    .filter((s) => strokeLength(s.points) > 0.05)
    .map((s) => ({ s, k: r() }))
    .sort((a, b) => a.k - b.k)
    .map(({ s }) => s);
}
