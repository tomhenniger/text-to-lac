import { bbox, resample, simplify } from '../geometry.ts';
import type { Glyph, GlyphEntry, GlyphPosition, HandFont, Lang, Point, Stroke, StyleProfile } from '../types.ts';
import { slantOf } from './frame.ts';
import { strokesOf } from './pieces.ts';
import { apart, DIM, dotsOf, splat, type Template, template } from './shape.ts';
import type { AlignedLetter, AlignResult, PenStroke } from './types.ts';

/** Buchstabenfolgen, die als eigene Glyphe lohnen, wenn sie in einem Zug geschrieben sind. */
export const LIGATURES: Readonly<Record<Lang, readonly string[]>> = {
  de: ['sch', 'ch', 'ck', 'ei', 'ie', 'en', 'er', 'st', 'tt', 'll', 'ff', 'ss', 'nn', 'mm', 'te', 'an', 'un'],
  en: ['ing', 'th', 'he', 'er', 'an', 'in', 'on', 'ou', 'll', 'ee', 'oo', 'ss', 'tt', 'ff', 'st', 'ch', 'sh'],
};
/** Ganze Wörter; das Schreiben setzt sie nur an Wortgrenzen ein. */
export const WHOLE_WORDS: Readonly<Record<Lang, readonly string[]>> = {
  de: ['und', 'der', 'die', 'das', 'ist', 'ein', 'wir', 'mit', 'es', 'für', 'auf'],
  en: ['the', 'and', 'of', 'to', 'in', 'is', 'was', 'you', 'for', 'we', 'our'],
};

/** Abstand eines Buchstabenpaars in Font-Einheiten, zusätzlich zu Vorbreiten und `style.letterSpacing`. */
export interface PairSpacing {
  left: string;
  right: string;
  gap: number;
  count: number;
}
export interface Harvest {
  font: HandFont;
  pairs: PairSpacing[];
  /** Neue Varianten je Schlüssel. */
  added: { key: string; count: number }[];
  /** Zeichen des Texts ohne einen einzigen sicheren Treffer. */
  without: string[];
}
export interface HarvestOptions {
  lang: Lang;
  source: 'screen' | 'paper';
  /** Vorsatz der Varianten-Kennungen, eindeutig je Textprobe. */
  id: string;
  /** ISO-Zeit für `updatedAt`. */
  now: string;
  /** Höchstzahl je Zeichen und Lage. */
  perPosition?: number;
}

const SIDE = 45;
const median = (v: readonly number[]): number => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;
/** Streuung aus dem mittleren Abstand, unempfindlich gegen Ausreißer; entspricht der Standardabweichung. */
const spreadOf = (v: readonly number[]): number => {
  const m = median(v);
  return 1.4826 * median(v.map((x) => Math.abs(x - m)));
};
const isLetter = (c: string): boolean => /\p{L}/u.test(c);

interface Taken {
  char: string;
  position: GlyphPosition;
  confidence: number;
  /** Font-Einheiten, y nach oben, x noch in der Zeile. */
  strokes: Stroke[];
  x0: number;
  x1: number;
  top: number;
  bottom: number;
}

/** Übernimmt sichere und bestätigte Treffer in die Schrift und misst Abstände und Stil. `base` bleibt unverändert. */
export function harvest(result: AlignResult, input: readonly PenStroke[], base: HandFont, opts: HarvestOptions): Harvest {
  const unit = base.metrics.xHeight / result.xHeight;
  const own = base.glyphs.filter((g) => [...g.key].length === 1).flatMap((g) => g.variants);
  // Alle Glyphen behalten die Neigung der Grundschrift, der Unterschied steht im Stil; sonst zählte er doppelt.
  const baseSlant = own.length ? slantOf(own.flatMap((g) => g.strokes.map((s) => s.map(([x, y]): Point => [x, -y]))), 40) : Math.tan((result.slantDeg * Math.PI) / 180);
  const shear = Math.tan((result.slantDeg * Math.PI) / 180) - baseSlant;

  const take = (l: AlignedLetter, line: number): Taken | null => {
    if (!l.pieces.length || line < 0) return null;
    const { y, slope } = result.lines[line]!;
    const strokes = strokesOf(l.pieces, input).map((s) =>
      s.map(([px, py]): Point => {
        const v = (y + slope * px - py) * unit;
        return [px * unit - v * shear, v];
      }),
    );
    const b = bbox(strokes);
    return b && { char: l.char, position: l.position, confidence: l.confidence, strokes, x0: b.minX, x1: b.maxX, top: b.maxY, bottom: b.minY };
  };
  const good = (l: AlignedLetter): boolean => l.status === 'sure' || l.status === 'confirmed';
  // Gemessen wird an allem halbwegs Sicheren: Sicher sind vor allem abgesetzte Buchstaben, das verzerrte die Abstände.
  const seen = result.words.map((w) => w.letters.map((l) => (good(l) || (l.status === 'check' && l.confidence > 0.6) ? take(l, lineOf(result, l, input)) : null)));
  const lines = seen.map((w, j) => w.map((t, i) => (good(result.words[j]!.letters[i]!) ? t : null)));

  // Vor- und Nachbreite wie in der Grundschrift, damit alte und neue Glyphen gleich laufen.
  const bearing = new Map<string, { left: number; right: number }>();
  for (const { key, variants } of base.glyphs) {
    const v = variants.flatMap((g) => {
      const b = bbox(g.strokes);
      return b ? [{ left: b.minX, right: g.advance - b.maxX }] : [];
    });
    if (v.length) bearing.set(key, { left: median(v.map((x) => x.left)), right: median(v.map((x) => x.right)) });
  }
  const all = [...bearing.values()];
  const usual = all.length ? { left: median(all.map((b) => b.left)), right: median(all.map((b) => b.right)) } : { left: SIDE, right: SIDE };
  const side = (c: string): { left: number; right: number } => bearing.get(c) ?? usual;

  const gaps: { left: string; right: string; gap: number }[] = [];
  const spaces: number[] = [];
  let pairs = 0;
  let joins = 0;
  const pool = new Map<string, Taken[]>();
  const put = (key: string, t: Taken): void => void (pool.get(key) ?? pool.set(key, []).get(key)!).push(t);
  result.words.forEach((w, j) => {
    const line = lines[j]!;
    for (const t of line) if (t) put(t.char, t);
    seen[j]!.forEach((t, i) => {
      const n = seen[j]![i + 1];
      if (!t || !n || n.x0 < t.x0) return;
      gaps.push({ left: t.char, right: n.char, gap: n.x0 - t.x1 - side(t.char).right - side(n.char).left });
    });
    w.letters.forEach((l, i) => {
      const n = w.letters[i + 1];
      if (!n?.pieces.length || !l.pieces.length || !isLetter(l.char) || !isLetter(n.char)) return;
      pairs++;
      if (l.joined) joins++;
    });
    const [a, b] = [seen[j]!.at(-1), seen[j + 1]?.[0]];
    if (a && b && w.line === result.words[j + 1]!.line && b.x0 > a.x1) spaces.push(b.x0 - a.x1 - side(a.char).right - side(b.char).left);
    // Zusammenhängend geschriebene Folgen und ganze Wörter.
    const text = w.letters.map((l) => l.char).join('');
    const bare = text.replace(/[^\p{L}]+$/u, '');
    const group = (key: string, at: number, position: GlyphPosition): void => {
      const n = [...key].length;
      const part = line.slice(at, at + n);
      if (part.some((t) => !t) || !w.letters.slice(at, at + n - 1).every((l) => l.joined)) return;
      const ts = part as Taken[];
      put(key, {
        char: key,
        position,
        confidence: Math.min(...ts.map((t) => t.confidence)),
        strokes: rejoin(ts.flatMap((t) => t.strokes)),
        x0: Math.min(...ts.map((t) => t.x0)),
        x1: Math.max(...ts.map((t) => t.x1)),
        top: Math.max(...ts.map((t) => t.top)),
        bottom: Math.min(...ts.map((t) => t.bottom)),
      });
    };
    if (WHOLE_WORDS[opts.lang].includes(bare)) group(bare, 0, 'any');
    const chars = w.letters.map((l) => l.char);
    for (const key of LIGATURES[opts.lang]) {
      const n = key.length;
      for (let i = 0; i + n <= chars.length; i++) {
        if (chars.slice(i, i + n).join('') !== key) continue;
        const last = w.letters[i + n - 1]!.position;
        const first = w.letters[i]!.position;
        group(key, i, first === 'initial' ? (last === 'final' ? 'any' : 'initial') : last === 'final' ? 'final' : 'medial');
      }
    }
  });

  const letterSpacing = median(gaps.map((g) => g.gap));
  const byPair = new Map<string, number[]>();
  for (const g of gaps) {
    const k = g.left + g.right;
    (byPair.get(k) ?? byPair.set(k, []).get(k)!).push(g.gap - letterSpacing);
  }

  const entries = new Map<string, GlyphEntry>(base.glyphs.map((g) => [g.key, { key: g.key, variants: [...g.variants] }]));
  const added: Harvest['added'] = [];
  for (const [key, list] of pool) {
    const chosen = choose(list, [...key].length > 1 ? 2 : (opts.perPosition ?? 3));
    if (!chosen.length) continue;
    const { left, right } = [...key].length > 1 ? { left: side([...key][0]!).left, right: side([...key].at(-1)!).right } : side(key);
    const e = entries.get(key) ?? { key, variants: [] };
    chosen.forEach((t, i) =>
      e.variants.push({
        id: `${opts.id}-${key}-${i}`,
        advance: round(t.x1 - t.x0 + left + right),
        strokes: t.strokes.map((s) => simplify(s.map(([x, y]): Point => [round(x - t.x0 + left), round(y)]), 1.5)).filter((s) => s.length > 1),
        source: opts.source,
        position: t.position,
        confidence: round(t.confidence * 100) / 100,
      } satisfies Glyph),
    );
    entries.set(key, e);
    added.push({ key, count: chosen.length });
  }

  const sizes: number[] = [];
  const feet: number[] = [];
  for (const [key, list] of pool) {
    if ([...key].length > 1 || list.length < 3 || !isLetter(key)) continue;
    const h = median(list.map((t) => t.top - t.bottom));
    const f = median(list.map((t) => t.bottom));
    for (const t of list) {
      sizes.push((t.top - t.bottom) / h - 1);
      feet.push(t.bottom - f);
    }
  }
  const slopes = result.lines.map((l) => l.slope);
  const level = median(slopes);
  const measured = gaps.length >= 30;
  const style: StyleProfile = measured
    ? {
        measured,
        slantDeg: round((Math.atan(shear + baseSlant) - Math.atan(baseSlant)) * 57.29578 * 10) / 10,
        sizeJitter: Math.round(spreadOf(sizes) * 1000) / 1000,
        baselineJitter: round(spreadOf(feet)),
        baselineDrift: round(Math.max(0, ...slopes.map((s) => Math.abs(s - level))) * 1000),
        letterSpacing: round(letterSpacing),
        spacingJitter: round(spreadOf([...byPair.values()].filter((v) => v.length > 1).flatMap((v) => v.map((x) => x - median(v))))),
        wordSpacing: Math.round(Math.max(0.3, (median(spaces) || base.spaceWidth) / base.spaceWidth) * 100) / 100,
        connect: pairs ? Math.round((joins / pairs) * 100) / 100 : 0,
      }
    : base.style;

  const chars = new Set(result.words.flatMap((w) => w.letters.map((l) => l.char)));
  return {
    font: { ...base, updatedAt: opts.now, glyphs: [...entries.values()], style },
    pairs: [...byPair].flatMap(([k, v]) => {
      const [left, right] = [...k];
      return v.length > 1 ? [{ left: left!, right: right!, gap: round(median(v)), count: v.length }] : [];
    }),
    added,
    without: [...chars].filter((c) => !pool.has(c)),
  };
}

const round = (v: number): number => Math.round(v * 10) / 10;

/** Bei Wörtern über das Zeilenende steht nicht jeder Buchstabe in der Zeile des Worts. */
function lineOf(result: AlignResult, l: AlignedLetter, input: readonly PenStroke[]): number {
  const s = strokesOf(l.pieces, input);
  const b = bbox(s);
  if (!b) return -1;
  const x = (b.minX + b.maxX) / 2;
  let best = -1;
  let d = Infinity;
  result.lines.forEach((line, i) => {
    const v = Math.abs(line.y + line.slope * x - result.xHeight / 2 - (b.minY + b.maxY) / 2);
    if (v < d) {
      d = v;
      best = i;
    }
  });
  return best;
}

/** Fügt Teile desselben Strichs an den Schnittstellen wieder zusammen. */
function rejoin(strokes: Stroke[]): Stroke[] {
  const out = strokes.map((s) => [...s]);
  const near = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
  for (let i = 0; i < out.length; i++)
    for (let k = 0; k < out.length; k++) {
      if (i === k || !out[i]!.length || !out[k]!.length || !near(out[i]!.at(-1)!, out[k]![0]!)) continue;
      out[i]!.push(...out[k]!.slice(1));
      out[k] = [];
      k = -1;
    }
  return out.filter((s) => s.length > 1);
}

/** Je Lage zuerst die typischste Form, dann die davon verschiedensten; Ausreißer bleiben draußen. */
function choose(list: readonly Taken[], per: number): Taken[] {
  const byPosition = new Map<GlyphPosition, Taken[]>();
  for (const t of list) (byPosition.get(t.position) ?? byPosition.set(t.position, []).get(t.position)!).push(t);
  const forms = new Map(list.map((t) => [t, formOf(t)]));
  const d = (a: Taken, b: Taken): number => apart(forms.get(a)!, forms.get(b)!);
  const mid = [...list].slice(0, 40);
  const far = new Map(list.map((t) => [t, mid.reduce((s, o) => s + d(t, o), 0) / mid.length]));
  const limit = median([...far.values()]) * 1.35 + 0.02;
  return [...byPosition.values()].flatMap((group) => {
    const rest = group.filter((t) => list.length < 3 || far.get(t)! <= limit).sort((a, b) => far.get(a)! - a.confidence * 0.2 - far.get(b)! + b.confidence * 0.2);
    const out = rest.splice(0, 1);
    while (out.length < per && rest.length) {
      const score = rest.map((t) => Math.min(...out.map((o) => d(t, o))) - 0.5 * far.get(t)!);
      out.push(rest.splice(score.indexOf(Math.max(...score)), 1)[0]!);
    }
    return out;
  });
}

function formOf(t: Taken): Template {
  const cells = new Float32Array(DIM);
  for (const s of t.strokes) splat(cells, dotsOf(resample(s.map(([x, y]): Point => [x / 480, y / 480]), 0.08)), (t.x0 + t.x1) / 960);
  return template(cells, (t.x1 - t.x0) / 480);
}
