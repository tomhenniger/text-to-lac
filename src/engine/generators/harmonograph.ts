import { bbox, mapStrokes, simplify } from '../geometry.ts';
import { label, num, number, select, str } from '../params.ts';
import { rngAt } from '../rng.ts';
import type { Point, Stroke } from '../types.ts';
import { drawing, seedParam } from './common.ts';
import type { Generator } from './types.ts';

/** Schwingungsverhältnisse, die als musikalische Intervalle klingen und als Figur schließen. */
const RATIOS: Record<string, readonly [number, number]> = {
  unison: [1, 1],
  octave: [1, 2],
  fifth: [2, 3],
  fourth: [3, 4],
  third: [4, 5],
  sixth: [3, 5],
};

export const harmonograph: Generator = {
  id: 'harmonograph',
  label: label('Harmonograph', 'Harmonograph'),
  hint: label('Zwei Pendel führen den Stift, bis sie ausschwingen. Ein einziger Strich.', 'Two pendulums guide the pen until they come to rest. One single stroke.'),
  category: 'pattern',
  params: [
    number('size', label('Größe', 'Size'), 30, 250, 1, 170, 'mm'),
    select(
      'ratio',
      label('Verhältnis der Pendel', 'Pendulum ratio'),
      [
        ['unison', 'Einklang 1:1', 'Unison 1:1'],
        ['octave', 'Oktave 1:2', 'Octave 1:2'],
        ['fifth', 'Quinte 2:3', 'Fifth 2:3'],
        ['fourth', 'Quarte 3:4', 'Fourth 3:4'],
        ['third', 'Terz 4:5', 'Third 4:5'],
        ['sixth', 'Sexte 3:5', 'Sixth 3:5'],
      ],
      'fifth',
    ),
    number('turns', label('Schwingungen', 'Swings'), 10, 150, 1, 60),
    number('detune', label('Verstimmung', 'Detuning'), 0, 20, 0.5, 5, '‰', { hint: label('Dreht die Figur langsam weiter.', 'Slowly rotates the figure.') }),
    number('damping', label('Dämpfung', 'Damping'), 10, 100, 5, 70, '%', { hint: label('So weit schwingt das Pendel bis zum Ende aus.', 'How far the swing dies down by the end.') }),
    number('sway', label('Drehtisch', 'Rotating table'), 0, 100, 5, 35, '%'),
    seedParam,
  ],
  presets: [
    { id: 'fifth', label: label('Quinte', 'Fifth'), values: { ratio: 'fifth', turns: 55, detune: 4, damping: 75, sway: 30, seed: 1 } },
    { id: 'butterfly', label: label('Falter', 'Butterfly'), values: { ratio: 'octave', turns: 40, detune: 5, damping: 80, sway: 30, seed: 6 } },
    { id: 'orbit', label: label('Umlaufbahn', 'Orbit'), values: { ratio: 'unison', turns: 70, detune: 9, damping: 60, sway: 20, seed: 3 } },
  ],
  run(v, c) {
    const [a, b] = RATIOS[str(v, 'ratio')]!;
    const r = rngAt(num(v, 'seed'), 7);
    const phase = Math.PI * (0.2 + 0.6 * r());
    const swayPhase = 2 * Math.PI * r();
    const tilt = 0.7 + 0.5 * r();
    const size = num(v, 'size');
    const sway = (num(v, 'sway') / 100) * 0.9;
    const slip = num(v, 'detune') / 1000;
    const end = 2 * Math.PI * num(v, 'turns');
    // Ausklingen: am Ende ist noch dieser Anteil der Weite übrig.
    const decay = -Math.log(1 - 0.98 * (num(v, 'damping') / 100)) / end;
    const n = Math.ceil(end * 40);
    const line: Stroke = Array.from({ length: n + 1 }, (_, i): Point => {
      const t = (end * i) / n;
      const e = Math.exp(-decay * t);
      const f = Math.exp(-decay * 1.25 * t) * sway;
      return [
        e * Math.sin((a / Math.min(a, b)) * t) + f * Math.sin(t * (1 + slip) + swayPhase),
        e * Math.sin((b / Math.min(a, b)) * (1 + slip) * t + phase) + f * tilt * Math.cos(t * (1 + slip) + swayPhase),
      ];
    });
    const box = bbox([line])!;
    const inner = size - c.penWidth;
    const k = inner / Math.max(box.maxX - box.minX, box.maxY - box.minY);
    const w = (box.maxX - box.minX) * k + c.penWidth;
    const h = (box.maxY - box.minY) * k + c.penWidth;
    const [placed] = mapStrokes([line], ([x, y]) => [(x - box.minX) * k + c.penWidth / 2, (y - box.minY) * k + c.penWidth / 2]);
    return drawing([simplify(placed!, c.penWidth * 0.04)], w, h);
  },
};
