import type { AlignResult, Piece } from '../../../src/engine/align/types.ts';
import type { Page } from './writer.ts';

/**
 * Richtig heißt: Das Stück trägt fast nur Tinte einer geschriebenen Ausgabe genau dieses Zeichens (mind. 90 %)
 * und fast deren ganze Tinte (mind. 85 %), und sie ist nicht gestrichen.
 * Wo der Stift durchläuft, ist die Grenze Ansichtssache: Verbindungslinien zählen nicht mit, ebenso wenig bis zu
 * 0,7 x-Höhen beiderseits der wahren Grenze, solange die Linie dort in einem Zug nach rechts und ohne Wende nach
 * oben oder unten läuft (also der Auf- oder Abstrich, der beide Buchstaben verbindet). `strict` lässt nur 0,3 zu.
 */
export interface Score {
  /** Zeichen der Vorlage, die wirklich auf dem Blatt stehen. */
  written: number;
  found: number;
  foundRight: number;
  sure: number;
  sureRight: number;
  sureStrict: number;
  wrong: { word: number; letter: number; char: string; got: string; purity: number; share: number; confidence: number }[];
}

const TOLERANCE = 0.7;
const STRICT = 0.3;
const PURE = 0.9;
const WHOLE = 0.85;

/** Punkte, die an einer Verbindung hängen und keinem der beiden Buchstaben fest gehören. */
function openInk(s: Page['strokes'][number], limit: number): Uint8Array {
  const out = new Uint8Array(s.points.length);
  const n = s.points.length;
  const dir = Math.sign(s.points[n - 1]![0] - s.points[0]![0]) || 1;
  const walk = (from: number, step: 1 | -1): void => {
    let len = 0;
    let far = s.points[from]![1];
    let up = 0;
    for (let i = from; i + step >= 0 && i + step < n; i += step) {
      const [a, b] = [s.points[i]!, s.points[i + step]!];
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > limit || (b[0] - a[0]) * step * dir < -0.02) break;
      const dy = b[1] - far;
      if (!up && Math.abs(dy) > 0.12) up = Math.sign(dy);
      if (up && dy * up > 0) far = b[1];
      if (up && dy * up < -0.12) break;
      out[step > 0 ? i + 1 : i] = 1;
    }
  };
  for (let i = 1; i < n; i++) {
    const [a, b] = [s.owner[i - 1]!, s.owner[i]!];
    if (a === b) continue;
    if (a >= 0) walk(i - 1, -1);
    if (b >= 0) walk(i, 1);
  }
  return out;
}

export function judge(page: Page, strict = false): (pieces: readonly Piece[], char: string) => { right: boolean; got: string; purity: number; share: number } {
  const total = new Float64Array(page.instances.length);
  const open = page.strokes.map((s) => openInk(s, (strict ? STRICT : TOLERANCE) * page.xHeight));
  const runs = page.strokes.map((s, k) => {
    let at = 0;
    return s.points.map((p, i) => {
      if (i) {
        const d = Math.hypot(p[0] - s.points[i - 1]![0], p[1] - s.points[i - 1]![1]);
        at += d;
        const o = s.owner[i]!;
        if (o >= 0 && !open[k]![i]) total[o]! += d;
      }
      return at;
    });
  });
  return (pieces, char) => {
    const mine = new Map<number, number>();
    let all = 0;
    for (const p of pieces) {
      const s = page.strokes[p.stroke]!;
      const run = runs[p.stroke]!;
      for (let i = 1; i < run.length; i++) {
        const mid = (run[i]! + run[i - 1]!) / 2;
        const o = s.owner[i]!;
        if (mid < p.from || mid > p.to || o < 0 || open[p.stroke]![i]) continue;
        const d = run[i]! - run[i - 1]!;
        mine.set(o, (mine.get(o) ?? 0) + d);
        all += d;
      }
    }
    let top = -1;
    for (const [o, d] of mine) if (top < 0 || d > mine.get(top)!) top = o;
    if (top < 0) return { right: false, got: '∅', purity: 0, share: 0 };
    const inst = page.instances[top]!;
    const purity = mine.get(top)! / all;
    const share = mine.get(top)! / total[top]!;
    return { right: inst.char === char && !inst.struck && purity >= PURE && share >= WHOLE, got: inst.struck ? `~${inst.char}` : inst.char, purity, share };
  };
}

export function score(page: Page, result: AlignResult): Score {
  const check = judge(page);
  const hard = judge(page, true);
  const there = new Set(page.instances.filter((i) => !i.struck).map((i) => i.word));
  const out: Score = { written: 0, found: 0, foundRight: 0, sure: 0, sureRight: 0, sureStrict: 0, wrong: [] };
  result.words.forEach((w, word) => {
    if (there.has(word)) out.written += w.letters.length;
    w.letters.forEach((l, letter) => {
      if (!l.pieces.length) return;
      const v = check(l.pieces, l.char);
      out.found++;
      if (v.right) out.foundRight++;
      const sure = l.status === 'sure' || l.status === 'confirmed';
      if (sure) out.sure++;
      if (sure && v.right) out.sureRight++;
      if (sure && hard(l.pieces, l.char).right) out.sureStrict++;
      if (!v.right) out.wrong.push({ word, letter, char: l.char, got: v.got, purity: v.purity, share: v.share, confidence: l.confidence });
    });
  });
  return out;
}
