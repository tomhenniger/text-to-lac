import { type Box, clipSegment, mapStrokes } from '../geometry.ts';
import { bool, flag, label as L, num, number, select, str } from '../params.ts';
import type { Point, Stroke } from '../types.ts';
import { decimal, decimalParam, drawing, sizeParam } from './common.ts';
import type { Generator } from './types.ts';

const DOT = 0.15;

export const paper: Generator = {
  id: 'paper',
  label: L('Papier und Raster', 'Paper and grids'),
  hint: L('Punktraster, Karo, Noten- oder Schreiblinien für ein leeres Blatt.', 'Dot grid, squares, staves or writing lines for a blank sheet.'),
  category: 'paper',
  params: [
    select('type', L('Art', 'Type'), [['dots', 'Punktraster', 'Dot grid'], ['lines', 'Linien', 'Lines'], ['karo', 'Karo', 'Squares'], ['iso', 'Isometrisch', 'Isometric'], ['noten', 'Notenlinien', 'Music staves'], ['guide', 'Schreiblinien (Kalligrafie)', 'Writing guides (calligraphy)'], ['mm', 'Millimeterpapier', 'Graph paper']], 'dots', { v1: 'inpPaperType' }),
    sizeParam(),
    number('height', L('Höhe', 'Height'), 10, 300, 1, 200, 'mm', { v1: 'inpPaperH' }),
    number('spacing', L('Abstand', 'Spacing'), 1, 20, 0.5, 5, 'mm', { v1: 'inpPaperSpace' }),
  ],
  presets: [
    { id: 'journal', label: L('Bullet Journal', 'Bullet journal'), values: { type: 'dots', size: 148, height: 210, spacing: 5 } },
    { id: 'music', label: L('Notenblatt', 'Music sheet'), values: { type: 'noten', size: 180, height: 240, spacing: 2 } },
    { id: 'guide', label: L('Schreibübung', 'Writing practice'), values: { type: 'guide', size: 180, height: 240, spacing: 6 } },
    { id: 'iso', label: L('Isometrie', 'Isometric'), values: { type: 'iso', size: 180, height: 180, spacing: 6 } },
  ],
  run(p, { penWidth }) {
    const w = num(p, 'size');
    const h = num(p, 'height');
    const gap = num(p, 'spacing');
    const type = str(p, 'type');
    const out: Stroke[] = [];
    const steps = (to: number, from = gap, by = gap): number[] => Array.from({ length: Math.max(0, Math.floor((to - from) / by + 1e-6) + 1) }, (_, i) => from + i * by);
    const inner = (to: number): number[] => steps(to).filter((v) => v < to - 1e-6);
    const across = (y: number): number => out.push([[0, y], [w, y]]);
    const down = (x: number): number => out.push([[x, 0], [x, h]]);
    if (type === 'dots') for (const y of inner(h)) for (const x of inner(w)) out.push([[x - DOT, y], [x + DOT, y]]);
    else if (type === 'lines') inner(h).forEach(across);
    else if (type === 'karo') {
      inner(h).forEach(across);
      inner(w).forEach(down);
    } else if (type === 'iso') {
      inner(w).forEach(down);
      const box: Box = { minX: 0, minY: 0, maxX: w, maxY: h };
      // Senkrechte Linien im Abstand gap und 30°-Linien treffen sich, wenn diese in y um gap / cos 30° versetzt sind.
      const pitch = (2 * gap) / Math.sqrt(3);
      const rise = w * Math.tan(Math.PI / 6);
      for (const dir of [1, -1])
        for (let k = Math.floor(-rise / pitch); k <= Math.ceil((h + rise) / pitch); k++) {
          const seg = clipSegment([0, k * pitch], [w, k * pitch + dir * rise], box);
          if (seg && Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]) > 0.5) out.push(seg);
        }
    } else if (type === 'noten') for (let y = gap * 1.75; y + 4 * gap <= h + 1e-6; y += 7.5 * gap) for (let i = 0; i < 5; i++) across(y + i * gap);
    else if (type === 'guide') {
      // Ober-, Mittel-, Grund- und Unterlinie im Verhältnis 2 : 3 : 2, dazu Hilfsstriche für die Neigung.
      for (let y = gap; y + 2.4 * gap <= h + 1e-6; y += 3.4 * gap) {
        const [top, middle, base, low] = [y, y + 0.7 * gap, y + 1.7 * gap, y + 2.4 * gap];
        across(base);
        for (const v of [top, low]) for (let x = 0; x < w; x += 4) out.push([[x, v], [Math.min(w, x + 1.2), v]]);
        across(middle);
        for (let x = 0; x < w - gap; x += Math.max(20, gap * 4)) out.push([[x, low], [x + (low - top) * Math.tan((20 * Math.PI) / 180), top]]);
      }
    } else {
      // Jede fünfte Linie doppelt gezogen wirkt kräftiger, ohne den Stift zu wechseln.
      const bold = (v: number, i: number, max: number): number[] => (i % 5 ? [v] : [v, Math.min(max, v + penWidth * 0.5)]);
      steps(w, 0).flatMap((v, i) => bold(v, i, w)).forEach(down);
      steps(h, 0).flatMap((v, i) => bold(v, i, h)).forEach(across);
    }
    return drawing(out, w, h);
  },
};

export const pentest: Generator = {
  id: 'pentest',
  label: L('Stifttest', 'Pen test'),
  hint: L('Zeigt, wie breit dein Stift wirklich schreibt, ab welchem Abstand Flächen zulaufen und ob Maße stimmen.', 'Shows how wide your pen really draws, at which spacing areas fill in and whether dimensions are right.'),
  category: 'paper',
  params: [
    number('size', L('Breite', 'Width'), 60, 280, 1, 160, 'mm', { v1: 'inpSize' }),
    number('square', L('Quadratgröße', 'Square size'), 10, 30, 1, 18, 'mm', { v1: 'ptSqSize' }),
    number('scale', L('Länge der Skala', 'Ruler length'), 50, 200, 10, 100, 'mm', { v1: 'ptScaleLen' }),
    number('rings', L('Kreise', 'Circles'), 2, 8, 1, 5, '', { v1: 'ptRings' }),
    number('gap', L('Abstand', 'Gap'), 4, 20, 1, 8, 'mm', { v1: 'ptGap' }),
    bool('marks', L('Passkreuze in den Ecken', 'Registration marks'), true, { v1: 'ptRegistration' }),
    bool('serpentine', L('Füllung in einem Zug', 'Fill in one stroke'), true, { v1: 'ptSerpentine' }),
    decimalParam(),
  ],
  presets: [
    { id: 'full', label: L('Ausführlich', 'Full'), values: { size: 160, square: 18, rings: 5 } },
    { id: 'small', label: L('Klein', 'Small'), values: { size: 100, square: 12, scale: 80, rings: 3, gap: 6, marks: false } },
  ],
  run(p, { penWidth, lettering }) {
    const w = num(p, 'size');
    const gap = num(p, 'gap');
    const margin = 6;
    const inner = w - 2 * margin;
    const out: Stroke[] = [];
    const circle = (cx: number, cy: number, r: number): Stroke => Array.from({ length: 121 }, (_, i): Point => [cx + r * Math.cos((i / 60) * Math.PI), cy + r * Math.sin((i / 60) * Math.PI)]);
    let y = margin;

    const spacings = [0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1].filter((s) => s >= penWidth * 0.5);
    const between = Math.min(gap * 0.6, (inner * 0.4) / (spacings.length - 1));
    const square = Math.min(num(p, 'square'), (inner - (spacings.length - 1) * between) / spacings.length);
    let x = margin + (inner - spacings.length * square - (spacings.length - 1) * between) / 2;
    for (const s of spacings) {
      out.push([[x, y], [x + square, y], [x + square, y + square], [x, y + square], [x, y]]);
      const inset = penWidth / 2;
      const cols = Math.floor((square - 2 * inset) / s);
      const lines = Array.from({ length: cols + 1 }, (_, i): Stroke => {
        const cx = x + inset + i * s;
        const run: Stroke = [[cx, y + inset], [cx, y + square - inset]];
        return i % 2 ? run.reverse() : run;
      });
      out.push(...(flag(p, 'serpentine') ? [lines.flat()] : lines), ...mapStrokes(lettering(decimal(s.toFixed(1), p), 2.6).strokes, ([px, py]) => [x + px, y + square + 2 + py]));
      x += square + between;
    }
    y += square + 5 + gap;

    const scale = Math.min(num(p, 'scale'), Math.floor(inner));
    const x0 = margin + (inner - scale) / 2;
    y += 4;
    out.push([[x0, y], [x0 + scale, y]]);
    for (let mm = 0; mm <= scale; mm++) out.push([[x0 + mm, y], [x0 + mm, y - (mm % 10 ? (mm % 5 ? 1.6 : 2.6) : 4)]]);
    y += gap;

    const r = Math.max(5, Math.min(16, (inner / 2 - gap) / 2 - 1));
    const left = margin + inner / 2 - gap - r;
    const right = margin + inner / 2 + gap + r;
    const rings = Math.round(num(p, 'rings'));
    for (let i = 1; i <= rings; i++) out.push(circle(left, y + r, (r * i) / rings));
    const pitch = Math.max(penWidth, 0.35);
    const turns = r / pitch;
    out.push(Array.from({ length: Math.ceil(turns * 64) + 1 }, (_, i): Point => {
      const t = Math.min(i / 64, turns);
      return [right + Math.cos(t * 2 * Math.PI) * t * pitch, y + r + Math.sin(t * 2 * Math.PI) * t * pitch];
    }), circle(right, y + r, r));
    y += 2 * r + gap;

    const dh = Math.min(inner * 0.18, 30);
    out.push([[margin, y], [margin + inner, y + dh]], [[margin + inner, y], [margin, y + dh]], [[margin, y + dh / 2], [margin + inner, y]]);
    y += dh + gap;
    out.push([[margin, y], [margin + inner, y]]);
    const h = y + margin;
    if (flag(p, 'marks')) for (const cx of [margin / 2, w - margin / 2]) for (const cy of [margin / 2, h - margin / 2]) out.push([[cx - 2.5, cy], [cx + 2.5, cy]], [[cx, cy - 2.5], [cx, cy + 2.5]]);
    return drawing(out, w, h);
  },
};
