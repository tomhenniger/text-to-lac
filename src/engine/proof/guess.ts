import { strokesOf } from '../align/pieces.ts';
import type { AlignResult, PenStroke } from '../align/types.ts';
import type { FontFace } from '../font/face.ts';
import { isSupplement } from '../font/supplement.ts';
import { bbox, dist, resample, simplify, strokeLength } from '../geometry.ts';
import { leastSquares } from '../imaging/homography.ts';
import { rngAt } from '../rng.ts';
import { newTextLayer } from '../text/defaults.ts';
import { layoutText } from '../text/layout.ts';
import type { Glyph, Point, Stroke } from '../types.ts';

/** Ein von Hand geschriebenes Wort: mm, Grundlinie bei y = 0, y nach unten, Tinte beginnt bei x = 0. */
export interface RealWord {
  text: string;
  /** Versalhöhe in mm. */
  size: number;
  /** Striche je Buchstabe; aneinandergelegt ergeben sie das ganze Wort. */
  letters: Stroke[][];
}
/** Eine Runde des Ratespiels: zweimal dasselbe Wort in derselben Größe, einmal echt, einmal erzeugt. */
export interface Guess {
  text: string;
  size: number;
  cards: [Stroke[], Stroke[]];
  /** Welche Karte von Hand ist. */
  real: 0 | 1;
}

const TRUST = 0.6;

/** Gut gelesene Wörter aus einer Zuordnung, aus einer Textprobe ebenso wie vom Prüfblatt. */
export function realWords(result: AlignResult, input: readonly PenStroke[], size: number): RealWord[] {
  return result.words.flatMap((w): RealWord[] => {
    const list = w.letters.filter((l) => /\p{L}/u.test(l.char));
    if (list.length < 3 || w.line < 0 || !list.every((l) => l.pieces.length && (l.status === 'confirmed' || l.confidence >= TRUST))) return [];
    const { y, slope } = result.lines[w.line]!;
    const letters = list.map((l) => strokesOf(l.pieces, input).map((s) => s.map(([px, py]): Point => [px, py - y - slope * px])));
    const b = bbox(letters.flat());
    return b ? [{ text: list.map((l) => l.char).join(''), size, letters: letters.map((g) => g.map((s) => simplify(s.map(([px, py]): Point => [px - b.minX, py]), 0.02))) }] : [];
  });
}

const straight = (strokes: readonly Stroke[]): boolean => strokes.every((s) => dist(s[0]!, s.at(-1)!) > 0.97 * strokeLength(s));

/**
 * Ist es dieselbe Tinte, nicht nur derselbe Buchstabe? Eine übernommene Form ist bis auf Größe, Weite und Neigung Punkt
 * für Punkt gleich; zweimal Geschriebenes nie.
 */
export function sameInk(a: readonly Stroke[], b: readonly Stroke[], unit: number): boolean {
  if (a.length !== b.length) return false;
  let mapped = a;
  let off = Infinity;
  // Verzerrt verteilen sich die Stützpunkte anders; nach dem Anpassen noch einmal gleichmäßig setzen.
  for (let round = 0; round < 4 && off >= SAME * unit; round++) {
    const pairs = mapped.flatMap((s, i): [Point, Point][] => {
      const [p, q] = [resample(s, strokeLength(s) / 20 || 1), resample(b[i]!, strokeLength(b[i]!) / 20 || 1)];
      return p.slice(0, q.length).map((v, k) => [v, q[k]!]);
    });
    const [x, y] = ([0, 1] as const).map((axis) => leastSquares(pairs.map(([p]) => [p[0], p[1], 1]), pairs.map(([, q]) => q[axis])));
    if (!x || !y) return false;
    const to = ([u, v]: Point): Point => [u * x[0]! + v * x[1]! + x[2]!, u * y[0]! + v * y[1]! + y[2]!];
    off = Math.sqrt(pairs.reduce((s, [p, q]) => s + dist(to(p), q) ** 2, 0) / pairs.length);
    mapped = mapped.map((s) => s.map(to));
  }
  return off < SAME * unit;
}
/** Anteil der x-Höhe. */
const SAME = 0.006;

/**
 * Stellt Runden zusammen. Das erzeugte Wort verwendet keine Form, die aus genau diesem echten Wort stammt, und nichts
 * Ergänztes; sonst zeigten beide Karten dasselbe oder eine fremde Hand. Gleicher Startwert, gleiche Runden.
 */
export function pickGuesses(words: readonly RealWord[], face: FontFace, seed: number, rounds = 6): Guess[] {
  const r = rngAt(seed, 611);
  const pool = words.map((w) => ({ w, at: r() })).sort((a, b) => a.at - b.at);
  const seen = new Set<string>();
  const out: Guess[] = [];
  for (const { w } of pool) {
    if (out.length === rounds) break;
    const chars = [...w.text];
    if (seen.has(w.text.toLowerCase()) || chars.length < 3 || chars.length > 9) continue;
    const glyphs = others(w, chars, face);
    if (!glyphs) continue;
    const layer = newTextLayer(w.text, face, { size: w.size, seed: Math.floor(r() * 2 ** 31) });
    const made = layoutText(layer, { ...face, glyphs, longestKey: 1 }).strokes;
    const b = bbox(made);
    if (!b) continue;
    seen.add(w.text.toLowerCase());
    const fake = made.map((s) => s.map(([x, y]): Point => [x - b.minX, y - w.size]));
    const real = r() < 0.5 ? 0 : 1;
    const hand = w.letters.flat();
    out.push({ text: w.text, size: w.size, cards: real ? [fake, hand] : [hand, fake], real });
  }
  return out;
}

/** Formen je Buchstabe ohne die aus diesem Wort; null, wenn für einen keine übrig bleibt. */
function others(w: RealWord, chars: readonly string[], face: FontFace): Map<string, Glyph[]> | null {
  const out = new Map<string, Glyph[]>();
  for (const [i, char] of chars.entries()) {
    const written = w.letters[i]!;
    const from = out.get(char) ?? face.glyphs.get(char)?.filter((g) => !isSupplement(g)) ?? [];
    // Ein bloßer Strich sieht immer gleich aus, er verrät nichts.
    const left = straight(written) ? from : from.filter((g) => !sameInk(written, g.strokes, face.metrics.xHeight));
    if (!left.length) return null;
    out.set(char, left);
  }
  return out;
}
