import { flattenCubics } from '../centerline/bezier.ts';
import { bbox, clamp, dist, mapStrokes, resample, strokeLength } from '../geometry.ts';
import type { Glyph, Point, Stroke } from '../types.ts';
import { autoAdvance } from './build.ts';
import { type FontFace, LSB, makeFace } from './face.ts';
import { median, slantOf } from './style.ts';

/** Schriften, die für Fehlendes in Frage kommen: nur solche aus einfachen Linien, keine gotischen oder fetten. */
export const HELPER_FONTS = ['EMSFelix', 'EMSReadability', 'EMSReadabilityItalic', 'EMSNixish', 'EMSNixishItalic', 'EMSElfin', 'EMSAllure', 'EMSOsmotron', 'EMSTech', 'HersheySans1', 'HersheyScript1'] as const;

/** Großbuchstaben, die geschrieben wie die kleinen aussehen. */
const SAME_SHAPE = 'COSUVWXZ';
/** Entsteht aus eigenen Zeichen, sobald das Minimum da ist; selbst zu schreiben bringt weniger als bei Geliehenem. */
export const isDerivable = (key: string): boolean => SAME_SHAPE.includes(key) || 'äöüÖÜ:;\'"'.includes(key);
const SINGLE = /^[^\s\p{M}]$/u;
const UPPER = /^\p{Lu}$/u;
const LOWER = /^\p{Ll}$/u;

/** Was sich an einer Handschrift messen lässt; `metrics` der Schrift sind nur die Linien der Vorlage. */
interface Hand {
  x: number;
  cap: number;
  asc: number;
  desc: number;
  /** Grad, positiv nach rechts. */
  slant: number;
}

const strokesOf = (f: FontFace, key: string): readonly Stroke[] | undefined => f.glyphs.get(key)?.[0]?.strokes;

function measure(f: FontFace): Hand {
  const level = (keys: string, edge: 'minY' | 'maxY'): number | null => {
    const v = [...keys].flatMap((k) => f.glyphs.get(k) ?? []).flatMap((g) => bbox(g.strokes)?.[edge] ?? []);
    return v.length ? median(v) : null;
  };
  const x = Math.max(80, level('acemnorsuvwxz', 'maxY') ?? f.metrics.xHeight);
  const asc = Math.max(x * 1.15, level('bdhklf', 'maxY') ?? x * 1.5);
  return {
    x,
    asc,
    cap: Math.max(x * 1.1, level('ABDEFGHIKLMNPRSTUVWXYZ', 'maxY') ?? asc * 0.9),
    desc: Math.min(-x * 0.2, level('gjpqy', 'minY') ?? -x * 0.5),
    slant: slantOf([...f.glyphs].filter(([k]) => LOWER.test(k) || UPPER.test(k)).flatMap(([, v]) => v[0]!.strokes)) ?? 0,
  };
}

const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

/** Bringt einen Buchstaben einer fremden Schrift auf Größe und Neigung der eigenen. */
function adapter(from: Hand, to: Hand, upper: boolean, width = 1): (p: Point) => Point {
  const top: [number, number][] = upper ? [[from.cap, to.cap]] : [[from.x, to.x], [from.asc, to.asc]];
  const stops: [number, number][] = [[from.desc, to.desc], [0, 0], ...top];
  const kx = (upper ? to.cap / from.cap : to.x / from.x) * width;
  return ([x, y]) => {
    let i = 1;
    while (i < stops.length - 1 && y > stops[i]![0]) i++;
    const [[a, b], [c, d]] = [stops[i - 1]!, stops[i]!];
    const ny = b + ((y - a) / (c - a)) * (d - b);
    return [(x - y * tan(from.slant)) * kx + ny * tan(to.slant), ny];
  };
}

const centred = (s: readonly Stroke[]): Point[] => {
  const pts = s.flatMap((q) => resample(q, 0.08));
  const b = bbox([pts])!;
  return pts.map(([x, y]) => [x - (b.minX + b.maxX) / 2, y]);
};
const nearest = (p: Point, set: readonly Point[]): number => set.reduce((m, q) => Math.min(m, dist(p, q)), Infinity);

/** Mittlerer Abstand der gemeinsamen Buchstaben ohne Größe und Neigung, in x-Höhen. */
function difference(own: FontFace, hand: Hand, other: FontFace): number {
  const theirs = measure(other);
  const flat = { x: 1, cap: 1.45, asc: 1.5, desc: -0.5, slant: 0 };
  const scores = [...own.glyphs.keys()].flatMap((key) => {
    if (!LOWER.test(key) && !UPPER.test(key)) return [];
    const [a, b] = [strokesOf(own, key), strokesOf(other, key)];
    if (!a?.length || !b?.length) return [];
    const p = centred(mapStrokes(a, adapter(hand, flat, UPPER.test(key))));
    const q = centred(mapStrokes(b, adapter(theirs, flat, UPPER.test(key))));
    return [(p.reduce((s, v) => s + nearest(v, q), 0) / p.length + q.reduce((s, v) => s + nearest(v, p), 0) / q.length) / 2];
  });
  return scores.length ? scores.reduce((s, v) => s + v, 0) / scores.length : Infinity;
}

/** Wie viel breiter oder schmaler die eigene Hand schreibt als die andere Schrift. */
function widthRatio(own: FontFace, hand: Hand, other: FontFace, theirs: Hand): number {
  const width = (s: readonly Stroke[]): number => {
    const b = bbox(s)!;
    return b.maxX - b.minX;
  };
  const ratios = [...own.glyphs.keys()].flatMap((key) => {
    const [a, b] = [strokesOf(own, key), strokesOf(other, key)];
    if (!LOWER.test(key) || !a?.length || !b?.length) return [];
    const upright = { ...hand, slant: 0 };
    const w = width(mapStrokes(b, adapter(theirs, upright, false)));
    return w > hand.x * 0.3 ? [width(mapStrokes(a, adapter(hand, upright, false))) / w] : [];
  });
  return ratios.length ? clamp(median(ratios), 0.7, 1.3) : 1;
}

/** Eingebaute Schriften sind grobe Vielecke; neben echter Tinte fiele das auf. Ecken über 55° bleiben. */
function round(s: Stroke): Stroke {
  if (s.length < 3) return s;
  const tangent = s.map((p, i): Point | null => {
    const a = s[i - 1];
    const b = s[i + 1];
    if (!a || !b) return null;
    const turn = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]);
    if (Math.cos(turn) < 0.57) return null;
    const l = dist(a, b) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  return flattenCubics(
    s.slice(1).map((b, i) => {
      const a = s[i]!;
      const third = dist(a, b) / 3;
      const [u, v] = [tangent[i], tangent[i + 1]];
      return [a, u ? [a[0] + u[0] * third, a[1] + u[1] * third] : a, v ? [b[0] - v[0] * third, b[1] - v[1] * third] : b, b];
    }),
    1,
  );
}

function toGlyph(key: string, strokes: readonly Stroke[], source: 'derived' | 'borrowed'): Glyph {
  const left = LSB - bbox(strokes)!.minX;
  const moved = mapStrokes(strokes, ([x, y]) => [x + left, y]);
  return { id: `${key}#${source}`, advance: autoAdvance(moved), strokes: moved, source, position: 'any' };
}

const shift = (s: readonly Stroke[], dx: number, dy: number): Stroke[] => mapStrokes(s, ([x, y]) => [x + dx, y + dy]);

/** Baut Zeichen aus eigenen: Umlaute und Akzente, Satzzeichen, formgleiche Großbuchstaben. */
function derive(key: string, get: (key: string) => readonly Stroke[] | undefined, hand: Hand): Stroke[] | null {
  if (SAME_SHAPE.includes(key)) {
    const low = get(key.toLowerCase());
    const b = low && bbox(low);
    if (!low || !b || b.maxY - b.minY < 1) return null;
    // Der Fuß bleibt, wo er ist: Manche schreiben das kleine o über der Linie.
    const foot = Math.min(b.minY, hand.x * 0.1);
    const k = (hand.cap - foot) / (b.maxY - b.minY);
    // Große Buchstaben sind im Verhältnis zur Höhe etwas schmaler.
    return mapStrokes(low, ([x, y]) => {
      const ny = foot + (y - b.minY) * k;
      return [(x - y * tan(hand.slant)) * k * 0.94 + ny * tan(hand.slant), ny];
    });
  }
  const stacked = (low: string, high: string, y: number): Stroke[] | null => {
    const [a, b] = [get(low), get(high)];
    const [p, q] = [a && bbox(a), b && bbox(b)];
    if (!a || !b || !p || !q) return null;
    const dy = y - (q.minY + q.maxY) / 2;
    return [...shift(b, (p.minX + p.maxX) / 2 - (q.minX + q.maxX) / 2 + y * tan(hand.slant), dy), ...a];
  };
  const inRow = (part: string, times: number, high: boolean): Stroke[] | null => {
    const a = get(part);
    const b = a && bbox(a);
    if (!a || !b) return null;
    const lift = high ? hand.cap - b.maxY : 0;
    return Array.from({ length: times }, (_, i) => shift(a, i * (b.maxX - b.minX + hand.x * 0.2) + lift * tan(hand.slant), lift)).flat();
  };
  switch (key) {
    case ':':
      return stacked('.', '.', hand.x * 0.72);
    case ';':
      return stacked(',', '.', hand.x * 0.72);
    case "'":
    case '’':
      return inRow(',', 1, true);
    case '"':
    case '“':
    case '”':
      return inRow(',', 2, true);
    case '„':
      return inRow(',', 2, false);
    case '‚':
      return inRow(',', 1, false);
    case '…':
      return inRow('.', 3, false);
  }
  const [base, mark, more] = [...key.normalize('NFD')];
  if (!mark || more !== undefined) return null;
  let body = get(base!);
  if (!body?.length) return null;
  // Der Punkt auf dem i macht dem Akzent Platz.
  if (base === 'i' || base === 'j') body = body.filter((s) => bbox([s])!.minY < hand.x * 0.9);
  const accent = body.length ? accentFor(mark, body, get, hand) : null;
  return accent && [...body, ...accent];
}

function accentFor(mark: string, body: readonly Stroke[], get: (key: string) => readonly Stroke[] | undefined, hand: Hand): Stroke[] | null {
  const box = bbox(body)!;
  const w = hand.x;
  const middle = (box.minX + box.maxX) / 2 - ((box.minY + box.maxY) / 2) * tan(hand.slant);
  const at = (dx: number, y: number): Point => [middle + dx * w + y * tan(hand.slant), y];
  // Abstand wie beim eigenen i-Punkt.
  const dots = (get('i') ?? []).filter((s) => bbox([s])!.minY > hand.x * 0.95);
  const dotBox = bbox(dots);
  const gap = clamp(dotBox ? (dotBox.minY + dotBox.maxY) / 2 - hand.x : w * 0.35, w * 0.22, w * 0.6);
  const y = box.maxY + gap;
  const arc = (from: Point, over: Point, to: Point): Stroke => flattenCubics([[from, from.map((v, i) => v + (over[i]! - v) * 0.67) as Point, to.map((v, i) => v + (over[i]! - v) * 0.67) as Point, to]], 1);
  switch (mark) {
    case '\u0308': {
      const own = dots.length && strokeLength(dots[0]!) < w * 0.5 ? dots[0]! : get('.')?.[0];
      const b = own && bbox([own]);
      const spread = clamp((box.maxX - box.minX) / w / 4, 0.14, 0.24);
      // Zwei Punkte aus einer Hand liegen nie ganz auf einer Höhe.
      return [-1, 1].flatMap((side) => {
        const [cx, cy] = at(side * spread, y + side * w * 0.025);
        return b ? shift([own], cx - (b.minX + b.maxX) / 2, cy - (b.minY + b.maxY) / 2) : [[[cx - 4, cy], [cx + 4, cy]] satisfies Stroke];
      });
    }
    case '\u0301':
      return [[at(0.16, y + w * 0.1), at(-0.06, y - w * 0.08)]];
    case '\u0300':
      return [[at(-0.16, y + w * 0.1), at(0.06, y - w * 0.08)]];
    case '\u0302':
      return [[at(-0.18, y - w * 0.07), at(0, y + w * 0.1), at(0.18, y - w * 0.07)]];
    case '\u0303':
      return [[...arc(at(-0.22, y - w * 0.05), at(-0.1, y + w * 0.16), at(0, y)), ...arc(at(0, y), at(0.1, y - w * 0.16), at(0.22, y + w * 0.05)).slice(1)]];
    case '\u030a':
      return [Array.from({ length: 17 }, (_, i) => at(Math.sin((i * Math.PI) / 8) * 0.12, y + Math.cos((i * Math.PI) / 8) * w * 0.12))];
    case '\u0327':
      return [arc(at(0, box.minY), at(0.24, box.minY - w * 0.14), at(-0.08, box.minY - w * 0.26))];
    default:
      return null;
  }
}

/**
 * Macht eine unvollständige Handschrift benutzbar: Fehlendes entsteht aus eigenen Zeichen, der Rest kommt aus der
 * ähnlichsten eingebauten Schrift. Erfasstes bleibt unberührt; `source` der Glyphe verrät, was ergänzt ist.
 */
export function completeFace(own: FontFace, helpers: readonly FontFace[]): FontFace {
  if (!own.glyphs.size) return own;
  const hand = measure(own);
  const glyphs = new Map(own.glyphs);
  const get = (key: string): readonly Stroke[] | undefined => glyphs.get(key)?.[0]?.strokes;
  const ranked = helpers.map((face): { face: FontFace; hand: Hand; score: number; width?: number } => ({ face, hand: measure(face), score: difference(own, hand, face) })).sort((a, b) => a.score - b.score);
  const add = (key: string, strokes: readonly Stroke[] | null, source: 'derived' | 'borrowed'): void => {
    if (strokes?.length) glyphs.set(key, [toGlyph(key, strokes, source)]);
  };
  const missing = new Set([...SAME_SHAPE, ...'äöüÄÖÜéèêáàâçñåÉÈÀÇÑÅ:;„“”‚’…', ...ranked.flatMap((r) => [...r.face.glyphs.keys()])].filter((k) => SINGLE.test(k) && !own.glyphs.has(k)));
  for (const key of missing) add(key, derive(key, get, hand), 'derived');
  for (const key of missing) {
    if (glyphs.has(key)) continue;
    const from = ranked.find((r) => strokesOf(r.face, key)?.length);
    if (!from) continue;
    from.width ??= widthRatio(own, hand, from.face, from.hand);
    // Ziffern schreibt kaum jemand so hoch wie Großbuchstaben.
    const size = /\d/.test(key) ? { ...hand, cap: hand.cap * 0.94 } : hand;
    add(key, mapStrokes(strokesOf(from.face, key)!.map(round), adapter(from.hand, size, !LOWER.test(key), from.width)), 'borrowed');
  }
  // Ä, Ö und Ü auf geliehenen Buchstaben.
  for (const key of missing) if (!glyphs.has(key)) add(key, derive(key, get, hand), 'borrowed');
  return makeFace({ ...own, glyphs });
}

export const isSupplement = (g: Glyph): boolean => g.source === 'derived' || g.source === 'borrowed';

/** Was eine Übersicht als „ergänzt“ zeigt. */
export const supplements = (face: FontFace): { key: string; source: 'derived' | 'borrowed' }[] =>
  [...face.glyphs].flatMap(([key, [g]]) => (g?.source === 'derived' || g?.source === 'borrowed' ? [{ key, source: g.source }] : []));
