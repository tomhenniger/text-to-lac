import { EngineError } from '../errors.ts';
import { dist, simplify } from '../geometry.ts';
import { linkStrokes } from '../linking.ts';
import { bool, flag, label as L, num, number, select, str } from '../params.ts';
import { mulberry32 } from '../rng.ts';
import type { Drawing, Point, Stroke } from '../types.ts';
import { chaikin, drawing, fit, sizeParam } from './common.ts';
import type { Generator } from './types.ts';

export const maze: Generator = {
  id: 'maze',
  label: L('Labyrinth', 'Maze'),
  hint: L('Genau ein Weg führt vom Eingang oben links zum Ausgang unten rechts.', 'Exactly one path leads from the entrance at the top left to the exit at the bottom right.'),
  category: 'pattern',
  params: [
    sizeParam(100),
    number('height', L('Höhe', 'Height'), 10, 300, 1, 100, 'mm', { v1: 'inpMazeH' }),
    number('columns', L('Spalten', 'Columns'), 5, 60, 1, 20, '', { v1: 'inpMazeCols' }),
    number('seed', L('Variante', 'Variant'), 0, 999999, 1, 1, '', { v1: 'inpMazeSeed' }),
    bool('solution', L('Lösung in Rot einzeichnen', 'Draw the solution in red'), false),
  ],
  presets: [
    { id: 'normal', label: L('Für zwischendurch', 'Quick one'), values: { size: 120, height: 120, columns: 20 } },
    { id: 'hard', label: L('Für Ausdauernde', 'For the patient'), values: { size: 180, height: 180, columns: 45, seed: 7 } },
    { id: 'kids', label: L('Für Kinder', 'For kids'), values: { size: 150, height: 110, columns: 10, seed: 3 } },
  ],
  run(p, { penWidth }) {
    const w = num(p, 'size');
    const cols = Math.round(num(p, 'columns'));
    const cell = w / cols;
    const rows = Math.max(2, Math.round(num(p, 'height') / cell));
    /** Wand über bzw. links von jeder Zelle. */
    const top = new Uint8Array((rows + 1) * cols).fill(1);
    const left = new Uint8Array(rows * (cols + 1)).fill(1);
    const seen = new Uint8Array(rows * cols);
    const rnd = mulberry32(num(p, 'seed'));
    const stack = [0];
    const from = new Int32Array(rows * cols).fill(-1);
    seen[0] = 1;
    while (stack.length) {
      const at = stack[stack.length - 1]!;
      const c = at % cols;
      const r = (at - c) / cols;
      const open = [r > 0 && at - cols, c < cols - 1 && at + 1, r < rows - 1 && at + cols, c > 0 && at - 1].flatMap((n, dir) => (n !== false && !seen[n] ? [{ n, dir }] : []));
      const next = open[Math.floor(rnd() * open.length)];
      if (!next) {
        stack.pop();
        continue;
      }
      if (next.dir === 0) top[r * cols + c] = 0;
      else if (next.dir === 1) left[r * (cols + 1) + c + 1] = 0;
      else if (next.dir === 2) top[(r + 1) * cols + c] = 0;
      else left[r * (cols + 1) + c] = 0;
      seen[next.n] = 1;
      from[next.n] = at;
      stack.push(next.n);
    }
    top[0] = 0;
    top[rows * cols + cols - 1] = 0;
    const out: Stroke[] = [];
    const runs = (n: number, wall: (i: number) => number, emit: (a: number, b: number) => void): void => {
      for (let i = 0; i < n; i++) {
        if (!wall(i)) continue;
        const from = i;
        while (i < n && wall(i)) i++;
        emit(from * cell, i * cell);
      }
    };
    for (let r = 0; r <= rows; r++) runs(cols, (c) => top[r * cols + c]!, (a, b) => out.push([[a, r * cell], [b, r * cell]]));
    for (let c = 0; c <= cols; c++) runs(rows, (r) => left[r * (cols + 1) + c]!, (a, b) => out.push([[c * cell, a], [c * cell, b]]));
    // Wände, die sich berühren, in möglichst wenigen Zügen.
    const d = drawing(linkStrokes(out, 1e-6), w, rows * cell);
    if (!flag(p, 'solution')) return d;
    const path: Stroke = [[(cols - 0.5) * cell, rows * cell]];
    for (let at = rows * cols - 1; at >= 0; at = from[at]!) path.push([((at % cols) + 0.5) * cell, (Math.floor(at / cols) + 0.5) * cell]);
    path.push([cell / 2, 0]);
    return { ...d, groups: [...d.groups, { name: 'Lösung', color: '#c8322b', strokes: [simplify(path, penWidth * 0.01)] }] };
  },
};

/** Lindenmayer-System als Zug auf dem Gitter. */
function lindenmayer(axiom: string, rules: Readonly<Record<string, string>>, rounds: number, start: Point): Stroke {
  let s = axiom;
  for (let i = 0; i < rounds; i++) s = [...s].map((c) => rules[c] ?? c).join('');
  let [x, y] = [0, 0];
  let [dx, dy] = start;
  const out: Stroke = [[0, 0]];
  for (const c of s) {
    if (c === 'F') out.push([(x += dx), (y += dy)]);
    else if (c === '+') [dx, dy] = [dy, -dx];
    else if (c === '-') [dx, dy] = [-dy, dx];
  }
  return out;
}

function dragon(rounds: number): Stroke {
  let [x, y, dx, dy] = [1, 0, 1, 0];
  const out: Stroke = [[0, 0], [1, 0]];
  for (let i = 1; i < 2 ** rounds; i++) {
    // Richtung der i-ten Faltung aus dem Bit über der niedrigsten Eins.
    [dx, dy] = ((i & -i) << 1) & i ? [-dy, dx] : [dy, -dx];
    out.push([(x += dx), (y += dy)]);
  }
  return out;
}

export const spacefill: Generator = {
  id: 'spacefill',
  label: L('Raumfüllende Kurve', 'Space-filling curve'),
  hint: L('Eine einzige Linie, die jede Stelle der Fläche besucht, ohne sich zu kreuzen.', 'A single line that visits every spot of the area without crossing itself.'),
  category: 'pattern',
  params: [
    select('type', L('Kurve', 'Curve'), [['Hilbert', 'Hilbert', 'Hilbert'], ['Moore', 'Moore (geschlossen)', 'Moore (closed)'], ['Peano', 'Peano', 'Peano'], ['Drachenkurve', 'Drachenkurve', 'Dragon curve']], 'Hilbert', { v1: 'inpSfType' }),
    sizeParam(),
    number('order', L('Ordnung', 'Order'), 1, 7, 1, 5, '', { v1: 'inpSfOrder', hint: L('Peano geht bis 5.', 'Peano goes up to 5.') }),
    bool('round', L('Ecken abrunden', 'Round the corners'), false),
  ],
  presets: [
    { id: 'hilbert', label: L('Hilbert', 'Hilbert'), values: { type: 'Hilbert', order: 5, size: 150, round: true } },
    { id: 'loop', label: L('Endlose Schleife', 'Endless loop'), values: { type: 'Moore', order: 5, size: 150 } },
    { id: 'dragon', label: L('Drache', 'Dragon'), values: { type: 'Drachenkurve', order: 5, size: 170, round: true } },
    { id: 'peano', label: L('Peano', 'Peano'), values: { type: 'Peano', order: 3, size: 150, round: true } },
  ],
  run(p) {
    const order = Math.round(num(p, 'order'));
    const size = num(p, 'size');
    const finish = (line: Stroke): Drawing => {
      if (!flag(p, 'round')) return fit([line], size);
      return fit([chaikin(line, 3, dist(line[0]!, line[line.length - 1]!) < 1e-9)], size);
    };
    const HILBERT = { L: '-RF+LFL+FR-', R: '+LF-RFR-FL+' };
    switch (str(p, 'type')) {
      case 'Moore':
        {
        const loop = lindenmayer('LFL+F+LFL', HILBERT, order - 1, [0, -1]);
        return finish([...loop, [...loop[0]!]]);
      }
      case 'Peano':
        return finish(lindenmayer('X', { X: 'XFYFX+F+YFXFY-F-XFYFX', Y: 'YFXFY-F-XFYFX+F+YFXFY' }, Math.min(order, 5), [1, 0]));
      case 'Drachenkurve':
        return finish(dragon(order + 6));
      default:
        return finish(lindenmayer('L', HILBERT, order, [1, 0]));
    }
  },
};

export const spiro: Generator = {
  id: 'spiro',
  label: L('Spirograph', 'Spirograph'),
  hint: L('Zahnräder, Schwingungen und Rosetten wie auf Banknoten, immer in einem einzigen Strich.', 'Gears, oscillations and rosettes as on banknotes, always in one single stroke.'),
  category: 'pattern',
  params: [
    select('type', L('Kurve', 'Curve'), [['spiro', 'Spirograph (Hypotrochoide)', 'Spirograph (hypotrochoid)'], ['lissa', 'Lissajous-Figur', 'Lissajous figure'], ['guil', 'Guilloché (Banknoten-Rosette)', 'Guilloché (banknote rosette)']], 'spiro', { v1: 'inpSpType' }),
    sizeParam(),
    number('a', L('Parameter A', 'Parameter A'), 1, 200, 1, 96, '', { v1: 'inpSpA' }),
    number('b', L('Parameter B', 'Parameter B'), 1, 200, 1, 53, '', { v1: 'inpSpB' }),
    number('c', L('Parameter C', 'Parameter C'), 1, 200, 1, 36, '', { v1: 'inpSpC' }),
    number('turns', L('Umläufe', 'Turns'), 1, 400, 1, 60, '', { v1: 'inpSpTurns' }),
    number('detail', L('Punkte', 'Points'), 500, 12000, 500, 8000, '', { v1: 'inpSpDetail', hint: L('Wenige Punkte ergeben eckige Muster.', 'Few points give angular patterns.') }),
  ],
  presets: [
    { id: 'classic', label: L('Klassisch', 'Classic'), values: { type: 'spiro', a: 96, b: 53, c: 36, turns: 60, detail: 8000, size: 160 } },
    { id: 'rosette', label: L('Banknoten-Rosette', 'Banknote rosette'), values: { type: 'guil', a: 12, b: 5, c: 38, turns: 20, detail: 8000, size: 160 } },
    { id: 'weave', label: L('Lissajous-Netz', 'Lissajous net'), values: { type: 'lissa', a: 13, b: 12, c: 50, turns: 13, detail: 4000, size: 150 } },
    { id: 'star', label: L('Stern', 'Star'), values: { type: 'spiro', a: 105, b: 64, c: 64, turns: 64, detail: 9000, size: 160 } },
  ],
  run(p, { penWidth }) {
    const [a, b, c] = [num(p, 'a'), num(p, 'b'), num(p, 'c')];
    const type = str(p, 'type');
    const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
    // Nach so vielen Umläufen schließt sich die Figur; weiter zu fahren hieße nur, dieselbe Linie nachzuziehen.
    const closed = [a, b].every(Number.isInteger) ? { spiro: b / gcd(a, b), lissa: Math.max(a, b) / gcd(a, b), guil: 100 / gcd(100, b) }[type]! : Infinity;
    const wanted = num(p, 'turns');
    // Mit wenigen Punkten je Umlauf ist das Eckige gewollt, dann bleibt alles, wie es war.
    const rounds = num(p, 'detail') / wanted >= 40 ? Math.min(wanted, closed) : wanted;
    const turns = 2 * Math.PI * rounds;
    const at = (t: number): Point => {
      if (type === 'spiro') return [(a - b) * Math.cos(t) + c * Math.cos(((a - b) / b) * t), (a - b) * Math.sin(t) - c * Math.sin(((a - b) / b) * t)];
      if (type === 'lissa') return [Math.sin((a * t) / Math.max(a, b) + (c / 100) * Math.PI), Math.sin((b * t) / Math.max(a, b))];
      const r = 100 + c * Math.cos(a * t);
      return [r * Math.cos(t * (1 + b / 100)), r * Math.sin(t * (1 + b / 100))];
    };
    const detail = Math.ceil((num(p, 'detail') * rounds) / wanted);
    const raw = Array.from({ length: detail + 1 }, (_, i) => at((turns * i) / detail));
    const d = fit([raw], num(p, 'size'));
    if (Math.max(...raw.map((q) => Math.hypot(q[0] - raw[0]![0], q[1] - raw[0]![1]))) < 1e-6) throw new EngineError('spiro-point', { de: 'Mit diesen Werten bleibt die Kurve ein Punkt. Ändere A, B oder C.', en: 'With these values the curve is a single point. Change A, B or C.' });
    return { ...d, groups: d.groups.map((g) => ({ ...g, strokes: g.strokes.map((s) => simplify(s, Math.min(0.02, penWidth * 0.1))) })) };
  },
};
