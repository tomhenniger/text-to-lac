import { type Ink } from './ink.ts';
import { DIM, overlap, type Sparse, sparse, splat, type Template } from './shape.ts';

/** Ein Buchstabe der Vorlage mit seinen Vorlagen; Punkte über dem Buchstaben zählen getrennt. */
export interface Letter {
  id: number;
  marks: 0 | 1 | 2;
  /** Mittlere Weglänge und Breite, begrenzen die Suche. */
  len: number;
  width: number;
  /** Satzzeichen. */
  minor: boolean;
}
export interface Costs {
  /** Kosten je x-Höhe ausgelassener Tinte oder fehlenden Buchstabens. */
  skip: number;
  /** Temperatur der Wahrscheinlichkeiten. */
  heat: number;
  /** Anteil der Buchstabengrenzen, über die der Stift ohne Absetzen läuft. */
  joined: number;
}
export interface Fit {
  /** Je Buchstabe das Stück [from, to) der Atome, from = −1 wenn ausgelassen. */
  spans: { from: number; to: number; prob: number; cost: number }[];
  cost: number;
}
export interface Span {
  from: number;
  to: number;
}

const MAX_ATOMS = 14;
const EDGE = 1.2;
const JOIN = 0.45;

/** Kosten, Dynamische Programmierung im Wort und über die Seite. Vorlagen je Gruppe von Zeilen (`fold`). */
export class Matcher {
  readonly n: number;
  readonly lineAt: Int32Array;
  readonly theta: number;
  readonly inside: Float64Array;
  readonly between: Float64Array;
  /** Grenzen, an denen ein Wort anfangen oder enden darf. */
  readonly breaks: Uint8Array;
  private readonly feats = new Map<number, Sparse>();
  private readonly scratch = new Float32Array(DIM);
  private readonly cache: Float32Array;
  readonly ink: Ink;
  private readonly templates: readonly (readonly Template[])[][];
  private readonly folds: number;
  private readonly costs: Costs;
  private readonly letterCount: number;

  constructor(ink: Ink, templates: readonly (readonly Template[])[][], letterCount: number, wordCount: number, costs: Costs) {
    this.ink = ink;
    this.templates = templates;
    this.folds = templates.length;
    this.costs = costs;
    this.letterCount = letterCount;
    const n = (this.n = ink.atoms.length);
    this.lineAt = Int32Array.from(ink.atoms, (a) => a.line);
    this.cache = new Float32Array(n * MAX_ATOMS * letterCount).fill(NaN);
    // Wortlücke: Die Zahl der Wörter ist bekannt, also trennt der passende Rang der Lücken.
    const gaps: number[] = [];
    let lines = 1;
    for (let b = 1; b < n; b++) {
      if (ink.gap[b] === Infinity) lines++;
      else if (!ink.joints[b]) gaps.push(ink.gap[b]!);
    }
    gaps.sort((a, b) => b - a);
    const rank = Math.max(1, wordCount - lines);
    const at = (f: number): number => gaps[Math.min(gaps.length - 1, Math.floor(rank * f))] ?? 0.6;
    this.theta = Math.min(1.6, Math.max(0.25, (at(0.93) + at(1.07)) / 2));
    this.inside = new Float64Array(n + 1);
    this.between = new Float64Array(n + 1);
    this.breaks = new Uint8Array(n + 1);
    // Bei Druckschrift ist ein Schnitt mitten im Strich verdächtig.
    const cut = JOIN * Math.max(0, Math.log((1 - costs.joined) / costs.joined));
    for (let b = 0; b <= n; b++) {
      const g = b === 0 || b === n ? Infinity : ink.gap[b]!;
      const rel = g / this.theta;
      this.inside[b] = g === Infinity ? 1.2 : ink.joints[b] ? cut + 0.12 * (ink.joints[b]! - 1) : EDGE * Math.max(0, rel - 0.75);
      this.between[b] = g === Infinity ? 0 : EDGE * Math.max(0, 1.25 - rel);
      this.breaks[b] = g === Infinity || (!ink.joints[b] && rel > 0.45) ? 1 : 0;
    }
  }

  /** Weglängen je Zelle des Stücks [from, to). */
  dense(from: number, to: number, out = new Float32Array(DIM)): Float32Array {
    const { u0, u1 } = this.box(from, to);
    for (let i = from; i < to; i++) splat(out, this.ink.atoms[i]!.dots, (u0 + u1) / 2);
    return out;
  }

  private feature(from: number, to: number): Sparse {
    const key = from * MAX_ATOMS + to - from - 1;
    let f = this.feats.get(key);
    if (!f) this.feats.set(key, (f = sparse(this.dense(from, to, this.scratch.fill(0)))));
    return f;
  }

  box(from: number, to: number): { u0: number; u1: number } {
    let u0 = Infinity;
    let u1 = -Infinity;
    for (let i = from; i < to; i++) {
      u0 = Math.min(u0, this.ink.atoms[i]!.u0);
      u1 = Math.max(u1, this.ink.atoms[i]!.u1);
    }
    return { u0, u1 };
  }

  len = (from: number, to: number): number => this.ink.sum[to]! - this.ink.sum[from]!;

  marksOver(from: number, to: number): number {
    const { u0, u1 } = this.box(from, to);
    const line = this.lineAt[from]!;
    let n = 0;
    for (const m of this.ink.marks) if (m.line === line && m.u > u0 - 0.25 && m.u < u1 + 0.55) n++;
    return n;
  }

  /** Reine Form ohne Punkte: 0 = deckungsgleich, 1 = nichts gemeinsam. */
  shape(from: number, to: number, letter: number): number {
    const set = this.templates[this.lineAt[from]! % this.folds]![letter]!;
    const f = this.feature(from, to);
    const len = this.len(from, to);
    let best = 1;
    for (const t of set) if (1 - (2 * Math.sqrt(len * t.len)) / (len + t.len) + t.handicap < best) best = Math.min(best, 1 - (2 * overlap(f, t.root)) / (len + t.len) + t.handicap);
    return best;
  }

  cost(from: number, to: number, l: Letter): number {
    const at = (from * MAX_ATOMS + to - from - 1) * this.letterCount + l.id;
    const known = this.cache[at]!;
    if (known === known) return known;
    const f = this.feature(from, to);
    const len = this.len(from, to);
    const { u0, u1 } = this.box(from, to);
    const set = this.templates[this.lineAt[from]! % this.folds]![l.id]!;
    // Ohne jede Vorlage zählen nur Größe und Nachbarn.
    let best = set.length ? Infinity : 0.45 * Math.max(len, l.len);
    for (const t of set) {
      const rest = t.handicap * (len + t.len) + 0.5 * Math.abs(Math.log((u1 - u0 + 0.35) / (t.width + 0.35)));
      // Mehr als das geometrische Mittel der Längen kann nicht übereinstimmen.
      if ((Math.sqrt(len) - Math.sqrt(t.len)) ** 2 + rest >= best) continue;
      best = Math.min(best, len + t.len - 2 * overlap(f, t.root) + rest);
    }
    if (l.marks) best += this.marksOver(from, to) ? -0.2 : 0.6;
    return (this.cache[at] = best);
  }

  private limit(from: number, l: Letter): number {
    const { atoms } = this.ink;
    const maxLen = l.len * 1.8 + 0.7;
    const maxWidth = l.width * 1.8 + 0.6;
    let u0 = Infinity;
    let u1 = -Infinity;
    let len = 0;
    let to = from;
    while (to < this.n && to - from < MAX_ATOMS && atoms[to]!.line === atoms[from]!.line && !atoms[to]!.struck) {
      const a = atoms[to]!;
      u0 = Math.min(u0, a.u0);
      u1 = Math.max(u1, a.u1);
      len += a.len;
      if (to > from && (len > maxLen || u1 - u0 > maxWidth)) break;
      to++;
    }
    return to;
  }

  skipInk = (i: number): number => (this.ink.atoms[i]!.struck ? 0.01 : this.costs.skip * this.ink.atoms[i]!.len + 0.05);
  /** Im Wort gehört fast jede Tinte zu einem Buchstaben, auch ein Schnörkel, den keine Vorlage kennt. */
  private dropInk = (i: number): number => (this.ink.atoms[i]!.struck ? 0.01 : 1.1 * this.ink.atoms[i]!.len + 0.1);
  /** Satzzeichen fehlen leicht, Buchstaben selten. */
  private skipLetter = (l: Letter): number => (l.minor ? this.costs.skip * l.len + 0.35 : l.len + 0.8);
  skipWord = (w: readonly Letter[]): number => w.reduce((s, l) => s + this.costs.skip * l.len + 0.5, 0) * 0.8 + 0.8;

  /**
   * Vorwärtslauf eines Worts ab Grenze `start`. best[k][p]: k Buchstaben gelesen, Tinte bis p verbraucht.
   * `pins` erzwingt Stücke aus der Prüfung.
   */
  private forward(word: readonly Letter[], start: number, end: number, pins?: readonly (Span | null)[]): { best: Float64Array[]; back: Int32Array[] } {
    const m = word.length;
    const size = end - start + 1;
    const best = Array.from({ length: m + 1 }, () => new Float64Array(size).fill(Infinity));
    const back = Array.from({ length: m + 1 }, () => new Int32Array(size).fill(-1));
    best[0]![0] = 0;
    for (let k = 0; k <= m; k++) {
      const row = best[k]!;
      for (let p = 0; p < size; p++) {
        const c = row[p]!;
        if (c === Infinity) continue;
        const b = start + p;
        // Tinte überspringen (Rückverweis −2), nur nach dem ersten Buchstaben.
        if (p + 1 < size && !(pins && pins[k - 1])) {
          const v = c + this.dropInk(b);
          if (v < row[p + 1]!) {
            row[p + 1] = v;
            back[k]![p + 1] = -2;
          }
        }
        if (k === m) continue;
        const l = word[k]!;
        const next = best[k + 1]!;
        const pin = pins?.[k];
        const enter = k > 0 && p > 0 ? this.inside[b]! : 0;
        if (pin) {
          if (pin.from === b && pin.to <= end) {
            const v = c + this.cost(pin.from, pin.to, l) * 0.2;
            const q = pin.to - start;
            if (v < next[q]!) {
              next[q] = v;
              back[k + 1]![q] = p;
            }
          }
          continue;
        }
        const miss = c + this.skipLetter(l);
        if (miss < next[p]!) {
          next[p] = miss;
          back[k + 1]![p] = -3;
        }
        if (b >= this.n) continue;
        const to = Math.min(end, this.limit(b, l));
        for (let e = b + 1; e <= to; e++) {
          const v = c + enter + this.cost(b, e, l);
          const q = e - start;
          if (v < next[q]!) {
            next[q] = v;
            back[k + 1]![q] = p;
          }
        }
      }
    }
    return { best, back };
  }

  /** Kosten aller sinnvollen Wortenden ab `start`. */
  ends(word: readonly Letter[], start: number): { end: number; cost: number }[] {
    const total = word.reduce((s, l) => s + l.len, 0);
    let end = start;
    while (end < this.n && this.ink.sum[end]! - this.ink.sum[start]! < total * 1.5 + 1.5 && !this.ink.atoms[end]!.struck) end++;
    const row = this.forward(word, start, end).best[word.length]!;
    const out: { end: number; cost: number }[] = [];
    for (let e = start + 1; e <= end; e++) if (this.breaks[e] && row[e - start]! < Infinity) out.push({ end: e, cost: row[e - start]! + this.between[e]! });
    return out;
  }

  /** Beste Zerlegung zwischen festen Wortgrenzen samt Wahrscheinlichkeit jedes Stücks. */
  fit(word: readonly Letter[], start: number, end: number, pins?: readonly (Span | null)[]): Fit {
    const m = word.length;
    const { best, back } = this.forward(word, start, end, pins);
    const size = end - start;
    const spans: Fit['spans'] = word.map(() => ({ from: -1, to: -1, prob: 0, cost: 0 }));
    let k = m;
    let p = size;
    while (k > 0 || p > 0) {
      const b = back[k]![p]!;
      if (b === -2) p--;
      else if (b === -3) k--;
      else if (b >= 0) {
        k--;
        spans[k] = { from: start + b, to: start + p, prob: 0, cost: this.cost(start + b, start + p, word[k]!) };
        p = b;
      } else break;
    }
    this.posterior(word, start, end, spans, pins);
    return { spans, cost: best[m]![size]! };
  }

  /** Vorwärts-Rückwärts: Wie viel der Wahrscheinlichkeit liegt auf (fast) demselben Stück? */
  private posterior(word: readonly Letter[], start: number, end: number, spans: Fit['spans'], pins?: readonly (Span | null)[]): void {
    const m = word.length;
    const size = end - start + 1;
    const T = this.costs.heat;
    const make = (): Float64Array[] => Array.from({ length: m + 1 }, () => new Float64Array(size));
    const fw = make();
    const bw = make();
    const skipP = Float64Array.from({ length: size - 1 }, (_, i) => Math.exp(-this.dropInk(start + i) / T));
    const missP = word.map((l) => Math.exp(-this.skipLetter(l) / T));
    const arcs: { k: number; p: number; q: number; w: number }[] = [];
    for (let k = 0; k < m; k++) {
      const pin = pins?.[k];
      for (let p = 0; p < size - 1; p++) {
        if (pin && pin.from !== start + p) continue;
        const enter = k > 0 && p > 0 ? this.inside[start + p]! : 0;
        const lo = pin ? pin.to : start + p + 1;
        const hi = pin ? pin.to : Math.min(end, this.limit(start + p, word[k]!));
        // Der Abzug hält die Produkte langer Wörter im darstellbaren Bereich.
        for (let e = lo; e <= hi; e++) arcs.push({ k, p, q: e - start, w: Math.exp(-(enter + this.cost(start + p, e, word[k]!) - 0.4 * this.len(start + p, e)) / T) });
      }
    }
    for (let i = 0; i < size - 1; i++) skipP[i]! *= Math.exp((0.4 * this.ink.atoms[start + i]!.len) / T);
    fw[0]![0] = 1;
    let at = 0;
    for (let k = 0; k <= m; k++) {
      const row = fw[k]!;
      const free = !pins?.[k - 1];
      if (free) for (let p = 0; p + 1 < size; p++) row[p + 1]! += row[p]! * skipP[p]!;
      if (k === m) break;
      if (!pins?.[k]) for (let p = 0; p < size; p++) fw[k + 1]![p]! += row[p]! * missP[k]!;
      for (; at < arcs.length && arcs[at]!.k === k; at++) {
        const a = arcs[at]!;
        fw[k + 1]![a.q]! += row[a.p]! * a.w;
      }
    }
    bw[m]![size - 1] = 1;
    at = arcs.length - 1;
    for (let k = m; k >= 0; k--) {
      const row = bw[k]!;
      if (k < m) {
        if (!pins?.[k]) for (let p = 0; p < size; p++) row[p]! += bw[k + 1]![p]! * missP[k]!;
        for (; at >= 0 && arcs[at]!.k === k; at--) {
          const a = arcs[at]!;
          row[a.p]! += bw[k + 1]![a.q]! * a.w;
        }
      }
      if (!pins?.[k - 1]) for (let p = size - 2; p >= 0; p--) row[p]! += row[p + 1]! * skipP[p]!;
    }
    const total = fw[m]![size - 1]!;
    if (!(total > 0)) return;
    const { sum } = this.ink;
    for (const a of arcs) {
      const s = spans[a.k]!;
      if (s.from < 0) continue;
      const slack = Math.max(0.2, 0.1 * this.len(s.from, s.to));
      if (Math.abs(sum[start + a.p]! - sum[s.from]!) + Math.abs(sum[start + a.q]! - sum[s.to]!) > slack) continue;
      s.prob += (fw[a.k]![a.p]! * a.w * bw[a.k + 1]![a.q]!) / total;
    }
  }
}

export interface Placed {
  from: number;
  to: number;
  /** Abstand der Gesamtkosten zur besten Lösung, in der das Wort woanders oder gar nicht steht. */
  margin: number;
}

/** Legt die Wortfolge auf die Seite; Wörter und Tinte dürfen übersprungen werden. Gibt je Wort einmal ab. */
export function* placeWords(m: Matcher, text: readonly (readonly Letter[])[], hint: readonly (number | null)[] | null): Generator<number, (Placed | null)[]> {
  const { n, breaks, ink } = m;
  const starts: number[] = [];
  const index = new Int32Array(n + 1).fill(-1);
  for (let b = 0; b <= n; b++)
    if (breaks[b]) {
      index[b] = starts.length;
      starts.push(b);
    }
  const S = starts.length;
  const J = text.length;
  // Kosten, die Tinte zwischen zwei möglichen Wortgrenzen zu übergehen; Gestrichenes ist fast frei.
  const waste = Float64Array.from({ length: S }, (_, i) => {
    if (i + 1 === S) return 0;
    let c = 0.15;
    for (let a = starts[i]!; a < starts[i + 1]!; a++) c += m.skipInk(a);
    return c;
  });
  const lens = text.map((w) => w.reduce((s, l) => s + l.len, 0) + 0.01);
  const totalLen = lens.reduce((a, b) => a + b, 0);
  const totalInk = ink.sum[n]! || 1;
  const missing = text.map(m.skipWord);
  const relax = (row: Float64Array): void => {
    for (let i = 0; i + 1 < S; i++) row[i + 1] = Math.min(row[i + 1]!, row[i]! + waste[i]!);
  };
  const fw = Array.from({ length: J + 1 }, () => new Float64Array(S).fill(Infinity));
  const edges: { s: number; e: number; c: number }[][] = [];
  fw[0]![0] = 0;
  let done = 0;
  for (let j = 0; j < J; j++) {
    const row = fw[j]!;
    relax(row);
    const next = fw[j + 1]!;
    const list: { s: number; e: number; c: number }[] = [];
    const reach = hint ? totalInk * 0.02 + 14 : totalInk * 0.07 + 45;
    const at = hint?.[j] ?? (done / totalLen) * totalInk;
    const floor = row.reduce((a, b) => Math.min(a, b), Infinity);
    for (let i = 0; i < S - 1; i++) {
      next[i] = Math.min(next[i]!, row[i]! + missing[j]!);
      if (row[i]! - floor > totalLen || Math.abs(ink.sum[starts[i]!]! - at) > reach) continue;
      if (ink.atoms[starts[i]!]!.struck) continue;
      for (const { end, cost } of m.ends(text[j]!, starts[i]!)) {
        const e = index[end]!;
        list.push({ s: i, e, c: cost });
        if (row[i]! + cost < next[e]!) next[e] = row[i]! + cost;
      }
    }
    next[S - 1] = Math.min(next[S - 1]!, row[S - 1]! + missing[j]!);
    edges.push(list);
    done += lens[j]!;
    yield (j + 1) / J;
  }
  relax(fw[J]!);
  const bw = Array.from({ length: J + 1 }, () => new Float64Array(S).fill(Infinity));
  const relaxBack = (row: Float64Array): void => {
    for (let i = S - 2; i >= 0; i--) row[i] = Math.min(row[i]!, row[i + 1]! + waste[i]!);
  };
  bw[J]![S - 1] = 0;
  relaxBack(bw[J]!);
  for (let j = J - 1; j >= 0; j--) {
    const row = bw[j]!;
    const next = bw[j + 1]!;
    for (let i = 0; i < S; i++) row[i] = next[i]! + missing[j]!;
    for (const { s, e, c } of edges[j]!) row[s] = Math.min(row[s]!, c + next[e]!);
    relaxBack(row);
  }
  const out: (Placed | null)[] = [];
  const total = fw[J]![S - 1]!;
  const eps = 1e-6;
  let pos = 0;
  for (let j = 0; j < J; j++) {
    const next = bw[j + 1]!;
    // Vom besten Weg ausgehen: erst Tinte übergehen, dann Wort setzen oder auslassen.
    let hit: { s: number; e: number; c: number } | null = null;
    let cost = 0;
    for (let i = pos; i < S && !hit; i++) {
      const rest = bw[j]![pos]! - cost;
      hit = edges[j]!.find((x) => x.s === i && Math.abs(x.c + next[x.e]! - rest) < eps) ?? null;
      if (!hit && Math.abs(next[i]! + missing[j]! - rest) < eps) {
        pos = i;
        break;
      }
      cost += waste[i]!;
    }
    if (!hit) {
      out.push(null);
      continue;
    }
    let rival = Infinity;
    for (let i = 0; i < S; i++) rival = Math.min(rival, fw[j]![i]! + missing[j]! + next[i]!);
    for (const x of edges[j]!) if (x.s !== hit.s || x.e !== hit.e) rival = Math.min(rival, fw[j]![x.s]! + x.c + next[x.e]!);
    out.push({ from: starts[hit.s]!, to: starts[hit.e]!, margin: rival - total });
    pos = hit.e;
  }
  return out;
}
