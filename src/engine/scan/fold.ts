import { dist, strokeLength } from '../geometry.ts';
import { distToSegment } from '../edit.ts';
import type { Point, Stroke } from '../types.ts';

const thereAndBack = (s: Stroke): Stroke => [...s, ...s.slice(0, -1).reverse()];

/** Stelle auf `s`, die `p` berührt: Abschnitt und Punkt, sonst null. Enden zählen nicht als Mitte. */
function contact(s: Stroke, p: Point, reach: number): { at: number; q: Point } | null {
  let best = reach;
  let hit: { at: number; q: Point } | null = null;
  for (let i = 1; i < s.length; i++) {
    const [a, b] = [s[i - 1]!, s[i]!];
    const d = distToSegment(p, a, b);
    if (d >= best) continue;
    const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2)) : 0;
    const q: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (dist(q, s[0]!) < reach || dist(q, s[s.length - 1]!) < reach) continue;
    best = d;
    hit = { at: i, q };
  }
  return hit;
}

/**
 * Kurze Ansätze wie Serifen schreibt die Hand mit, ohne abzusetzen: hin und auf derselben Linie zurück.
 * Hängt ein kurzer Strich an einem anderen, wird er zum Umweg darin, statt den Stift eigens zu heben.
 * Längen in der Einheit der Striche: `reach` gilt noch als Berührung, `maxBar` als Querstrich am Ende eines
 * anderen Strichs, `maxSpur` als Ansatz in seiner Mitte.
 */
export function foldStubs(input: readonly Stroke[], reach: number, maxBar: number, maxSpur: number): Stroke[] {
  const strokes = [...input];
  for (;;) {
    let done = true;
    const order = strokes.map((_, i) => i).sort((a, b) => strokeLength(strokes[a]!) - strokeLength(strokes[b]!));
    outer: for (const i of order) {
      const s = strokes[i]!;
      const length = strokeLength(s);
      if (length > Math.max(maxBar, maxSpur)) break;
      for (const k of order) {
        if (k === i || strokeLength(strokes[k]!) < length) continue;
        const t = strokes[k]!;
        // Querstrich am Ende eines Strichs (Serife): erst die kurze Seite und zurück, dann die lange.
        if (length <= maxBar)
          for (const atEnd of [true, false]) {
            const path = atEnd ? t : [...t].reverse();
            const c = contact(s, path[path.length - 1]!, reach);
            if (!c) continue;
            const left: Stroke = [c.q, ...s.slice(0, c.at).reverse()];
            const right: Stroke = [c.q, ...s.slice(c.at)];
            const [short, long] = strokeLength(left) < strokeLength(right) ? [left, right] : [right, left];
            const joined: Stroke = [...path, ...thereAndBack(short), ...long.slice(1)];
            strokes[k] = atEnd ? joined : joined.reverse();
            strokes.splice(i, 1);
            done = false;
            break outer;
          }
        if (length <= maxSpur)
          for (const out of [s, [...s].reverse()]) {
            const c = contact(t, out[0]!, reach);
            if (!c) continue;
            strokes[k] = [...t.slice(0, c.at), c.q, ...thereAndBack(out), c.q, ...t.slice(c.at)];
            strokes.splice(i, 1);
            done = false;
            break outer;
          }
      }
    }
    if (done) return strokes;
  }
}
