import { EngineError } from '../errors.ts';
import { type Box, clipStroke, mapStrokes, resample } from '../geometry.ts';
import type { Lettering } from '../lettering.ts';
import { thicken } from '../linking.ts';
import { layOver, type Shape } from '../overlap.ts';
import { bool, flag, label as L, num, number, str, text } from '../params.ts';
import type { Point, Stroke } from '../types.ts';
import { decimal, decimalParam, drawing, sizeParam } from './common.ts';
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
  hint: L('Rechnet mit + − · / ^, sin, cos, tan, sqrt, exp, ln, abs und mehr.', 'Understands + − · / ^, sin, cos, tan, sqrt, exp, ln, abs and more.'),
  category: 'paper',
  params: [
    text('formula', L('y = f(x)', 'y = f(x)'), 'sin(x)', { v1: 'inpFxExpr', maxLength: 200 }),
    number('from', L('x von', 'x from'), -10000, 10000, 0.5, -6.28, '', { v1: 'inpFxXmin' }),
    number('to', L('x bis', 'x to'), -10000, 10000, 0.5, 6.28, '', { v1: 'inpFxXmax' }),
    sizeParam(),
    bool('axes', L('Achsen, Gitter und Teilstriche', 'Axes, grid and ticks'), true, { v1: 'inpFxAxes' }),
    bool('numbers', L('Achsen beschriften', 'Label the axes'), true, { visibleIf: { key: 'axes', in: [true] } }),
    decimalParam({ visibleIf: { key: 'axes', in: [true] } }),
    number('weight', L('Strichstärke des Graphen', 'Graph weight'), 1, 3, 1, 3, '×'),
  ],
  presets: [
    { id: 'sine', label: L('Sinus', 'Sine'), values: { formula: 'sin(x)', from: -6.5, to: 6.5, size: 180 } },
    { id: 'parabola', label: L('Parabel', 'Parabola'), values: { formula: '0.5x^2-2', from: -4, to: 4, size: 130 } },
    { id: 'beat', label: L('Gedämpfte Schwingung', 'Damped oscillation'), values: { formula: 'exp(-x/5)*cos(4x)', from: 0, to: 14, size: 190 } },
    { id: 'tangent', label: L('Tangens', 'Tangent'), values: { formula: 'tan(x)', from: -4.5, to: 4.5, size: 130 } },
  ],
  run(p, { penWidth, lettering }) {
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
    const labels: { x: number; y: number; text: string; below: boolean }[] = [];
    if (flag(p, 'axes')) {
      const [gx, gy] = [gridStep(x1 - x0, Math.max(3, Math.min(10, w / 13))), gridStep(hi - lo, Math.max(2, Math.min(8, h / 11)))];
      const ticks = (a: number, b: number, g: number): number[] => Array.from({ length: Math.max(0, Math.floor(b / g + 1e-9) - Math.ceil(a / g - 1e-9) + 1) }, (_, k) => (Math.ceil(a / g - 1e-9) + k) * g);
      const tick = Math.min(w, h) * 0.012;
      const vertical = ticks(x0, x1, gx);
      const horizontal = ticks(lo, hi, gy);
      if (flag(p, 'numbers')) {
        const name = (v: number, step: number): string => decimal(v.toFixed(Math.max(0, -Math.floor(Math.log10(step) + 1e-9))), p);
        const foot = Math.max(0, Math.min(h, Y(0)));
        const side = Math.max(0, Math.min(w, X(0)));
        for (const v of vertical) if (Math.abs(v) > gx / 2) labels.push({ x: X(v), y: foot, text: name(v, gx), below: true });
        for (const v of horizontal) if (Math.abs(v) > gy / 2) labels.push({ x: side, y: Y(v), text: name(v, gy), below: false });
      }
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
    const curve: Stroke[] = [];
    let cur: Stroke = [];
    const flush = (): void => {
      if (cur.length > 1) curve.push(...clipStroke(cur, { minX: 0, minY: 0, maxX: w, maxY: h }));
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
    const graph = thicken(curve, Math.round(num(p, 'weight')), penWidth);
    return drawing([...graph, ...annotate(labels, out, curve, w, h, penWidth, lettering)], w, h);
  },
};

/** Setzt Zahlen an die Achsen. Gitterlinien weichen ihnen aus; wo der Graph verläuft oder kein Platz ist, entfällt die Zahl. */
function annotate(labels: readonly { x: number; y: number; text: string; below: boolean }[], grid: readonly Stroke[], curve: readonly Stroke[], w: number, h: number, pen: number, lettering: Lettering): Stroke[] {
  const cap = Math.max(2, Math.min(3.2, w / 45));
  const air = pen + 0.5;
  const shapes: Shape[] = [];
  const line = resampled(curve);
  const taken: Box[] = [];
  for (const q of labels) {
    const set = lettering(q.text, cap);
    const [x, y] = q.below ? [q.x - set.width / 2, q.y + 1.6] : [q.x - set.width - 1.6, q.y - cap / 2];
    // Am Rand steht die Zahl auf der anderen Seite der Achse.
    const px = q.below ? x : x < 0 ? q.x + 1.6 : x;
    const py = q.below && y + cap > h ? q.y - 1.6 - cap : y;
    const box: Box = { minX: px - air, minY: py - air, maxX: px + set.width + air, maxY: py + cap + air };
    const hits = (b: Box): boolean => b.minX < box.maxX && b.maxX > box.minX && b.minY < box.maxY && b.maxY > box.minY;
    if (box.minX < -air || box.minY < -air || box.maxX > w + air || box.maxY > h + air || taken.some(hits)) continue;
    if (line.some(([a, b]) => a > box.minX && a < box.maxX && b > box.minY && b < box.maxY)) continue;
    taken.push(box);
    shapes.push({ lines: mapStrokes(set.strokes, ([a, b]) => [a + px, b + py]), cover: [[box.minX, box.minY], [box.maxX, box.minY], [box.maxX, box.maxY], [box.minX, box.maxY], [box.minX, box.minY]] });
  }
  return layOver([...shapes, { lines: grid }], 0.5, pen * 2);
}
const resampled = (lines: readonly Stroke[]): Point[] => lines.flatMap((s) => resample(s, 0.4));
