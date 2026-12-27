import { penKey } from '../pens.ts';
import { rngAt } from '../rng.ts';
import type { Pen, PenMark, TextLayer, TextPens } from '../types.ts';

/** Zeichen, wie der Satz sie zählt. Alle Stellen im Text (`index`, `from`, `to`) meinen diese Liste. */
export const textChars = (text: string): string[] => [...text.normalize('NFC').replace(/\r\n?/g, '\n')];
/** Übersetzt eine Stelle aus einem Eingabefeld (`selectionStart`) in diese Zählung. */
export const charIndex = (text: string, utf16: number): number => textChars(text.slice(0, utf16)).length;

const isSpace = (c: string | undefined): boolean => c === undefined || /^\s$/u.test(c);
const isLetter = (c: string | undefined): boolean => c !== undefined && /^[\p{L}\p{M}\p{N}]$/u.test(c);
const same = (a: Pen | null, b: Pen | null): boolean => a === b || (!!a && !!b && penKey(a) === penKey(b));

/** Das Wort um eine Stelle, ohne Leerraum; `from` = `to`, wenn dort keins steht. */
export function wordAt(text: string, index: number): { from: number; to: number } {
  const chars = textChars(text);
  let [from, to] = [index, index];
  while (from > 0 && !isSpace(chars[from - 1])) from--;
  while (to < chars.length && !isSpace(chars[to])) to++;
  return { from, to };
}

function expand(marks: readonly PenMark[], length: number): (Pen | null)[] {
  const out = new Array<Pen | null>(length).fill(null);
  for (const m of marks) out.fill(m.pen, Math.min(m.from, length), Math.min(m.to, length));
  return out;
}
function collect(pens: readonly (Pen | null)[]): PenMark[] {
  const marks: PenMark[] = [];
  pens.forEach((pen, i) => {
    const last = marks[marks.length - 1];
    if (!pen) return;
    if (last && last.to === i && same(last.pen, pen)) last.to++;
    else marks.push({ from: i, to: i + 1, pen });
  });
  return marks;
}

type Marked = Pick<TextLayer, 'text' | 'pens' | 'glyphOverrides'>;
const withMarks = <T extends Marked>(t: T, marks: PenMark[]): T => ({ ...t, pens: marks.length || t.pens?.auto ? { marks, auto: t.pens?.auto ?? null } : undefined });

/** Gibt den Zeichen `from` bis vor `to` einen eigenen Stift; `null` nimmt ihn wieder weg. */
export function markPen<T extends Marked>(t: T, from: number, to: number, pen: Pen | null): T {
  const pens = expand(t.pens?.marks ?? [], textChars(t.text).length);
  pens.fill(pen, Math.max(0, from), Math.max(0, to));
  return withMarks(t, collect(pens));
}

/** Ein Abschnitt, in dem sich der Text geändert hat: alt [a, b), neu [p, q). */
type Hunk = [a: number, b: number, p: number, q: number];

/**
 * Neuer Text für eine Ebene. Stifte und von Hand verschobene Zeichen bleiben an ihren Wörtern. `caret` ist die
 * Schreibmarke nach der Änderung (`selectionStart`) und klärt, welches von zwei gleichen Wörtern gemeint war.
 */
export function changeText<T extends Marked>(t: T, text: string, caret?: number): T {
  const next = { ...t, text };
  const marks = t.pens?.marks ?? [];
  if (!marks.length && !t.glyphOverrides.length) return next;
  const [old, now] = [textChars(t.text), textChars(text)];
  const before = expand(marks, old.length);
  const pens = new Array<Pen | null>(now.length).fill(null);
  const moved = new Map<number, number>();
  const keep = (from: number, to: number): void => {
    pens[to] = before[from]!;
    moved.set(from, to);
  };
  const typed = caret === undefined ? null : typedAt(old, now, charIndex(text, caret));
  const hunks = wordHunks(old, now, typed ?? [0, old.length, 0, now.length], (i) => before[i] !== null);
  let [i, j] = [0, 0];
  for (const [a, b, p, q] of [...hunks, [old.length, old.length, now.length, now.length] as Hunk]) {
    while (i < a) keep(i++, j++);
    fill(old, now, before, pens, [a, b, p, q], keep);
    [i, j] = [b, q];
  }
  return { ...withMarks(next, collect(pens)), glyphOverrides: t.glyphOverrides.flatMap((o) => (moved.has(o.index) ? [{ ...o, index: moved.get(o.index)! }] : [])) };
}

/** Eine einzelne Eingabe endet an der Schreibmarke; alles dahinter stand schon da. */
function typedAt(old: readonly string[], now: readonly string[], caret: number): Hunk | null {
  const tail = now.length - caret;
  if (tail > old.length || now.slice(caret).some((c, k) => c !== old[old.length - tail + k])) return null;
  const most = Math.min(caret, old.length - tail);
  let head = 0;
  while (head < most && old[head] === now[head]) head++;
  return [head, old.length - tail, head, caret];
}

const MAX_CELLS = 4e6;
/** Vergleicht den Abschnitt Wort für Wort und behält so viel Text wie möglich, Markiertes zuerst. */
function wordHunks(old: readonly string[], now: readonly string[], [fromA, toA, fromB, toB]: Hunk, marked: (i: number) => boolean): Hunk[] {
  const a = tokens(old, fromA, toA);
  const b = tokens(now, fromB, toB);
  const equal = (x: Token, y: Token): boolean => x.text === y.text && x.length === y.length;
  let head = 0;
  while (head < a.length && head < b.length && equal(a[head]!, b[head]!)) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && equal(a[a.length - 1 - tail]!, b[b.length - 1 - tail]!)) tail++;
  const [x, y] = [a.slice(head, a.length - tail), b.slice(head, b.length - tail)];
  const startA = head < a.length ? a[head]!.at : toA;
  const startB = head < b.length ? b[head]!.at : toB;
  const endA = tail ? a[a.length - tail]!.at : toA;
  const endB = tail ? b[b.length - tail]!.at : toB;
  if (startA === endA && startB === endB) return [];
  if (!x.length || !y.length || x.length * y.length > MAX_CELLS) return [[startA, endA, startB, endB]];
  // Längste gemeinsame Folge; Wörter zählen nach Länge, Leerzeichen fast nichts.
  const worth = x.map((t) => (isSpace(t.text) ? 0.01 : t.length + (marked(t.at) || marked(t.at + t.length - 1) ? 2 : 0)));
  const w = y.length + 1;
  const best = new Float32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      best[i * w + j] = Math.max(best[(i + 1) * w + j]!, best[i * w + j + 1]!, equal(x[i]!, y[j]!) ? best[(i + 1) * w + j + 1]! + worth[i]! : 0);
  const out: Hunk[] = [];
  let [from, to] = [startA, startB];
  const cut = (a1: number, b1: number): void => {
    if (a1 > from || b1 > to) out.push([from, a1, to, b1]);
  };
  for (let i = 0, j = 0; i < x.length && j < y.length; ) {
    if (equal(x[i]!, y[j]!) && best[i * w + j] === Math.fround(best[(i + 1) * w + j + 1]! + worth[i]!)) {
      cut(x[i]!.at, y[j]!.at);
      from = x[i]!.at + x[i]!.length;
      to = y[j]!.at + y[j]!.length;
      i++;
      j++;
    } else if (best[(i + 1) * w + j]! >= best[i * w + j + 1]!) i++;
    else j++;
  }
  cut(endA, endB);
  return out;
}

/** Groß und klein gelten als dasselbe Wort: Am Satzanfang wechselt es nur die Schreibweise. */
interface Token {
  text: string;
  at: number;
  length: number;
}
function tokens(chars: readonly string[], from = 0, to = chars.length): Token[] {
  const out: Token[] = [];
  for (let i = from; i < to; ) {
    let n = 1;
    if (isLetter(chars[i])) while (i + n < to && isLetter(chars[i + n])) n++;
    out.push({ text: chars.slice(i, i + n).join('').toLowerCase(), at: i, length: n });
    i += n;
  }
  return out;
}

function fill(old: readonly string[], now: readonly string[], before: readonly (Pen | null)[], pens: (Pen | null)[], [a, b, p, q]: Hunk, keep: (from: number, to: number) => void): void {
  if (p === q) return;
  if (a === b) {
    const [left, right] = [a > 0 ? before[a - 1]! : null, a < old.length ? before[a]! : null];
    const [inLeft, inRight] = [isLetter(old[a - 1]), isLetter(old[a])];
    if (a > 0 && a < old.length && same(left, right)) pens.fill(left, p, q);
    else if (inLeft && inRight) pens.fill(right, p, q);
    // Am Wortrand gehört dazu, was das Wort ohne Lücke verlängert.
    else if (inLeft) for (let i = p; i < q && isLetter(now[i]); i++) pens[i] = left;
    else if (inRight) for (let i = q - 1; i >= p && isLetter(now[i]); i--) pens[i] = right;
    return;
  }
  const words = tokens(old, a, b).filter((w) => !isSpace(w.text));
  const written = tokens(now, p, q).filter((w) => !isSpace(w.text));
  const pen = words.length ? before[words[0]!.at]! : before[a]!;
  const uniform = words.length !== 1 && words.every((w) => before.slice(w.at, w.at + w.length).every((x) => same(x, pen)));
  if (uniform) {
    pens.fill(pen, p, q);
    return;
  }
  // Wort für Wort: Das neue erbt vom alten an derselben Stelle, ein roter Anfangsbuchstabe bleibt rot.
  written.slice(0, words.length).forEach((n, k) => {
    const o = words[k]!;
    let head = 0;
    while (head < o.length && head < n.length && old[o.at + head] === now[n.at + head]) head++;
    let tail = 0;
    while (tail < o.length - head && tail < n.length - head && old[o.at + o.length - 1 - tail] === now[n.at + n.length - 1 - tail]) tail++;
    for (let i = 0; i < n.length; i++) {
      if (i < head) keep(o.at + i, n.at + i);
      else if (i >= n.length - tail) keep(o.at + o.length - (n.length - i), n.at + i);
      else pens[n.at + i] = before[o.at + Math.min(i, o.length - 1)]!;
    }
  });
}

/** Eigener Stift je Zeichen, `null` = keiner. */
export const penAt = (pens: TextPens | undefined, length: number): ((i: number) => Pen | null) => {
  if (!pens?.marks.length) return () => null;
  const list = expand(pens.marks, length);
  return (i) => list[i] ?? null;
};

/** Verteilt die Stifte der Automatik auf gesetzte Zeichen und lässt die markierten Stellen vorgehen. */
export function assignPens(glyphs: readonly { index: number; line: number; pen: Pen | null }[], chars: readonly string[], pens: TextPens | undefined, seed: number): void {
  if (!pens) return;
  const own = penAt(pens, chars.length);
  const { auto } = pens;
  const words: number[] = [];
  if (auto?.by === 'word') chars.reduce((n, ch, i) => (words[i] = !isSpace(ch) && isSpace(chars[i - 1]) ? n + 1 : n), -1);
  const drawn: number[] = [];
  /** Zufall ohne zweimal denselben Stift hintereinander. */
  const random = (at: number, count: number): number => {
    for (let k = drawn.length; k <= at; k++) {
      const r = rngAt(seed, 97, k)();
      drawn.push(k && count > 1 ? (drawn[k - 1]! + 1 + Math.floor(r * (count - 1))) % count : Math.floor(r * count));
    }
    return drawn[at]!;
  };
  glyphs.forEach((g, n) => {
    const at = auto?.by === 'line' ? g.line : auto?.by === 'word' ? words[g.index]! : n;
    const turn = auto?.pens.length ? auto.pens[auto.order === 'random' ? random(at, auto.pens.length) : at % auto.pens.length]! : null;
    g.pen = own(g.index) ?? turn;
  });
}
