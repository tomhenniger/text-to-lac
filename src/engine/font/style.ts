import { type Box, bbox, clamp, dist, resample, strokeLength } from '../geometry.ts';
import type { HandFont, Point, Stroke, StyleProfile } from '../types.ts';
import { DEFAULT_STYLE } from './face.ts';

/** Ein geschriebener Satz in Font-Einheiten, Grundlinie bei y = 0, y nach oben. */
export interface StyleSample {
  text: string;
  strokes: Stroke[];
}

export const median = (v: readonly number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : 0;
};
/** Streuung aus dem mittleren Abstand zum Median: ein verrutschtes Wort verzieht sie nicht. */
const spreadOf = (v: readonly number[]): number => {
  const m = median(v);
  return median(v.map((x) => Math.abs(x - m))) * 1.48;
};

interface Word {
  text: string;
  strokes: Stroke[];
  box: Box;
}

/** Trennt den Satz an den größten Lücken; wie viele es sein müssen, sagt der Text. */
function splitWords(s: StyleSample): Word[] | null {
  const texts = s.text.trim().split(/\s+/);
  const items = s.strokes
    .filter((x) => x.length > 1)
    .map((stroke) => ({ stroke, box: bbox([stroke])! }))
    .sort((a, b) => a.box.minX - b.box.minX);
  const gaps: { at: number; size: number }[] = [];
  let right = -Infinity;
  items.forEach((it, i) => {
    if (i) gaps.push({ at: i, size: it.box.minX - right });
    right = Math.max(right, it.box.maxX);
  });
  if (gaps.length < texts.length - 1) return null;
  const cuts = gaps
    .sort((a, b) => b.size - a.size)
    .slice(0, texts.length - 1)
    .map((g) => g.at)
    .sort((a, b) => a - b);
  return texts.map((text, i) => {
    const strokes = items.slice(cuts[i - 1] ?? 0, cuts[i] ?? items.length).map((x) => x.stroke);
    return { text, strokes, box: bbox(strokes)! };
  });
}

/** Mittlere Neigung der senkrechten Züge in Grad, positiv nach rechts. */
export function slantOf(strokes: readonly Stroke[]): number | null {
  const parts: { a: number; l: number }[] = [];
  for (const s of strokes) {
    const p = resample(s, 40);
    for (let i = 1; i < p.length; i++) {
      const dx = p[i]![0] - p[i - 1]![0];
      const dy = p[i]![1] - p[i - 1]![1];
      const l = Math.hypot(dx, dy);
      if (l < 15) continue;
      const a = (Math.atan2(dy < 0 ? -dx : dx, Math.abs(dy)) * 180) / Math.PI;
      if (Math.abs(a) < 48) parts.push({ a, l });
    }
  }
  const total = parts.reduce((s, x) => s + x.l, 0);
  if (total < 1500) return null;
  parts.sort((x, y) => x.a - y.a);
  let sum = 0;
  return parts.find((x) => (sum += x.l) >= total / 2)!.a;
}

/** Tiefste Stellen der Züge: bei den meisten Buchstaben die Grundlinie. */
function feet(w: Word): Point[] {
  return w.strokes.flatMap((s) => {
    const p = resample(s, 20);
    return p.filter((q, i) => q[1] <= (p[i - 1]?.[1] ?? Infinity) && q[1] < (p[i + 1]?.[1] ?? Infinity));
  });
}

/** Wie viele zusammenhängende Tintenstücke ein Wort hat, ohne i-Punkte und Umlautstriche. */
function pieces(strokes: readonly Stroke[]): number {
  const real = strokes.filter((s) => strokeLength(s) > 120).map((s) => resample(s, 12));
  const parent = real.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : root(parent[i]!));
  for (let i = 0; i < real.length; i++)
    for (let j = i + 1; j < real.length; j++) if (root(i) !== root(j) && real[i]!.some((p) => real[j]!.some((q) => dist(p, q) < 28))) parent[root(i)] = root(j);
  return real.filter((_, i) => root(i) === i).length;
}

/** Misst, wie jemand wirklich schreibt; null, wenn die Sätze dafür nicht reichen. */
export function measureStyle(samples: readonly StyleSample[], font: HandFont): StyleProfile | null {
  const forms = new Map(font.glyphs.map((g) => [g.key, g.variants]));
  const wordGaps: number[] = [];
  const letterGaps: number[] = [];
  const sizes: number[] = [];
  const offsets: number[] = [];
  const slopes: number[] = [];
  const joined: number[] = [];
  for (const s of samples) {
    const words = splitWords(s);
    if (!words || words.some((w) => !w.strokes.length)) continue;
    const base: Point[] = [];
    words.forEach((w, i) => {
      if (i) wordGaps.push(w.box.minX - words[i - 1]!.box.maxX);
      const letters = [...w.text.replace(/[^\p{L}\p{N}]+$/u, '')];
      const known = letters.map((c) => forms.get(c));
      if (letters.length > 1) {
        joined.push(1 - clamp((pieces(w.strokes) - 1) / (letters.length - 1), 0, 1));
        if (known.every((v) => v !== undefined)) {
          const mean = (f: (g: { advance: number; strokes: Stroke[] }) => number): number => known.reduce((sum, v) => sum + v!.reduce((a, g) => a + f(g), 0) / v!.length, 0);
          const ink = mean((g) => g.strokes.reduce((a, x) => a + strokeLength(x), 0));
          const size = w.strokes.reduce((a, x) => a + strokeLength(x), 0) / ink;
          if (size > 0.4 && size < 2) {
            sizes.push(size);
            letterGaps.push(((w.box.maxX - w.box.minX) / size - (mean((g) => g.advance) - 55)) / (letters.length - 1));
          }
        }
      }
      const low = feet(w).filter((p) => p[1] > -130 && p[1] < 180);
      if (low.length) base.push([(w.box.minX + w.box.maxX) / 2, median(low.map((p) => p[1]))]);
    });
    if (base.length > 2) {
      const mx = base.reduce((a, p) => a + p[0], 0) / base.length;
      const my = base.reduce((a, p) => a + p[1], 0) / base.length;
      const slope = base.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / base.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
      slopes.push(Math.abs(slope) * 1000);
      offsets.push(...base.map((p) => p[1] - my - slope * (p[0] - mx)));
    }
  }
  if (wordGaps.length < 2) return null;
  const size = sizes.length ? median(sizes) : 1;
  const own = slantOf(samples.flatMap((s) => s.strokes));
  const drawn = slantOf(font.glyphs.filter((g) => /^\p{L}$/u.test(g.key)).flatMap((g) => g.variants[0]!.strokes));
  const r = (v: number, d = 1): number => Math.round(v * 10 ** d) / 10 ** d;
  return {
    measured: true,
    slantDeg: r(own !== null && drawn !== null ? clamp(own - drawn, -20, 20) : 0),
    sizeJitter: r(sizes.length > 3 ? clamp(spreadOf(sizes) / size, 0.01, 0.12) : DEFAULT_STYLE.sizeJitter, 3),
    baselineJitter: r(offsets.length > 3 ? clamp(spreadOf(offsets) * 1.3, 4, 90) : DEFAULT_STYLE.baselineJitter),
    baselineDrift: r(slopes.length ? clamp(median(slopes), 0, 40) : DEFAULT_STYLE.baselineDrift),
    letterSpacing: r(letterGaps.length > 3 ? clamp(median(letterGaps), -120, 200) : 0),
    spacingJitter: r(letterGaps.length > 3 ? clamp(spreadOf(letterGaps), 5, 80) : DEFAULT_STYLE.spacingJitter),
    // 55 Einheiten Rand um die Tinte zählen beim Schreiben schon zum Vorschub.
    wordSpacing: r(clamp((median(wordGaps) / size - 55) / font.spaceWidth, 0.4, 3), 2),
    connect: r(joined.length ? median(joined) : 0, 2),
  };
}
