import { EngineError } from '../errors.ts';
import { bbox, clamp, dist, resample } from '../geometry.ts';
import type { Point, Stroke } from '../types.ts';
import { confidenceOf, isSure, type Traits } from './confidence.ts';
import { findFrame, type Frame, slantOf } from './frame.ts';
import { buildInk, type Ink, marksAmong, splitAtom, STEP } from './ink.ts';
import { type Costs, type Fit, type Letter, Matcher, type Placed, placeWords, type Span } from './match.ts';
import { slicePiece } from './pieces.ts';
import { assignMarks, type Dotted } from './marks.ts';
import { apart, DIM, DOT, dotsOf, splat, type Template, template } from './shape.ts';
import { positionIn, words } from './texts.ts';
import type { AlignedLetter, AlignedWord, AlignInput, AlignProgress, AlignResult, Piece, StartFont } from './types.ts';

/** Zeilen in drei Gruppen: Gelerntes gilt nie für die Zeilen, aus denen es stammt. */
const FOLDS = 3;
/**
 * Runden: Erst die ganze Seite, dann mehrmals nur die Buchstaben in den gefundenen Wörtern (das lernt die
 * Handschrift und kostet wenig), zum Schluss noch einmal die ganze Seite mit den gelernten Formen.
 */
const PLAN = [
  { place: true, skip: 0.62, heat: 0.3 },
  { place: false, skip: 0.6, heat: 0.25 },
  { place: true, skip: 0.55, heat: 0.22 },
  { place: false, skip: 0.5, heat: 0.18 },
  { place: false, skip: 0.5, heat: 0.18 },
  { place: false, skip: 0.5, heat: 0.18 },
  { place: false, skip: 0.5, heat: 0.18 },
  { place: true, skip: 0.5, heat: 0.18 },
];

interface Alphabet {
  chars: string[];
  id: Map<string, number>;
  start: Template[][];
}
/** Ein Wort der Vorlage: `slots[i]` ist die Stelle im Suchwort, −1 für Zeichen ganz ohne Körper (Anführungszeichen). */
interface Token {
  text: string;
  chars: string[];
  slots: number[];
}
export interface WordState {
  span: Span | null;
  margin: number;
  fit: Fit | null;
  traits: (Traits | null)[];
  dots: (Dotted | null)[];
  /** Von Hand gesetzte Grenzen: Buchstaben vor `slot` enden bei `at`, die übrigen beginnen dort. */
  fences: { slot: number; at: number }[];
  marked: Map<number, 'confirmed' | 'rejected'>;
}
/** Eingriff aus der Prüfansicht. Reine Daten: Wer sie aufhebt, kann sie nach einem neuen Lauf wieder anwenden. */
export type Edit =
  /** Grenze hinter `letter` an die Tinte nächst `at` (mm auf dem Blatt) legen. */
  | { type: 'boundary'; word: number; letter: number; at: Point }
  | { type: 'confirm' | 'reject' | 'reset'; word: number; letter: number };

const bodyOf = (c: string): string => {
  const base = c.normalize('NFD').replace(/[\u0300-\u0315\u031a\u033d-\u0344\u0346\u034a-\u034c]/gu, '');
  return base === '’' || base === '‘' ? "'" : base === '“' || base === '”' ? '"' : base === '–' || base === '—' ? '-' : base;
};
const marksOf = (c: string): 0 | 1 | 2 => {
  if (c === 'i' || c === 'j') return 1;
  const d = c.normalize('NFD');
  return d.length < 2 || bodyOf(c).length === d.length ? 0 : d.includes('\u0308') ? 2 : 1;
};

function startTemplates(fonts: readonly StartFont[]): Map<string, Template[]> {
  const out = new Map<string, Template[]>();
  fonts.forEach((font, rank) => {
    const xh = font.metrics.xHeight;
    const slant = slantOf([...font.glyphs].filter(([key]) => [...key].length === 1).flatMap(([, variants]) => variants.flatMap((v) => v.strokes.map((s) => s.map(([x, y]): Point => [x / xh, -y / xh])))), STEP);
    for (const [key, variants] of font.glyphs) {
      if ([...key].length !== 1) continue;
      for (const g of variants.slice(0, 6)) {
        const flat = g.strokes.map((s) => s.map(([x, y]): Point => [(x - y * slant) / xh, y / xh]));
        const marks = marksAmong(flat.map((s) => resample(s, STEP)));
        const body = flat.filter((_, i) => !marks[i]);
        const b = bbox(body);
        if (!b) continue;
        const cells = new Float32Array(DIM);
        for (const s of body) splat(cells, dotsOf(resample(s, STEP)), (b.minX + b.maxX) / 2);
        const list = out.get(key) ?? [];
        list.push(template(cells, b.maxX - b.minX, rank ? 0.01 : 0));
        out.set(key, list);
      }
    }
  });
  return out;
}

/** Mehr als eine eng beschriebene Seite ist kein Probetext, sondern ein Versehen oder eine böse Datei. */
function validate({ text, strokes, baselines }: AlignInput): void {
  const points = strokes.reduce((s, p) => s + p.points.length, 0);
  if (text.length > 6000 || strokes.length > 20_000 || points > 1_000_000)
    throw new EngineError('align-too-large', { de: 'Der Text oder die Seite ist zu groß für eine Textprobe.', en: 'The text or page is too large for a writing sample.' });
  if (!words(text).length) throw new EngineError('align-no-text', { de: 'Es fehlt der Text, der geschrieben wurde.', en: 'The text that was written is missing.' });
  if (strokes.filter((s) => s.points.length > 1).length < 3) throw new EngineError('align-no-ink', { de: 'Auf der Seite ist keine Schrift zu finden.', en: 'No handwriting was found on the page.' });
  if (!strokes.every((s) => s.points.every(([x, y]) => Math.abs(x) < 5000 && Math.abs(y) < 5000)) || baselines?.some((l) => !Number.isFinite(l.y + l.slope)))
    throw new EngineError('align-bad-number', { de: 'Die Striche enthalten ungültige Koordinaten.', en: 'The strokes contain invalid coordinates.' });
}

export class Aligner {
  readonly strokes: Stroke[];
  readonly tokens: Token[];
  readonly input: AlignInput;
  frame: Frame;
  ink: Ink;
  matcher!: Matcher;
  state: WordState[] = [];
  private readonly alpha: Alphabet;
  private learned: Template[][][] = [];
  private letters: Letter[] = [];
  private queries: Letter[][] = [];
  /** Mittlerer Formabstand der Seite: Passt die ganze Schrift schlecht, ist auch der einzelne Treffer weniger wert. */
  pageShape = 0;
  private joined: number;

  constructor(input: AlignInput) {
    validate(input);
    this.input = input;
    this.strokes = input.strokes.map((s) => s.points);
    const start = startTemplates(input.start);
    const chars = new Set<string>();
    this.tokens = words(input.text).map((text) => {
      const list = [...text];
      let n = 0;
      const slots = list.map((c) => {
        const b = bodyOf(c);
        if (/^["'`´]$/u.test(b)) return -1;
        chars.add(b);
        return n++;
      });
      return { text, chars: list, slots };
    });
    for (const c of start.keys()) if (/^[\p{L}\p{N}]$/u.test(c)) chars.add(c);
    const list = [...chars];
    this.alpha = { chars: list, id: new Map(list.map((c, i) => [c, i])), start: list.map((c) => start.get(c) ?? []) };
    this.learned = Array.from({ length: FOLDS }, () => list.map(() => []));
    const { id, start: forms } = this.alpha;
    let expected = 0;
    for (const t of this.tokens)
      for (const c of t.chars) {
        const f = forms[id.get(bodyOf(c)) ?? -1];
        expected += f?.length ? f.reduce((s, x) => s + x.len, 0) / f.length : 2;
      }
    this.frame = findFrame(this.strokes, input.baselines, expected);
    this.ink = buildInk(this.strokes, this.frame);
    // Erste Schätzung aus der Zahl der Striche je Buchstabe, danach wird gezählt.
    this.joined = 1 - new Set(this.ink.atoms.map((a) => a.stroke)).size / (1.25 * this.tokens.reduce((s, t) => s + t.chars.length, 1));
  }

  *run(): Generator<AlignProgress, AlignResult> {
    yield { phase: 'lines', done: 0.02 };
    const steps = PLAN.reduce((s, p) => s + (p.place ? 1 : 0.1), 0);
    let done = 0;
    const at = (): number => 0.02 + (0.96 * done) / steps;
    for (const [r, plan] of PLAN.entries()) {
      this.setup(plan);
      let placed: (Placed | null)[];
      if (plan.place) {
        const gen = placeWords(this.matcher, this.queries, r ? this.state.map((s) => (s.span ? this.ink.sum[s.span.from]! : null)) : null);
        for (let s = gen.next(); ; s = gen.next()) {
          if (s.done) {
            placed = s.value;
            break;
          }
          done += 1 / this.queries.length;
          yield { phase: 'match', done: at() };
        }
      } else {
        placed = this.state.map((s) => s.span && { ...s.span, margin: s.margin });
        done += 0.1;
      }
      this.state = placed.map((p, j) => this.settle(j, p, p?.margin ?? 0, r + 1 === PLAN.length));
      this.placeMarks();
      this.pageShape = this.meanShape();
      if (r + 1 < PLAN.length) this.learn();
      yield { phase: 'learn', done: at() };
    }
    const result = this.result();
    yield { phase: 'done', done: 1 };
    return result;
  }

  /** Wendet einen Eingriff an und rechnet nur das betroffene Wort neu. */
  edit(e: Edit): AlignResult {
    const s = this.state[e.word];
    const slot = this.tokens[e.word]?.slots[e.letter] ?? -1;
    const span = s?.fit?.spans[slot];
    if (!s?.span || !span) return this.result();
    if (e.type === 'boundary') {
      const at = this.cutNear(s.span, e.at);
      const now = this.state[e.word]!;
      const next = slot + 1;
      if (at > now.span!.from && at < now.span!.to && next < now.fit!.spans.length)
        now.fences = [...now.fences.filter((f) => (f.slot < next && f.at < at) || (f.slot > next && f.at > at)), { slot: next, at }].sort((a, b) => a.slot - b.slot);
      now.marked.delete(slot);
      now.marked.delete(next);
    } else if (e.type === 'reset') {
      s.marked.delete(slot);
      s.fences = s.fences.filter((f) => f.slot !== slot && f.slot !== slot + 1);
    } else {
      s.marked.set(slot, e.type === 'confirm' ? 'confirmed' : 'rejected');
      if (e.type === 'confirm' && span.from >= 0)
        for (const [i, at] of [[slot, span.from], [slot + 1, span.to]] as const)
          if (i > 0 && i < s.fit!.spans.length && !s.fences.some((f) => f.slot === i)) s.fences.push({ slot: i, at });
      s.fences.sort((a, b) => a.slot - b.slot);
    }
    const now = this.state[e.word]!;
    this.state[e.word] = this.settle(e.word, now.span, now.margin);
    this.placeMarks();
    return this.result();
  }

  /** Lernt aus Bestätigtem und Berichtigtem und ordnet die Buchstaben aller Wörter neu; die Wortlage bleibt. */
  refine(): AlignResult {
    this.learn();
    this.setup(PLAN.at(-1)!);
    this.state = this.state.map((s, j) => this.settle(j, s.span, s.margin));
    this.placeMarks();
    this.pageShape = this.meanShape();
    return this.result();
  }

  /** Grenze an der Tinte des Worts, die `at` am nächsten liegt; teilt das Stück, wenn dort noch keine ist. */
  private cutNear(span: Span, at: Point): number {
    let best = { d: Infinity, k: span.from, mm: 0 };
    for (let k = span.from; k < span.to; k++) {
      const a = this.ink.atoms[k]!;
      let mm = a.from;
      const p = slicePiece(this.strokes[a.stroke]!, a);
      p.forEach((q, i) => {
        if (i) mm += dist(p[i - 1]!, q);
        const d = dist(q, at);
        if (d < best.d) best = { d, k, mm };
      });
    }
    const a = this.ink.atoms[best.k]!;
    const near = 0.12 * this.frame.xh;
    const ltr = this.inkRunsRight(best.k);
    if (best.mm - a.from < near) return ltr ? best.k : best.k + 1;
    if (a.to - best.mm < near) return ltr ? best.k + 1 : best.k;
    this.ink = splitAtom(this.ink, best.k, best.mm);
    const move = (b: number): number => (b > best.k ? b + 1 : b);
    for (const s of this.state) {
      if (s.span) s.span = { from: move(s.span.from), to: move(s.span.to) };
      for (const f of s.fences) f.at = move(f.at);
      for (const p of s.fit?.spans ?? [])
        if (p.from >= 0) {
          p.from = move(p.from);
          p.to = move(p.to);
        }
    }
    this.setup(PLAN.at(-1)!);
    return best.k + 1;
  }

  private inkRunsRight(k: number): boolean {
    const { dots } = this.ink.atoms[k]!;
    return dots[dots.length - DOT]! >= dots[0]!;
  }

  private setup(plan: Omit<Costs, 'joined'>): void {
    const { alpha } = this;
    const sets = this.learned.map((fold) =>
      fold.map((own, c) => {
        // Eigene Formen verdrängen die Startvorlagen, je mehr es davon gibt.
        if (own.length > 3) return own;
        const handicap = own.length ? 0.05 + 0.02 * own.length : 0;
        return [...own, ...alpha.start[c]!.map((t) => ({ ...t, handicap: t.handicap + handicap }))];
      }),
    );
    this.letters = alpha.chars.map((char, id) => {
      const all = sets.flatMap((s) => s[id]!).filter((t) => t.handicap < 0.05);
      const use = all.length ? all : alpha.start[id]!;
      const mean = (f: (t: Template) => number, none: number): number => (use.length ? use.reduce((s, t) => s + f(t), 0) / use.length : none);
      return { id, minor: !/[\p{L}\p{N}]/u.test(char), marks: 0, len: mean((t) => t.len, 2.2), width: mean((t) => t.width, 0.7) };
    });
    this.queries = this.tokens.map((t) => t.chars.filter((_, i) => t.slots[i]! >= 0).map((c) => ({ ...this.letters[alpha.id.get(bodyOf(c))!]!, marks: marksOf(c) })));
    this.matcher = new Matcher(this.ink, sets, alpha.chars.length, this.tokens.length, { ...plan, joined: clamp(this.joined, 0.04, 0.9) });
  }

  private settle(j: number, span: Span | null, margin: number, last = true): WordState {
    const word = this.queries[j]!;
    const { fences, marked } = this.state[j] ?? { fences: [], marked: new Map() };
    if (!span || !word.length) return { span: null, margin, fit: null, traits: word.map(() => null), dots: [], fences, marked };
    const { from, to } = span;
    const parts: Fit[] = [];
    let slot = 0;
    let at = from;
    for (const f of [...fences, { slot: word.length, at: to }]) {
      parts.push(this.matcher.fit(word.slice(slot, f.slot), at, f.at));
      slot = f.slot;
      at = f.at;
    }
    const fit = { spans: parts.flatMap((p) => p.spans), cost: parts.reduce((s, p) => s + p.cost, 0) };
    return { span: { from, to }, margin, fit, traits: this.traits(word, span, margin, fit, last), dots: [], fences, marked };
  }

  private traits(word: readonly Letter[], span: Span, margin: number, fit: Fit, last: boolean): (Traits | null)[] {
    const m = this.matcher;
    const shape = fit.spans.map((s, k) => (s.from < 0 ? 1 : m.shape(s.from, s.to, word[k]!.id)));
    const mean = shape.reduce((a, b) => a + b, 0) / shape.length;
    const missing = fit.spans.filter((s) => s.from < 0).length;
    let wasted = 0;
    let at = span.from;
    for (const s of [...fit.spans.filter((x) => x.from >= 0), { from: span.to, to: span.to }]) {
      wasted += m.len(at, s.from);
      at = s.to;
    }
    return fit.spans.map((s, k) => {
      if (s.from < 0) return null;
      let rival = 1;
      if (last) for (const l of this.letters) if (l.id !== word[k]!.id && this.alpha.chars[l.id]!.toLowerCase() !== this.alpha.chars[word[k]!.id]!.toLowerCase()) rival = Math.min(rival, m.shape(s.from, s.to, l.id));
      const own = this.learned[m.lineAt[s.from]! % FOLDS]![word[k]!.id]!.length;
      const free = (b: number): number => (m.ink.joints[b] ? 0 : 1);
      return {
        prob: s.prob,
        shape: shape[k]!,
        lead: rival - shape[k]!,
        word: mean,
        near: Math.max(shape[k - 1] ?? 0, shape[k + 1] ?? 0),
        margin: margin / Math.sqrt(m.len(span.from, span.to) + 1),
        faults: missing + wasted,
        free: free(s.from) + free(s.to),
        learned: own ? 1 : 0,
        ink: m.len(s.from, s.to),
        mark: 0,
      };
    });
  }

  /** Sichere Treffer werden Vorlagen für die Zeilen der anderen Gruppen. */
  private learn(): void {
    const m = this.matcher;
    let edges = 1;
    let joints = 0.5;
    for (const s of this.state)
      s.fit?.spans.forEach((p, k) => {
        if (!k || p.from < 0 || p.prob < 0.5) return;
        edges++;
        if (m.ink.joints[p.from]) joints++;
      });
    this.joined = joints / edges;
    const found = this.alpha.chars.map((): { from: number; to: number; line: number; score: number }[] => []);
    const BY_HAND = -10;
    this.state.forEach((s, j) =>
      s.fit?.spans.forEach((p, k) => {
        const t = s.traits[k];
        const hand = s.marked.get(k);
        const id = this.queries[j]![k]!.id;
        if (hand === 'confirmed' && p.from >= 0) found[id]!.push({ from: p.from, to: p.to, line: -1, score: BY_HAND });
        if (hand || !t || t.prob < 0.6 || t.faults > 1.5 || t.margin < 0.1) return;
        found[id]!.push({ from: p.from, to: p.to, line: m.lineAt[p.from]!, score: t.shape + 0.5 * t.word - 0.3 * t.prob });
      }),
    );
    this.learned = Array.from({ length: FOLDS }, (_, fold) =>
      found.map((list) => {
        const use = list.filter((x) => x.score === BY_HAND || x.line % FOLDS !== fold).sort((a, b) => a.score - b.score);
        const best = use.slice(0, Math.max(3, Math.ceil(use.length * 0.7))).slice(0, 24);
        if (best.length < 1) return [];
        const items = best.map((x) => {
          const { u0, u1 } = m.box(x.from, x.to);
          return template(m.dense(x.from, x.to), u1 - u0);
        });
        if (items.length < 3) return items;
        // Mittelform plus die untereinander verschiedensten Einzelformen.
        const mean = new Float32Array(DIM);
        for (const t of items) for (let i = 0; i < DIM; i++) mean[i]! += (t.root[i]! * t.root[i]!) / items.length;
        const out = [template(mean, items.reduce((s, t) => s + t.width, 0) / items.length)];
        const rest = items.slice(0, Math.ceil(items.length * 0.75));
        while (out.length < 5 && rest.length) {
          let far = 0;
          let d = -1;
          rest.forEach((t, i) => {
            const v = Math.min(...out.map((o) => apart(o, t)));
            if (v > d) {
              d = v;
              far = i;
            }
          });
          out.push(rest.splice(far, 1)[0]!);
        }
        return out;
      }),
    );
  }

  private meanShape(): number {
    const all = this.state.flatMap((s) => s.traits.flatMap((t) => (t ? [t.shape] : [])));
    return all.reduce((a, b) => a + b, 0) / (all.length || 1);
  }

  /** Oberer Teil des Stücks: Über ihm sitzen die Punkte, auch bei j mit Schleife. */
  private topOf(span: Span): number {
    let s = 0;
    let w = 0;
    for (let a = span.from; a < span.to; a++) {
      const d = this.ink.atoms[a]!.dots;
      for (let i = 0; i < d.length; i += DOT)
        if (d[i + 1]! > 0.3) {
          s += d[i]! * d[i + 3]!;
          w += d[i + 3]!;
        }
    }
    const { u0, u1 } = this.matcher.box(span.from, span.to);
    return w ? s / w : (u0 + u1) / 2;
  }

  private placeMarks(): void {
    const { ink, matcher } = this;
    const byLine = new Map<number, { j: number; k: number; u: number; need: 1 | 2 }[]>();
    this.state.forEach((s, j) => {
      s.dots = this.queries[j]!.map(() => null);
      s.fit?.spans.forEach((p, k) => {
        const need = this.queries[j]![k]!.marks;
        if (!need || p.from < 0) return;
        const line = matcher.lineAt[p.from]!;
        byLine.set(line, [...(byLine.get(line) ?? []), { j, k, u: this.topOf(p), need }]);
      });
    });
    const solve = (bias: number): number[] => {
      const seen: number[] = [];
      for (const [line, slots] of byLine) {
        const marks = ink.marks.filter((m) => m.line === line);
        slots.sort((a, b) => a.u - b.u);
        assignMarks(slots, marks, bias).forEach((d, i) => {
          const { j, k, u } = slots[i]!;
          this.state[j]!.dots[k] = d;
          if (d) seen.push(d.marks.reduce((a, m) => a + m.u, 0) / d.marks.length - u);
          const t = this.state[j]!.traits[k];
          if (t) t.mark = d ? d.off : 1;
        });
      }
      return seen.sort((a, b) => a - b);
    };
    const seen = solve(0.1);
    if (seen.length > 5) solve(seen[seen.length >> 1]!);
  }

  /** Grenze zwischen zwei Buchstaben: durch die gemeinsame Schnittstelle, sonst durch die Mitte der Lücke. */
  private edge(left: Span, right: Span): [Point, Point] {
    const { atoms } = this.ink;
    const { xh, slant, lines } = this.frame;
    let u = (this.matcher.box(left.from, left.to).u1 + this.matcher.box(right.from, right.to).u0) / 2;
    for (const a of atoms.slice(left.from, left.to))
      for (const b of atoms.slice(right.from, right.to)) if (a.stroke === b.stroke && (a.to === b.from || a.from === b.to)) u = a.to === b.from ? a.dots.at(-DOT)! : a.dots[0]!;
    const line = lines[atoms[left.from]!.line]!;
    const at = (v: number): Point => {
      const x = (u + v * slant) * xh;
      return [x, line.y + line.slope * x - v * xh];
    };
    return [at(1.8), at(-0.6)];
  }

  result(): AlignResult {
    const { ink, frame } = this;
    const dotted = new Set(this.state.flatMap((s) => s.dots.flatMap((d) => d?.marks ?? [])));
    const used = new Uint8Array(ink.atoms.length);
    const list: AlignedWord[] = this.tokens.map((t, j) => {
      const s = this.state[j]!;
      const letters = t.chars.map((char, i): AlignedLetter => {
        const k = t.slots[i]!;
        const span = k < 0 ? undefined : s.fit?.spans[k];
        const traits = k < 0 ? null : s.traits[k];
        const base = { char, position: positionIn(t.chars, i) };
        if (!span || span.from < 0 || !traits) return { ...base, status: 'missing', confidence: 0, pieces: [], joined: false, edge: null };
        const pieces: Piece[] = [];
        for (let a = span.from; a < span.to; a++) {
          used[a] = 1;
          const { stroke, from, to } = ink.atoms[a]!;
          const last = pieces.find((p) => p.stroke === stroke && (p.to === from || p.from === to));
          if (!last) pieces.push({ stroke, from, to });
          else if (last.to === from) last.to = to;
          else last.from = from;
        }
        for (const m of s.dots[k]?.marks ?? []) pieces.push(...m.pieces);
        const confidence = confidenceOf(traits, this.pageShape);
        const next = s.fit?.spans[k + 1];
        const hand = s.marked.get(k);
        return { ...base, status: hand ?? (isSure(traits, confidence) ? 'sure' : 'check'), confidence, pieces, joined: !!next && next.from === span.to && ink.joints[span.to]! > 0, edge: next && next.from >= 0 ? this.edge(span, next) : null };
      });
      return { text: t.text, line: s.span ? this.matcher.lineAt[s.span.from]! : -1, letters };
    });
    return {
      words: list,
      lines: frame.lines.map((l) => ({ y: l.y, slope: l.slope })),
      xHeight: frame.xh,
      slantDeg: (Math.atan(frame.slant) * 180) / Math.PI,
      unused: [...ink.atoms.filter((_, i) => !used[i]), ...ink.marks.filter((m) => !dotted.has(m)).flatMap((m) => m.pieces)].map(({ stroke, from, to }) => ({ stroke, from, to })),
    };
  }
}
