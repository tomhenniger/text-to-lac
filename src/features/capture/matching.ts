import { strokesOf } from '../../engine/align/pieces.ts';
import type { AlignedLetter, AlignedWord, AlignResult, PenStroke } from '../../engine/align/types.ts';
import { JOINS } from '../../engine/template/charset.ts';
import type { Lang, Point, Stroke } from '../../engine/types.ts';

const good = (l: AlignedLetter): boolean => l.status === 'sure' || l.status === 'confirmed';
export const open = (w: AlignedWord): boolean => w.line >= 0 && w.letters.some((l) => l.status === 'check');
export const goodLetters = (r: AlignResult): number => r.words.reduce((s, w) => s + w.letters.filter(good).length, 0);

/** Zeichen des Texts, für die es noch keine sichere Form gibt. */
export function lacking(r: AlignResult): string[] {
  const all = new Set(r.words.flatMap((w) => w.letters.map((l) => l.char)));
  for (const w of r.words) for (const l of w.letters) if (good(l)) all.delete(l.char);
  // Buchstaben zuerst: Am Satzanfang läse sich ein Doppelpunkt wie ein Satzzeichen.
  const rank = (c: string): number => (/\p{L}/u.test(c) ? 0 : /\p{N}/u.test(c) ? 1 : 2);
  return [...all].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'de'));
}

/**
 * Welche Wörter sich anzusehen lohnt: Für jedes Zeichen ohne sichere Form das Wort, in dem es am ehesten stimmt.
 * Unsicher sind bei verbundener Schrift oft viele Wörter; die übrigen bringen nur weitere Formen.
 */
export function worthSeeing(r: AlignResult): number[] {
  const left = new Set(lacking(r));
  const out: number[] = [];
  while (left.size) {
    let best = -1;
    let score = 0;
    r.words.forEach((w, i) => {
      if (!open(w) || out.includes(i)) return;
      const chars = new Map<string, number>();
      for (const l of w.letters) if (l.status === 'check' && left.has(l.char)) chars.set(l.char, Math.max(chars.get(l.char) ?? 0, 0.2 + l.confidence));
      const s = [...chars.values()].reduce((a, b) => a + b, 0);
      if (s > score) [best, score] = [i, s];
    });
    if (best < 0) break;
    out.push(best);
    for (const l of r.words[best]!.letters) left.delete(l.char);
  }
  return out;
}
/** Die nächsten Wörter in Textfolge: erst die lohnenden, danach, was fast schon sicher ist. */
export function nextWords(r: AlignResult, seen: ReadonlySet<number>, more: boolean, most = 10): number[] {
  const worst = (i: number): number => Math.min(...r.words[i]!.letters.filter((l) => l.status === 'check').map((l) => l.confidence));
  const first = worthSeeing(r).filter((i) => !seen.has(i));
  const rest = more ? r.words.flatMap((w, i) => (open(w) && !seen.has(i) && !first.includes(i) ? [i] : [])).sort((a, b) => worst(b) - worst(a)) : [];
  return [...first, ...rest].slice(0, most).sort((a, b) => a - b);
}

/** Die Stelle, nach der gefragt wird. `edge`: Buchstabe, nach dem die fragliche Grenze steht. */
export function doubt({ letters }: AlignedWord): { letter: number; edge: number | null } | null {
  const bad = letters.flatMap((l, i) => (l.status === 'check' ? [i] : []));
  if (!bad.length) return null;
  const letter = bad.reduce((a, b) => (letters[b]!.confidence < letters[a]!.confidence ? b : a));
  const sides = [letter - 1, letter].filter((i) => letters[i]?.edge && letters[i + 1]);
  const other = (i: number): number => letters[i === letter ? letter + 1 : letter - 1]!.confidence;
  return { letter, edge: sides.length ? sides.reduce((a, b) => (other(b) < other(a) ? b : a)) : null };
}

/** x der geneigten Grenze auf der Höhe y. */
export const crossing = ([a, b]: readonly [Point, Point], y: number): number => (a[1] === b[1] ? a[0] : a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));

/** Grenze, um dx mm verschoben, als Stelle in halber x-Höhe: Dort trifft sie die Tinte, die geteilt wird. */
export function moved(r: AlignResult, w: AlignedWord, letter: number, dx: number): Point {
  const edge = w.letters[letter]!.edge!;
  const { y, slope } = r.lines[w.line]!;
  const mid = y + slope * edge[1][0] - r.xHeight / 2;
  return [crossing(edge, mid) + dx, mid];
}

/** Verbindungen im Wort, deren Buchstaben alle sicher sind und ohne Absetzen geschrieben wurden. */
export const joinsOf = ({ letters }: AlignedWord, lang: Lang): { key: string; at: number }[] =>
  JOINS[lang].flatMap((key) =>
    letters.flatMap((_, i) => {
      const part = letters.slice(i, i + key.length);
      return part.map((l) => l.char).join('') === key && part.every(good) && part.slice(0, -1).every((l) => l.joined) ? [{ key, at: i }] : [];
    }),
  );

export const inkOf = (letters: readonly AlignedLetter[], strokes: readonly PenStroke[]): Stroke[] => strokesOf(letters.flatMap((l) => l.pieces), strokes);
