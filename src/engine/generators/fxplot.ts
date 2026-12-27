import { EngineError } from '../errors.ts';
import { clipStroke } from '../geometry.ts';
import { bool, flag, label as L, num, number, str, text } from '../params.ts';
import type { Point, Stroke } from '../types.ts';
import { drawing, sizeParam } from './common.ts';
import type { Generator } from './types.ts';

type Fn = (x: number) => number;

const FUNCTIONS: ReadonlyMap<string, Fn> = new Map<string, Fn>([
  ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan], ['asin', Math.asin], ['acos', Math.acos], ['atan', Math.atan], ['sinh', Math.sinh], ['cosh', Math.cosh], ['tanh', Math.tanh],
  ['exp', Math.exp], ['ln', Math.log], ['log', Math.log10], ['sqrt', Math.sqrt], ['abs', Math.abs], ['floor', Math.floor], ['ceil', Math.ceil], ['round', Math.round], ['sign', Math.sign],
]);

const NAMES = [...FUNCTIONS.keys(), 'pi', 'e', 'x'].sort((a, b) => b.length - a.length);

const fail = (de: string, en: string): never => {
  throw new EngineError('formula', { de, en });
};

/** Übersetzt einen Ausdruck in x. Rekursiver Abstieg über eine feste Liste von Funktionen, kein eval. */
export function parseFormula(source: string): Fn {
  // „1,5“ meint im Deutschen 1.5; mehrere Argumente gibt es nicht.
  const s = source.toLowerCase().replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, '').replaceAll('·', '*').replaceAll('−', '-').replaceAll('π', 'pi');
  let i = 0;
  const sum = (): Fn => {
    let v = product();
    while (s[i] === '+' || s[i] === '-') {
      const sign = s[i++] === '+' ? 1 : -1;
      const a = v;
      const b = product();
      v = (x) => a(x) + sign * b(x);
    }
    return v;
  };
  const product = (): Fn => {
    let v = signed();
    for (;;) {
      const a = v;
      if (s[i] === '*') {
        i++;
        const b = signed();
        v = (x) => a(x) * b(x);
      } else if (s[i] === '/') {
        i++;
        const b = signed();
        v = (x) => a(x) / b(x);
      } else if (/[a-z(]/.test(s[i] ?? '')) {
        const b = power();
        v = (x) => a(x) * b(x);
      } else return v;
    }
  };
  const signed = (): Fn => {
    if (s[i] === '-') {
      i++;
      const v = signed();
      return (x) => -v(x);
    }
    if (s[i] === '+') i++;
    return power();
  };
  const power = (): Fn => {
    const base = atom();
    if (s[i] !== '^') return base;
    i++;
    const e = signed();
    return (x) => base(x) ** e(x);
  };
  const bracket = (): Fn => {
    i++;
    const v = sum();
    if (s[i] !== ')') fail('Eine Klammer „)“ fehlt.', 'A closing bracket “)” is missing.');
    i++;
    return v;
  };
  const atom = (): Fn => {
    const rest = s.slice(i);
    if (rest.startsWith('(')) return bracket();
    const n = /^(\d+\.?\d*|\.\d+)/.exec(rest)?.[0];
    if (n) {
      i += n.length;
      const v = Number(n);
      return () => v;
    }
    // Auch „x sin(x)“ und „2pi x“ gelten: Der längste bekannte Name am Anfang zählt.
    const name = NAMES.find((k) => rest.startsWith(k)) ?? /^[a-z]+/.exec(rest)?.[0];
    if (!name) return fail(rest ? `„${rest[0]}“ passt hier nicht.` : 'Der Ausdruck ist unvollständig.', rest ? `“${rest[0]}” does not fit here.` : 'The expression is incomplete.');
    i += name.length;
    if (name === 'x') return (x) => x;
    if (name === 'pi') return () => Math.PI;
    if (name === 'e') return () => Math.E;
    const f = FUNCTIONS.get(name);
    if (!f) return fail(`„${name}“ ist unbekannt.`, `“${name}” is unknown.`);
    if (s[i] !== '(') fail(`Nach „${name}“ fehlt eine Klammer.`, `“${name}” needs a bracket.`);
    const arg = bracket();
    return (x) => f(arg(x));
  };
  const v = sum();
  if (i < s.length) fail(`„${s[i]}“ passt hier nicht.`, `“${s[i]}” does not fit here.`);
  return v;
}

const gridStep = (span: number, target: number): number => {
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
};

/** Bleibt der Sprung zwischen a und b, egal wie nah man hinsieht? Dann reißt der Graph dort. */
function breaks(f: Fn, a: number, b: number): boolean {
  let [ya, yb] = [f(a), f(b)];
  const jump = Math.abs(yb - ya);
  for (let k = 0; k < 30; k++) {
    const m = (a + b) / 2;
    const ym = f(m);
    if (!Number.isFinite(ym)) return true;
    if (Math.abs(ym - ya) > Math.abs(yb - ym)) [b, yb] = [m, ym];
    else [a, ya] = [m, ym];
  }
  return Math.abs(yb - ya) > jump / 2;
}

export const fxplot: Generator = {
  id: 'fxplot',
  label: L('Funktionsgraph', 'Function graph'),
  params: [
    text('formula', L('y = f(x)', 'y = f(x)'), 'sin(x)', { v1: 'inpFxExpr', maxLength: 200 }),
    number('from', L('x von', 'x from'), -10000, 10000, 0.5, -6.28, '', { v1: 'inpFxXmin' }),
    number('to', L('x bis', 'x to'), -10000, 10000, 0.5, 6.28, '', { v1: 'inpFxXmax' }),
    sizeParam(),
    bool('axes', L('Achsen, Gitter und Teilstriche', 'Axes, grid and ticks'), true, { v1: 'inpFxAxes' }),
  ],
  run(p) {
    const [x0, x1] = [num(p, 'from'), num(p, 'to')];
    if (!(x1 - x0 > 1e-6)) fail('„x bis“ muss größer sein als „x von“.', '“x to” must be greater than “x from”.');
    const f = parseFormula(str(p, 'formula'));
    const N = 1500;
    const xs = Array.from({ length: N + 1 }, (_, k) => x0 + ((x1 - x0) * k) / N);
    const ys = xs.map(f);
    const sorted = ys.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) fail('Die Funktion hat in diesem Bereich keine Werte.', 'The function has no values in this range.');
    const q = (t: number): number => sorted[Math.round(t * (sorted.length - 1))]!;
    let [lo, hi] = [q(0.02), q(0.98)];
    const [min, max] = [q(0), q(1)];
    // Polstellen sollen den Graphen nicht platt drücken: nur bei Ausreißern gilt der mittlere Bereich.
    if (hi - lo < 1e-9) [lo, hi] = [min - 1, max + 1];
    else if (max - min <= (hi - lo) * 4) [lo, hi] = [min, max];
    const pad = (hi - lo) * 0.05;
    lo -= pad;
    hi += pad;
    const w = num(p, 'size');
    const h = Math.min(w * 1.5, Math.max(w * 0.25, (w * (hi - lo)) / (x1 - x0)));
    const X = (x: number): number => ((x - x0) / (x1 - x0)) * w;
    const Y = (y: number): number => ((hi - y) / (hi - lo)) * h;
    const out: Stroke[] = [];
    if (flag(p, 'axes')) {
      const [gx, gy] = [gridStep(x1 - x0, 10), gridStep(hi - lo, 8)];
      const ticks = (a: number, b: number, g: number): number[] => Array.from({ length: Math.max(0, Math.floor(b / g + 1e-9) - Math.ceil(a / g - 1e-9) + 1) }, (_, k) => (Math.ceil(a / g - 1e-9) + k) * g);
      const tick = Math.min(w, h) * 0.012;
      const vertical = ticks(x0, x1, gx);
      const horizontal = ticks(lo, hi, gy);
      for (const g of vertical) out.push([[X(g), 0], [X(g), h]]);
      for (const g of horizontal) out.push([[0, Y(g)], [w, Y(g)]]);
      if (x0 <= 0 && x1 >= 0) {
        out.push([[X(0), 0], [X(0), h]]);
        for (const g of horizontal) out.push([[Math.max(0, X(0) - tick), Y(g)], [Math.min(w, X(0) + tick), Y(g)]]);
      }
      if (lo <= 0 && hi >= 0) {
        out.push([[0, Y(0)], [w, Y(0)]]);
        for (const g of vertical) out.push([[X(g), Math.max(0, Y(0) - tick)], [X(g), Math.min(h, Y(0) + tick)]]);
      }
    }
    const far = (hi - lo) * 50;
    let cur: Stroke = [];
    const flush = (): void => {
      if (cur.length > 1) out.push(...clipStroke(cur, { minX: 0, minY: 0, maxX: w, maxY: h }));
      cur = [];
    };
    for (let k = 0; k <= N; k++) {
      const y = ys[k]!;
      if (!Number.isFinite(y)) {
        flush();
        continue;
      }
      if (cur.length && Math.abs(y - ys[k - 1]!) > (hi - lo) * 0.01 && breaks(f, xs[k - 1]!, xs[k]!)) flush();
      const pt: Point = [X(xs[k]!), Y(Math.max(lo - far, Math.min(hi + far, y)))];
      cur.push(pt);
    }
    flush();
    return drawing(out, w, h);
  },
};
