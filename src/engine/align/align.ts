import { bbox, clamp, resample } from '../geometry.ts';
import type { HandFont, Point, Stroke } from '../types.ts';
import { confidenceOf, SURE, type Traits } from './confidence.ts';
import { findFrame, type Frame, slantOf } from './frame.ts';
import { buildInk, type Cut, type Ink, marksAmong, STEP } from './ink.ts';
import { type Costs, type Fit, type Letter, Matcher, type Placed, placeWords, type Span } from './match.ts';
import { assignMarks, type Dotted } from './marks.ts';
import { apart, DIM, DOT, dotsOf, splat, type Template, template } from './shape.ts';
import { positionIn, words } from './texts.ts';
import type { AlignedLetter, AlignedWord, AlignInput, AlignProgress, AlignResult, Piece } from './types.ts';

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
}
/** Entscheidungen aus der Prüfung, je Wort und Buchstabe. */
export interface Edits {
  cuts: Cut[];
  /** Schlüssel „Wort:Buchstabe“. */
  pins: Map<string, Piece[]>;
  status: Map<string, 'confirmed' | 'rejected'>;
}

const bodyOf = (c: string): string => {
  const base = c.normalize('NFD').replace(/[\u0300-\u0315\u031a\u033d-\u0344\u0346\u034a-\u034c]/gu, '');
  return base === '’' || base === '‘' ? "'" : base === '“' || base === '”' ? '"' : base === '–' || base === '—' ? '-' : base;
};
const marksOf = (c: string): 0 | 1 | 2 => {
  if (c === 'i' || c === 'j') return 1;
  const d = c.normalize('NFD');
  return d.length < 2 || bodyOf(c).length === d.length ? 0 : d.includes('\u0308') ? 2 : 1;
};

function startTemplates(fonts: readonly HandFont[]): Map<string, Template[]> {
  const out = new Map<string, Template[]>();
  fonts.forEach((font, rank) => {
    const xh = font.metrics.xHeight;
    const slant = slantOf(font.glyphs.filter((g) => [...g.key].length === 1).flatMap((g) => g.variants.flatMap((v) => v.strokes.map((s) => s.map(([x, y]): Point => [x / xh, -y / xh])))), STEP);
    for (const { key, variants } of font.glyphs) {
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

export class Aligner {
  readonly strokes: Stroke[];
  readonly tokens: Token[];
  readonly input: AlignInput;
  readonly edits: Edits = { cuts: [], pins: new Map(), status: new Map() };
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
    if (!span || !word.length) return { span: null, margin, fit: null, traits: word.map(() => null), dots: [] };
    const fit = this.matcher.fit(word, span.from, span.to, this.pinsOf(j));
    return { span: { from: span.from, to: span.to }, margin, fit, traits: this.traits(word, span, margin, fit, last), dots: [] };
  }

  private pinsOf(j: number): (Span | null)[] | undefined {
    void j;
    return undefined;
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
    this.state.forEach((s, j) =>
      s.fit?.spans.forEach((p, k) => {
        const t = s.traits[k];
        if (!t || t.prob < 0.6 || t.faults > 1.5 || t.margin < 0.1) return;
        found[this.queries[j]![k]!.id]!.push({ from: p.from, to: p.to, line: m.lineAt[p.from]!, score: t.shape + 0.5 * t.word - 0.3 * t.prob });
      }),
    );
    this.learned = Array.from({ length: FOLDS }, (_, fold) =>
      found.map((list) => {
        const use = list.filter((x) => x.line % FOLDS !== fold).sort((a, b) => a.score - b.score);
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
        if (!span || span.from < 0 || !traits) return { ...base, status: 'missing', confidence: 0, pieces: [], joined: false };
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
        return { ...base, status: confidence >= SURE ? 'sure' : 'check', confidence, pieces, joined: !!next && next.from === span.to && ink.joints[span.to]! > 0 };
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
