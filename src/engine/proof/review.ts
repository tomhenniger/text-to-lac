import { Aligner } from '../align/align.ts';
import { strokesOf } from '../align/pieces.ts';
import { words } from '../align/texts.ts';
import type { AlignedLetter, AlignResult, PenStroke, StartFont } from '../align/types.ts';
import { type FontFace, LSB, pairKey, RSB } from '../font/face.ts';
import { median, slantOf } from '../font/style.ts';
import { isSupplement } from '../font/supplement.ts';
import { bbox, clamp, simplify, strokeLength } from '../geometry.ts';
import type { Glyph, HandFont, Label, Point, Stroke } from '../types.ts';
import { fitShape, offBetween, type Sample } from './fit.ts';
import { type RealWord, realWords } from './guess.ts';
import type { ProofPlan } from './sheet.ts';

/**
 * Nur `scored` wird gewertet; ein ausgelassenes Wort schadet nicht. partial: Zeile nur angefangen. empty: nichts
 * geschrieben. foreign: Dort steht etwas anderes als der gedruckte Satz.
 */
export type LineStatus = 'scored' | 'partial' | 'empty' | 'foreign';
export type ChangeKind = 'slant' | 'size' | 'width' | 'spacing' | 'words' | 'rise';

/** Ein gemessener Unterschied. `from` ist die Schrift heute, `to` die Hand; Einheit je Art, siehe `UNITS`. */
export interface ProofChange {
  kind: ChangeKind;
  from: number;
  to: number;
  /** Bereich, in dem der Wert der Hand liegt: auf 95 % angelegt, gemessen 86 bis 99 % je nach Wert. */
  low: number;
  high: number;
  /** Groß genug, um aufzufallen, und größer als die Unsicherheit. */
  sure: boolean;
  /** Was die Oberfläche vorab einschaltet. */
  suggested: boolean;
  label: Label;
}
/** Größe in mm Versalhöhe, Weite als Faktor, Neigung in Grad, Abstände in Font-Einheiten, Wortabstand als Faktor, Steigung in mm auf 1 m. */
export const UNITS: Readonly<Record<ChangeKind, 'deg' | 'mm' | 'ratio' | 'units' | 'permille'>> = { slant: 'deg', size: 'mm', width: 'ratio', spacing: 'units', words: 'ratio', rise: 'permille' };

export interface ProofGlyph {
  char: string;
  /** replace: Die Hand schreibt den Buchstaben anders. add: Bisher war er nur ergänzt. */
  kind: 'replace' | 'add';
  /** Fertige Formen für die Schrift, die typischste zuerst. */
  variants: Glyph[];
  /** Abstand zur Form der Schrift, geteilt durch den üblichen Abstand auf diesem Blatt. */
  difference: number;
  sure: boolean;
}
/** Reine Daten: So gespeichert bleiben frühere Auswertungen vergleichbar. */
export interface ProofReview {
  stamp: number;
  fontId: string;
  /** Nennversalhöhe, gegen die gemessen wurde. */
  size: number;
  lines: { text: string; status: LineStatus; words: number }[];
  /** Buchstaben, auf denen die Werte beruhen. */
  letters: number;
  changes: ProofChange[];
  glyphs: ProofGlyph[];
  /** Für das Ratespiel. */
  words: RealWord[];
}

const DEG = 180 / Math.PI;
const tan = (deg: number): number => Math.tan(deg / DEG);
const inkOf = (strokes: readonly Stroke[]): number => strokes.reduce((s, q) => s + strokeLength(q), 0);
const spreadOf = (v: readonly number[]): number => {
  const m = median(v);
  return 1.48 * median(v.map((x) => Math.abs(x - m)));
};

/** Buchstaben, denen die Messung traut; übernommen werden nur sichere. */
const USABLE = 0.6;
const FEWEST = 25;

interface Read {
  char: string;
  word: number;
  at: number;
  line: number;
  sure: boolean;
  confidence: number;
  /** mm, x auf dem Blatt, y nach oben ab der Grundlinie. */
  strokes: Stroke[];
}

const single = (face: FontFace): StartFont => ({ metrics: face.metrics, glyphs: new Map([...face.glyphs].filter(([k]) => [...k].length === 1)) });

/** Geschriebene Zeile: Text, der dort stehen soll, und die Striche in mm auf dem Blatt. */
export interface WrittenLine {
  text: string;
  baseline: number;
  strokes: readonly Stroke[];
}
function align(lines: readonly WrittenLine[], start: readonly StartFont[]): { result: AlignResult; input: PenStroke[] } {
  const input = lines.flatMap((l) => l.strokes.map((points): PenStroke => ({ points })));
  const run = new Aligner({ text: lines.map((l) => l.text).join(' '), strokes: input, start, baselines: lines.map((l) => ({ y: l.baseline, slope: 0 })) }).run();
  for (let s = run.next(); ; s = run.next()) if (s.done) return { result: s.value, input };
}

const mean = (l: readonly AlignedLetter[]): number => l.reduce((s, x) => s + x.confidence, 0) / l.length;

interface Judged {
  status: LineStatus;
  /** Welche Wörter des Satzes dastehen. */
  words: boolean[];
  trust: number;
  used: number;
  share: number;
}

const nothing = (line: WrittenLine): Omit<Judged, 'status'> => ({ words: words(line.text).map(() => false), trust: 0, used: 0, share: 0 });

/** Steht in den Zeilen der gedruckte Satz? Eine gemeinsame Zuordnung; `expected` ist die übliche Strichlänge eines Texts. */
function judgeTogether(lines: readonly WrittenLine[], start: readonly StartFont[], expected: (text: string) => number): Judged[] {
  const { result } = align(lines, start);
  let word = 0;
  let stroke = 0;
  return lines.map((line): Judged => {
    const mine = result.words.slice(word, (word += words(line.text).length));
    const from = stroke;
    const to = (stroke += line.strokes.length);
    const found = mine.map((w) => mean(w.letters) > 0.5 && w.letters.some((l) => l.pieces.some((p) => p.stroke >= from && p.stroke < to)));
    const letters = mine.flatMap((w, i) => (found[i] ? w.letters : []));
    if (!letters.length) return { status: inkOf(line.strokes) < 0.75 * expected(line.text) ? 'partial' : 'foreign', ...nothing(line) };
    const ink = inkOf(line.strokes);
    const used = letters.flatMap((l) => l.pieces).reduce((s, p) => s + p.to - p.from, 0) / ink;
    const trust = mean(letters);
    const share = letters.length / mine.flatMap((w) => w.letters).length;
    // Je mehr Wörter fehlen, desto sicherer müssen die übrigen sein.
    const fits = used >= 0.75 && share >= 0.75 && trust >= 0.74 + 0.3 * (1 - share);
    return { status: fits ? 'scored' : ink < 0.75 * expected(line.text) ? 'partial' : 'foreign', words: found, trust, used, share };
  });
}

const foundText = (text: string, there: readonly boolean[]): string => words(text).filter((_, k) => there[k]).join(' ');

/**
 * Beurteilt alle Zeilen: erst gemeinsam, dann jede übrige allein, dann mit Hilfe der erkannten. Eine einzelne Zeile in
 * verbundener Schrift ist oft unsicher zugeordnet; dann entscheidet `misfit`, wie gut die Formen zur Schrift passen.
 */
export function judgeLines(lines: readonly WrittenLine[], start: readonly StartFont[], expected: (text: string) => number, misfit: (line: WrittenLine) => number): Judged[] {
  const out = lines.map((l): Judged => ({ status: 'empty', ...nothing(l) }));
  const present = [...lines.keys()].filter((i) => lines[i]!.strokes.length >= 3 && inkOf(lines[i]!.strokes) >= expected(lines[i]!.text) * 0.04);
  const judge = (group: readonly number[]): Judged[] => (group.length ? judgeTogether(group.map((i) => lines[i]!), start, expected) : []);
  judge(present).forEach((j, k) => (out[present[k]!] = j));
  const open = (): number[] => present.filter((i) => out[i]!.status !== 'scored');
  if (present.length > 1) for (const i of open()) out[i] = judge([i])[0]!;
  for (const i of open()) {
    const [j, line] = [out[i]!, lines[i]!];
    if (j.used >= 0.75 && j.share >= 0.75 && j.trust >= 0.55 && misfit({ ...line, text: foundText(line.text, j.words) }) < FITTING) out[i] = { ...j, status: 'scored' };
  }
  const known = present.filter((i) => out[i]!.status === 'scored');
  if (known.length)
    for (const i of open()) {
      const all = [...known, i].sort((a, b) => a - b);
      const again = judge(all)[all.indexOf(i)]!;
      if (again.status === 'scored') out[i] = again;
    }
  return out;
}

const formsIn = (face: FontFace, c: string): Glyph[] => face.glyphs.get(c)!.slice(0, 8);
/** So weit dürfen Buchstaben einer Zeile im Mittel von ihrer Form abweichen, in x-Höhen. */
const STRANGE = 0.12;
/** Bis hier passen sie eindeutig: Richtige Sätze lagen in der Abstimmung unter 0,05, fremde über 0,1. */
const FITTING = 0.07;
/** So viele Buchstaben einer Zeile müssen gut lesbar sein, wenn die Formen nicht eindeutig passen. */
const LEGIBLE = 0.65;

/** Ordnet Zeilen gemeinsam zu, sie lernen voneinander, und legt die Formen der Schrift darüber. */
function measure(lines: readonly WrittenLine[], face: FontFace, start: readonly StartFont[], scale: number, xh: number) {
  const { result, input } = align(lines, start);
  const read: Read[] = result.words.flatMap((w, word) =>
    w.letters.flatMap((l, at): Read[] => {
      if (!l.pieces.length || w.line < 0 || l.confidence < USABLE || !face.glyphs.has(l.char)) return [];
      const { y, slope } = result.lines[w.line]!;
      const strokes = strokesOf(l.pieces, input).map((s) => s.map(([px, py]): Point => [px, y + slope * px - py]));
      return strokes.length ? [{ char: l.char, word, at, line: w.line, sure: l.status === 'sure', confidence: l.confidence, strokes }] : [];
    }),
  );
  const t0 = tan(face.style.slantDeg);
  const samples = read.map((r): Sample => {
    const forms = formsIn(face, r.char);
    return {
      written: r.strokes.map((s) => s.map(([x, y]): Point => [x / scale, y / scale])),
      forms: forms.map((g) => g.strokes.map((s) => s.map(([x, y]): Point => [(x + y * t0) / xh, y / xh]))),
      char: r.char,
      counts: !isSupplement(forms[0]!) && /[\p{L}\p{N}]/u.test(r.char),
    };
  });
  const intrinsic = tan(slantOf([...face.glyphs].filter(([k, [g]]) => /^\p{L}$/u.test(k) && !isSupplement(g!)).flatMap(([, v]) => v[0]!.strokes)) ?? 0);
  const k = result.xHeight / scale;
  const fit = fitShape(samples, { wide: k, lean: (tan(result.slantDeg) - intrinsic - t0) * k, tall: k });
  const off = lines.map((_, line) => {
    const v = read.flatMap((r, i) => (r.line === line && samples[i]!.counts ? [fit.letters[i]!.off] : []));
    return v.length ? median(v) : Infinity;
  });
  const strange = lines.map((l, line) => {
    const legible = read.filter((r) => r.line === line).length >= LEGIBLE * [...l.text.replace(/\s/gu, '')].length;
    return off[line]! > (legible ? STRANGE : FITTING);
  });
  return { result, input, read, samples, intrinsic, fit, off, strange };
}

/**
 * Vergleicht die eigenen Zeilen mit der Schrift. `written` sind die Striche je Zeile in mm auf dem Blatt, `start` weitere
 * Schriften für die Zuordnung. Gemessen wird immer gegen `face`, also gegen die Schrift von heute.
 */
export function reviewLines(plan: ProofPlan, face: FontFace, written: readonly (readonly Stroke[])[], start: readonly StartFont[] = []): ProofReview {
  const { style, metrics } = face;
  const own = single(face);
  const size = face.size ?? plan.size;
  const unit = size / metrics.cap;
  const heights = [...'acemnorsuvwxz'].flatMap((c) => face.glyphs.get(c) ?? []).flatMap((g) => bbox(g.strokes)?.maxY ?? []);
  const xh = heights.length ? median(heights) : metrics.xHeight;
  const scale = xh * unit;
  const expected = (text: string): number => [...text].reduce((s, c) => s + inkOf(face.glyphs.get(c)?.[0]?.strokes ?? []), 0) * unit;

  const sheet = plan.lines.map((l, i): WrittenLine => ({ text: l.text, baseline: l.baseline, strokes: written[i] ?? [] }));
  const judged = judgeLines(sheet, [own, ...start], expected, (line) => measure([line], face, [own, ...start], scale, xh).off[0]!);
  const review: ProofReview = {
    stamp: plan.stamp,
    fontId: face.id,
    size,
    lines: judged.map((j, i) => ({ text: sheet[i]!.text, status: j.status, words: j.status === 'scored' ? j.words.filter(Boolean).length : 0 })),
    letters: 0,
    changes: [],
    glyphs: [],
    words: [],
  };
  let kept = [...sheet.keys()].filter((i) => judged[i]!.status === 'scored');
  const pickLines = (): WrittenLine[] => kept.map((i) => ({ ...sheet[i]!, text: foundText(sheet[i]!.text, judged[i]!.words) }));
  const reject = (i: number): void => void (review.lines[i] = { ...review.lines[i]!, status: 'foreign', words: 0 });
  let m = kept.length ? measure(pickLines(), face, [own, ...start], scale, xh) : null;
  if (m) {
    // Ein fremder Satz kann zufällig aufgehen, seine Buchstaben passen dann aber schlecht zu ihren Formen.
    const strange = kept.filter((_, line) => m!.strange[line]);
    if (strange.length) {
      strange.forEach(reject);
      kept = kept.filter((i) => !strange.includes(i));
      m = kept.length ? measure(pickLines(), face, [own, ...start], scale, xh) : null;
    }
  }
  if (!m || m.read.length < FEWEST) return { ...review, letters: m?.read.length ?? 0 };
  const { result, input, read, samples, intrinsic, fit: { shape, letters, draws } } = m;
  const t0 = tan(style.slantDeg);
  const formsOf = (c: string): Glyph[] => formsIn(face, c);

  /** Abstände in Font-Einheiten bei der Größe der Hand. */
  const perUnit = xh / shape.tall;
  const wr = shape.wide / shape.tall;
  const form = (i: number): Glyph => formsOf(read[i]!.char)[letters[i]!.form]!;
  const pitches: number[] = [];
  const lastOf = new Map<number, number>();
  const firstOf = new Map<number, number>();
  read.forEach((r, i) => {
    if (r.at === 0) firstOf.set(r.word, i);
    if (r.at === result.words[r.word]!.letters.length - 1) lastOf.set(r.word, i);
    const j = i + 1;
    const n = read[j];
    if (!n || n.word !== r.word || n.at !== r.at + 1) return;
    const pair = face.pairs?.get(pairKey(r.char, n.char)) ?? 0;
    pitches.push((letters[j]!.x - letters[i]!.x) * perUnit - wr * (form(i).advance + pair));
  });
  const spacing = pitches.length > 10 ? median(pitches) : style.letterSpacing;
  const spaces = [...lastOf].flatMap(([word, i]) => {
    const j = firstOf.get(word + 1);
    if (j === undefined || read[j]!.line !== read[i]!.line) return [];
    return [((letters[j]!.x - letters[i]!.x) * perUnit - wr * form(i).advance - spacing) / (face.spaceWidth * wr)];
  });
  // Ausgleichsgerade durch die Grundlinien der Buchstaben; der Aligner kennt die Steigung nur in groben Stufen.
  const rises = [...new Set(read.map((r) => r.line))].flatMap((line) => {
    const p = read.flatMap((r, i): Point[] => (r.line === line && samples[i]!.counts ? [[letters[i]!.x, letters[i]!.y]] : []));
    if (p.length < 12) return [];
    const slopes = p.flatMap((q, i) => p.slice(i + 1).flatMap((o) => (Math.abs(o[0] - q[0]) > 8 ? [(o[1] - q[1]) / (o[0] - q[0])] : [])));
    return slopes.length ? [(median(slopes) - result.lines[line]!.slope) * 1000] : [];
  });

  const interval = (f: (s: { wide: number; lean: number; tall: number }) => number, floor: number): number => 2 * Math.hypot(spreadOf(draws.map(f)), floor);
  const leanOf = (s: typeof shape): number => Math.atan((s.wide * (intrinsic + t0) + s.lean) / s.tall) * DEG;
  const leanNow = Math.atan(intrinsic + t0) * DEG;
  const cap = median([...'ABDEFHIKLMNPRTZ'].flatMap((c) => (face.glyphs.get(c) ?? []).slice(0, 1)).flatMap((g) => bbox(g.strokes)?.maxY ?? [])) || metrics.cap;
  const add = (kind: ChangeKind, from: number, to: number, spread: number, least: number): void => {
    // Aus einem einzigen Satz streuen Weite und Abstände stärker, als die Auslosung der Zeichen zeigt.
    const margin = kept.length === 1 && (kind === 'width' || kind === 'spacing' || kind === 'words') ? 2 * spread : spread;
    const off = Math.abs(to - from);
    const sure = off > least && off > margin;
    review.changes.push({ kind, from, to, low: to - margin, high: to + margin, sure, suggested: sure && kind !== 'rise', label: describe(kind, from, to) });
  };
  add('slant', leanNow, leanOf(shape), interval(leanOf, 0.9), 1.5);
  add('size', cap * unit, cap * unit * shape.tall, interval((s) => cap * unit * s.tall, 0.025 * size), 0.04 * size);
  add('width', 1, wr, interval((s) => s.wide / s.tall, 0.015), 0.03);
  // Weite und Abstand teilen sich denselben Platz: Was die Weite unsicher macht, macht auch den Abstand unsicher.
  const pitch = median(read.map((_, i) => form(i).advance));
  if (pitches.length > 10) add('spacing', style.letterSpacing, spacing, Math.hypot(2 * (1.25 * spreadOf(pitches)) / Math.sqrt(pitches.length), pitch * interval((s) => s.wide / s.tall, 0.015)), 0.035 * metrics.cap);
  if (spaces.length > 4) add('words', style.wordSpacing, median(spaces), 2 * Math.hypot((1.25 * spreadOf(spaces)) / Math.sqrt(spaces.length), 0.03), 0.12);
  const rise = median(rises);
  // Der Textsatz lässt Zeilen zufällig steigen oder fallen, im Mittel um die Hälfte des Höchstwerts.
  if (rises.length) add('rise', Math.sign(rise) * (style.baselineDrift / 2), rise, 2 * Math.hypot(spreadOf(rises) / Math.sqrt(rises.length), 1), 4);

  const t1 = (shape.wide * t0 + shape.lean) / shape.tall;
  /** Geschriebener Buchstabe als Form der Schrift: ohne die Neigung, die im Stil steht. */
  const toForm = (i: number): Stroke[] =>
    samples[i]!.written.map((s) =>
      simplify(
        s.map(([x, y]): Point => {
          const v = (y - letters[i]!.y) * perUnit;
          return [(x - letters[i]!.x) * perUnit - v * t1, v];
        }),
        1.5,
      ),
    );
  const usual = median(letters.flatMap((l, i) => (samples[i]!.counts ? [l.off] : []))) || 0.05;
  const byChar = new Map<string, number[]>();
  read.forEach((r, i) => r.sure && (byChar.get(r.char) ?? byChar.set(r.char, []).get(r.char)!).push(i));
  for (const [char, list] of byChar) {
    const add = isSupplement(face.glyphs.get(char)![0]!);
    const difference = median(list.map((i) => letters[i]!.off)) / usual;
    if (!add && (difference < 1.7 || median(list.map((i) => letters[i]!.off)) < 0.07)) continue;
    const forms = list.map((i) => toForm(i));
    const flat = forms.map((f) => f.map((s) => s.map(([x, y]): Point => [x / xh, y / xh])));
    // Die Form, die den anderen am ähnlichsten ist, steht vorn; Ausreißer bleiben weg.
    const far = flat.map((a) => (flat.length > 1 ? flat.reduce((s, b) => s + (a === b ? 0 : offBetween(a, b)), 0) / (flat.length - 1) : 0));
    const order = [...far.keys()].sort((a, b) => far[a]! - far[b]!);
    const agree = flat.length > 1 && far[order[0]!]! < 0.75 * median(list.map((i) => letters[i]!.off));
    const old = face.glyphs.get(char)![0]!;
    const box = bbox(old.strokes)!;
    const [left, right] = add ? [LSB, RSB] : [box.minX, old.advance - box.maxX];
    review.glyphs.push({
      char,
      kind: add ? 'add' : 'replace',
      difference: Math.round(difference * 10) / 10,
      sure: add || agree || (flat.length === 1 && difference > 2.5),
      variants: order.filter((o) => far[o]! <= far[order[0]!]! * 1.6 + 0.01).slice(0, 3).map((o, n): Glyph => {
        const b = bbox(forms[o]!)!;
        const r = (v: number): number => Math.round(v * 10) / 10;
        return {
          id: `proof-${plan.stamp.toString(16)}-${char}-${n}`,
          advance: r(b.maxX - b.minX + left + right),
          strokes: forms[o]!.filter((s) => s.length > 1).map((s) => s.map(([x, y]): Point => [r(x - b.minX + left), r(y)])),
          source: 'paper',
          position: 'any',
          confidence: Math.round(read[list[o]!]!.confidence * 100) / 100,
        };
      }),
    });
  }
  review.glyphs.sort((a, b) => Number(b.sure) - Number(a.sure) || b.difference - a.difference);

  review.words = realWords(result, input, size * shape.tall);
  return { ...review, letters: read.length };
}

function describe(kind: ChangeKind, from: number, to: number): Label {
  const n = (v: number, d = 0): [de: string, en: string] => {
    const s = Math.abs(v).toFixed(d);
    return [s.replace('.', ','), s];
  };
  const up = to > from;
  const pick = (yes: Label, no: Label): Label => (up ? yes : no);
  switch (kind) {
    case 'slant': {
      const [d] = n(to - from);
      return pick({ de: `Deine Schrift neigt sich stärker nach rechts (um ${d}°)`, en: `Your handwriting leans further right (by ${d}°)` }, { de: `Deine Schrift neigt sich weniger nach rechts (um ${d}°)`, en: `Your handwriting leans less to the right (by ${d}°)` });
    }
    case 'size': {
      const [a, b] = [n(to, 1), n(from, 1)];
      return pick({ de: `Deine Buchstaben sind höher (${a[0]} statt ${b[0]} mm)`, en: `Your letters are taller (${a[1]} instead of ${b[1]} mm)` }, { de: `Deine Buchstaben sind niedriger (${a[0]} statt ${b[0]} mm)`, en: `Your letters are shorter (${a[1]} instead of ${b[1]} mm)` });
    }
    case 'width': {
      const [d] = n((to / from - 1) * 100);
      return pick({ de: `Deine Buchstaben sind ${d} % breiter`, en: `Your letters are ${d}% wider` }, { de: `Deine Buchstaben sind ${d} % schmaler`, en: `Your letters are ${d}% narrower` });
    }
    case 'spacing':
      return pick({ de: 'Deine Buchstaben stehen weiter auseinander', en: 'Your letters are further apart' }, { de: 'Deine Buchstaben stehen enger beieinander', en: 'Your letters are closer together' });
    case 'words': {
      const [d] = n((to / from - 1) * 100);
      return pick({ de: `Du lässt zwischen Wörtern ${d} % mehr Platz`, en: `You leave ${d}% more space between words` }, { de: `Du lässt zwischen Wörtern ${d} % weniger Platz`, en: `You leave ${d}% less space between words` });
    }
    case 'rise': {
      const [de, en] = n(to / 10, 1);
      return to > 0
        ? { de: `Deine Zeilen steigen an (${de} mm auf 10 cm)`, en: `Your lines rise (${en} mm over 10 cm)` }
        : { de: `Deine Zeilen fallen ab (${de} mm auf 10 cm)`, en: `Your lines fall (${en} mm over 10 cm)` };
    }
  }
}

/** Übernimmt ausgewählte Unterschiede in die Schrift; `font` bleibt unverändert. */
export function applyReview(font: HandFont, review: ProofReview, pick: { changes: readonly ChangeKind[]; glyphs: readonly string[] }, now: string): HandFont {
  const by = new Map(review.changes.filter((c) => pick.changes.includes(c.kind)).map((c) => [c.kind, c]));
  const all = new Map(review.changes.map((c) => [c.kind, c.to]));
  const wide = clamp(by.get('width')?.to ?? 1, 0.5, 2);
  const r = (v: number, d = 1): number => Math.round(v * 10 ** d) / 10 ** d;
  const stretch = (g: Glyph, k: number): Glyph => ({ ...g, advance: r(g.advance * k), strokes: g.strokes.map((s) => s.map(([x, y]): Point => [r(x * k), y])) });
  const chosen = review.glyphs.filter((g) => pick.glyphs.includes(g.char));
  const fresh = new Map(chosen.map((g) => [g.char, g.variants.map((v) => (by.has('width') ? v : stretch(v, 1 / (all.get('width') ?? 1))))]));
  const style = { ...font.style };
  const slant = by.get('slant');
  // Gemessen ist die sichtbare Neigung, im Stil steht nur, was zur Neigung der Formen dazukommt.
  if (slant) {
    const forms = tan(slant.from) - tan(style.slantDeg);
    style.slantDeg = r(clamp(Math.atan(tan(slant.to) - forms * wide) * DEG, -45, 45));
  }
  const spacing = by.get('spacing');
  if (spacing) style.letterSpacing = r(spacing.to);
  const gap = by.get('words');
  if (gap) style.wordSpacing = r(clamp(gap.to, 0.1, 10), 2);
  const rise = by.get('rise');
  if (rise) style.baselineDrift = r(Math.min(1000, 2 * Math.abs(rise.to)));
  const size = by.get('size');
  const kept = font.glyphs.filter((g) => !fresh.has(g.key)).map((g) => (wide === 1 ? g : { ...g, variants: g.variants.map((v) => stretch(v, wide)) }));
  return {
    ...font,
    updatedAt: now,
    spaceWidth: r(font.spaceWidth * wide),
    glyphs: [...kept, ...[...fresh].map(([key, variants]) => ({ key, variants }))],
    style,
    ...(font.pairs && { pairs: font.pairs.map((p) => ({ ...p, gap: r(p.gap * wide) })) }),
    ...(size && { size: r(clamp(((font.size ?? review.size) * size.to) / size.from, 0.5, 50), 2) }),
  };
}
