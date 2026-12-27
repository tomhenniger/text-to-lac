import { resample } from '../geometry.ts';
import { leastSquares } from '../imaging/homography.ts';
import { median } from '../font/style.ts';
import { rngAt } from '../rng.ts';
import type { Point, Stroke } from '../types.ts';

/** Punkt auf einem Strich samt Richtung; y nach oben, Einheit x-Höhe. */
interface Dab {
  x: number;
  y: number;
  /** Doppelter Winkel als Einheitsvektor: hin und zurück ist dieselbe Richtung. */
  c: number;
  s: number;
}
/** Ein geschriebener Buchstabe und die Formen, die er haben könnte, beide mit der Grundlinie bei 0. */
export interface Sample {
  written: Stroke[];
  forms: Stroke[][];
  /** Zählt für die Verzerrung; Ergänztes stammt nicht aus der eigenen Hand und wird nur gelegt. */
  counts: boolean;
  /** Welches Zeichen: Eine eigenwillige Form kommt immer wieder und zählt für die Unsicherheit nur einmal. */
  char: string;
}
/** (x, y) der Form → (wide·x + lean·y, tall·y). */
export interface Shape {
  wide: number;
  lean: number;
  tall: number;
}
export interface Fitted {
  shape: Shape;
  /** Je Buchstabe die beste Form, ihre Lage und der mittlere Abstand der Linien. */
  letters: { form: number; x: number; y: number; off: number }[];
  /** Dieselbe Abbildung aus zufällig neu gezogenen Zeichen: So stark schwankt sie. */
  draws: Shape[];
}

const GAP = 0.07;
const TURN = 0.22;
const ROUNDS = 14;

const dabs = (strokes: readonly Stroke[]): Dab[] =>
  strokes.flatMap((s) => {
    const p = resample(s, GAP);
    return p.slice(1).map((b, i): Dab => {
      const a = p[i]!;
      const t = 2 * Math.atan2(b[1] - a[1], b[0] - a[0]);
      return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, c: Math.cos(t), s: Math.sin(t) };
    });
  });

const apply = (list: readonly Dab[], { wide, lean, tall }: Shape, dx: number, dy: number): Dab[] =>
  list.map((d) => {
    // Richtung mitverzerren.
    const t = Math.atan2(d.s, d.c) / 2;
    const u = 2 * Math.atan2(tall * Math.sin(t), wide * Math.cos(t) + lean * Math.sin(t));
    return { x: wide * d.x + lean * d.y + dx, y: tall * d.y + dy, c: Math.cos(u), s: Math.sin(u) };
  });

/** Zu jedem Punkt der nächste der anderen Linie, Richtung zählt mit. */
function pairs(from: readonly Dab[], to: readonly Dab[]): { at: number; d: number }[] {
  return from.map((p) => {
    let at = 0;
    let best = Infinity;
    for (let i = 0; i < to.length; i++) {
      const q = to[i]!;
      const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (TURN * TURN * (1 - p.c * q.c - p.s * q.s)) / 2;
      if (d < best) {
        best = d;
        at = i;
      }
    }
    return { at, d: Math.sqrt(best) };
  });
}

interface Row {
  gx: number;
  gy: number;
  hx: number;
  hy: number;
  w: number;
}

const centre = (d: readonly Dab[]): Point => {
  const xs = d.map((p) => p.x);
  const ys = d.map((p) => p.y);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** Schiebt eine Form auf den geschriebenen Buchstaben, erst nach dem Rahmen, dann nach den nächsten Punkten. */
function match(h: readonly Dab[], g: readonly Dab[], sh: Shape): { x: number; y: number; off: number; rows: Row[] } {
  const [hx, hy] = centre(h);
  const [mx, my] = centre(apply(g, sh, 0, 0));
  let x = hx - mx;
  // Die Grundlinie ist bekannt; nur kleine Abweichungen nach oben und unten.
  let y = Math.max(-0.3, Math.min(0.3, hy - my));
  let rows: Row[] = [];
  let off = 1;
  for (let k = 0; k < 4; k++) {
    const t = apply(g, sh, x, y);
    const ahead = pairs(t, h);
    const back = pairs(h, t);
    const all = [...ahead, ...back].map((p) => p.d);
    off = all.reduce((s, d) => s + Math.min(d, 0.5), 0) / all.length;
    const cut = Math.max(0.05, 2.2 * median(all));
    const weight = (d: number): number => (d > cut ? 0 : (1 - (d / cut) ** 2) ** 2);
    rows = [
      ...ahead.map((p, j): Row => ({ gx: g[j]!.x, gy: g[j]!.y, hx: h[p.at]!.x, hy: h[p.at]!.y, w: weight(p.d) })),
      ...back.map((p, j): Row => ({ gx: g[p.at]!.x, gy: g[p.at]!.y, hx: h[j]!.x, hy: h[j]!.y, w: weight(p.d) })),
    ].filter((r) => r.w > 0);
    const w = rows.reduce((s, r) => s + r.w, 0) || 1;
    x = rows.reduce((s, r) => s + r.w * (r.hx - sh.wide * r.gx - sh.lean * r.gy), 0) / w;
    y = rows.reduce((s, r) => s + r.w * (r.hy - sh.tall * r.gy), 0) / w;
  }
  return { x, y, off, rows };
}

/** Mittlerer Abstand zweier Formen in x-Höhen, nur verschoben. */
export const offBetween = (a: readonly Stroke[], b: readonly Stroke[]): number => match(dabs(a), dabs(b), { wide: 1, lean: 0, tall: 1 }).off;

/**
 * Sucht die eine Verzerrung, mit der die Formen der Schrift zu allem Geschriebenen passen. Jeder Buchstabe darf für sich
 * verschoben sein; andere Formen und Ausrutscher zählen kaum.
 */
export function fitShape(samples: readonly Sample[], start: Shape): Fitted {
  const own = samples.map((s) => dabs(s.written));
  const forms = samples.map((s) => s.forms.map(dabs));
  let shape = start;
  const letters = samples.map((_, i): Fitted['letters'][number] & { rows: Row[] } => ({ form: 0, x: centre(own[i]!)[0], y: 0, off: 1, rows: [] }));

  /** Je Buchstabe die Summen der Ausgleichsrechnung, ohne die eigene Verschiebung in x. */
  const sums = (): number[][] => {
    const usual = Math.max(0.03, median(letters.map((l) => l.off)));
    return letters.map(({ rows, off }, i) => {
      const w = rows.reduce((s, r) => s + r.w, 0);
      if (!w || !samples[i]!.counts) return new Array<number>(6).fill(0);
      const m = (f: (r: Row) => number): number => rows.reduce((s, r) => s + r.w * f(r), 0) / w;
      const [gx, gy, hx, hy] = [m((r) => r.gx), m((r) => r.gy), m((r) => r.hx), m((r) => r.hy)];
      // Jeder Buchstabe zählt ähnlich viel, unpassende Formen weniger.
      const k = Math.sqrt(w) / w / (1 + (off / usual) ** 4);
      const c = (f: (r: Row) => number): number => k * rows.reduce((s, r) => s + r.w * f(r), 0);
      return [
        c((r) => (r.gx - gx) ** 2),
        c((r) => (r.gx - gx) * (r.gy - gy)),
        c((r) => (r.gy - gy) ** 2),
        c((r) => (r.gx - gx) * (r.hx - hx)),
        c((r) => (r.gy - gy) * (r.hx - hx)),
        c((r) => (r.gy - gy) * (r.hy - hy)),
      ];
    });
  };
  const solve = (list: readonly number[][]): Shape | null => {
    const s = Array.from({ length: 6 }, (_, i) => list.reduce((a, l) => a + l[i]!, 0));
    const x = leastSquares([[s[0]!, s[1]!], [s[1]!, s[2]!]], [s[3]!, s[4]!]);
    return x && s[2]! > 0 && x[0]! > 0.3 && x[0]! < 3 ? { wide: x[0]!, lean: x[1]!, tall: s[5]! / s[2]! } : null;
  };

  let last: number[][] = [];
  for (let round = 0; round < ROUNDS; round++) {
    samples.forEach((s, i) => {
      // Welche Form gemeint ist, klärt sich früh; danach wird nur noch gerückt.
      const tries = round < 5 ? s.forms.map((_, f) => f) : [letters[i]!.form];
      let best: (typeof letters)[number] | null = null;
      for (const f of tries) {
        const m = match(own[i]!, forms[i]![f]!, shape);
        if (!best || m.off < best.off) best = { form: f, ...m };
      }
      letters[i] = best!;
    });
    last = sums();
    const next = solve(last);
    if (!next) break;
    const moved = Math.abs(next.wide - shape.wide) + Math.abs(next.lean - shape.lean) + Math.abs(next.tall - shape.tall);
    shape = next;
    if (round > 5 && moved < 2e-4) break;
  }
  const r = rngAt(samples.length, 77);
  const byChar = new Map<string, number[][]>();
  last.forEach((sum, i) => {
    const { char } = samples[i]!;
    (byChar.get(char) ?? byChar.set(char, []).get(char)!).push(sum);
  });
  const groups = [...byChar.values()];
  const draws = Array.from({ length: 200 }, () => solve(groups.flatMap(() => groups[Math.floor(r() * groups.length)]!)) ?? shape);
  return { shape, letters: letters.map(({ form, x, y, off }) => ({ form, x, y, off })), draws };
}
