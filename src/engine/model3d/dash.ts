import { dist, lerp, strokeLength } from '../geometry.ts';
import type { Point, Stroke } from '../types.ts';

/** Teilt an Ecken ab 25°, damit jede Kante für sich mit einem Strich beginnt und endet. */
function atCorners(s: Stroke): Stroke[] {
  const out: Stroke[] = [];
  let cur: Stroke = [s[0]!];
  for (let i = 1; i < s.length; i++) {
    cur.push(s[i]!);
    if (i === s.length - 1) break;
    const [a, b, c] = [s[i - 1]!, s[i]!, s[i + 1]!];
    const cos = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (dist(a, b) * dist(b, c) || 1);
    if (cos < 0.906) {
      out.push(cur);
      cur = [b];
    }
  }
  out.push(cur);
  return out;
}

export const dashStroke = (s: Stroke, pattern: readonly number[]): Stroke[] => atCorners(s).flatMap((p) => dashRun(p, pattern));

/** Zerlegt einen Strich nach einem Muster aus Strich, Lücke, Strich, Lücke … und passt es so an, dass er mit einem Strich endet. */
function dashRun(s: Stroke, pattern: readonly number[]): Stroke[] {
  const total = strokeLength(s);
  const period = pattern.reduce((a, b) => a + b, 0);
  const first = pattern[0]!;
  if (total < first * 1.5) return [s];
  const k = total / (Math.max(1, Math.round((total - first) / period)) * period + first);
  const out: Stroke[] = [];
  let phase = 0;
  let left = first * k;
  let cur: Stroke = [s[0]!];
  for (let i = 1; i < s.length; i++) {
    let a = s[i - 1]!;
    const b = s[i]!;
    let l = dist(a, b);
    while (l > left) {
      const p = lerp(a, b, left / l);
      if (phase % 2 === 0) out.push([...cur, p]);
      cur = [p];
      l -= left;
      a = p;
      phase = (phase + 1) % pattern.length;
      left = pattern[phase]! * k;
    }
    left -= l;
    if (phase % 2 === 0 && l > 0) cur.push(b);
  }
  if (phase % 2 === 0 && cur.length > 1 && strokeLength(cur) > 1e-6) out.push(cur);
  return out;
}

/** Merkt sich, wo schon Tinte liegt, damit nichts zweimal über dieselbe Stelle gezogen wird. */
export class InkMap {
  readonly #cells = new Set<number>();
  readonly #size: number;
  constructor(size: number) {
    this.#size = size;
  }
  #key(x: number, y: number): number {
    return (Math.round(x / this.#size) + 0x100000) * 0x200000 + Math.round(y / this.#size) + 0x100000;
  }
  *#walk(s: Stroke): Iterable<Point> {
    for (let i = 1; i < s.length; i++) {
      const n = Math.max(1, Math.ceil(dist(s[i - 1]!, s[i]!) / (this.#size * 0.5)));
      for (let k = 0; k <= n; k++) yield lerp(s[i - 1]!, s[i]!, k / n);
    }
  }
  add(s: Stroke): void {
    for (const [x, y] of this.#walk(s)) this.#cells.add(this.#key(x, y));
  }
  has([x, y]: Point): boolean {
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (this.#cells.has(this.#key(x + u * this.#size, y + v * this.#size))) return true;
    return false;
  }
  /** Teile des Strichs, unter denen noch keine Tinte liegt. */
  fresh(s: Stroke, least: number): Stroke[] {
    const out: Stroke[] = [];
    let cur: Stroke = [];
    for (const p of this.#walk(s)) {
      if (!this.has(p)) cur.push(p);
      else {
        if (cur.length > 1) out.push(cur);
        cur = [];
      }
    }
    if (cur.length > 1) out.push(cur);
    return out.filter((q) => strokeLength(q) >= least);
  }
}
