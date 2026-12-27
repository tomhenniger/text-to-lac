import type { Mark } from './ink.ts';

export interface Slot {
  /** Mitte des Buchstabens, dessen Punkte gesucht werden. */
  u: number;
  need: 1 | 2;
}
export interface Dotted {
  marks: Mark[];
  /** Abstand zur üblichen Lage in x-Höhen. */
  off: number;
}

/**
 * Verteilt die Punkte einer Zeile auf die Buchstaben, die welche brauchen. Die Reihenfolge bleibt erhalten;
 * so stört es nicht, dass nachgesetzte Punkte oft ein Stück zu weit rechts landen.
 */
export function assignMarks(slots: readonly Slot[], marks: readonly Mark[], bias: number): (Dotted | null)[] {
  const S = slots.length;
  const M = marks.length;
  const best = Array.from({ length: S + 1 }, () => new Float64Array(M + 1).fill(Infinity));
  const take = Array.from({ length: S + 1 }, () => new Int8Array(M + 1));
  best[0]!.fill(0);
  const LOST = 1;
  const SPARE = 0.35;
  for (let m = 1; m <= M; m++) best[0]![m] = m * SPARE;
  const off = (s: Slot, u: number): number => Math.abs(u - s.u - bias);
  for (let s = 1; s <= S; s++)
    for (let m = 0; m <= M; m++) {
      const slot = slots[s - 1]!;
      const options: [number, number][] = [[best[s - 1]![m]! + LOST * slot.need ** 0.5, 0]];
      if (m) options.push([best[s]![m - 1]! + SPARE, -1]);
      if (m && off(slot, marks[m - 1]!.u) < 1) options.push([best[s - 1]![m - 1]! + off(slot, marks[m - 1]!.u) + (slot.need === 2 ? 0.3 : 0), 1]);
      if (m > 1 && slot.need === 2) {
        const [a, b] = [marks[m - 2]!, marks[m - 1]!];
        const d = off(slot, (a.u + b.u) / 2);
        if (d < 1 && b.u - a.u < 0.95) options.push([best[s - 1]![m - 2]! + d, 2]);
      }
      for (const [c, t] of options)
        if (c < best[s]![m]!) {
          best[s]![m] = c;
          take[s]![m] = t;
        }
    }
  const out: (Dotted | null)[] = slots.map(() => null);
  let m = M;
  for (let s = S; s > 0; ) {
    const t = take[s]![m]!;
    if (t < 0) {
      m--;
      continue;
    }
    if (t > 0) {
      const mine = marks.slice(m - t, m);
      out[s - 1] = { marks: mine, off: off(slots[s - 1]!, mine.reduce((a, x) => a + x.u, 0) / t) };
      m -= t;
    }
    s--;
  }
  return out;
}
