/**
 * Eingefärbte Zuordnung eines Falls: node tools/pruefstand/textprobe-bild.ts <Fallnummer> <datei.svg>
 * Je Buchstabe eine Farbe, kräftig = übernommen, dünn = zur Prüfung, grau = ohne Buchstaben, Rot = falsch.
 */
import { writeFileSync } from 'node:fs';
import { Aligner } from '../../src/engine/align/align.ts';
import { strokesOf } from '../../src/engine/align/pieces.ts';
import { build, fontCases, onSheet, ujiCases } from '../../tests/support/textprobe/cases.ts';
import { judge } from '../../tests/support/textprobe/metric.ts';
import { type Colored, type Note, svgPage } from '../../tests/support/textprobe/svg.ts';

const [seed, file] = process.argv.slice(2);
if (!seed || !file) throw new Error('Aufruf: textprobe-bild.ts <Fallnummer> <datei.svg>');
const drawn = [...fontCases('abstimmen', 4), ...ujiCases('abstimmen', 12), ...fontCases('prüfen', 2), ...ujiCases('prüfen', 10)];
const c = [...drawn, ...onSheet(drawn)].find((x) => x.seed === Number(seed));
if (!c) throw new Error('Diesen Fall gibt es nicht.');
const { page, start, baselines } = build(c);
const a = new Aligner({ text: page.text, strokes: page.strokes, start, ...(baselines ? { baselines } : {}) });
const steps = [...a.run()].length;
const right = judge(page);
const COLORS = ['#1f6feb', '#2da44e', '#8250df', '#0a7ea4', '#b26a00'];
const lines: Colored[] = page.strokes.map((s) => ({ points: s.points, color: '#c8c8c8', width: 0.2 }));
const notes: Note[] = [];
let n = 0;
for (const w of a.result().words)
  for (const l of w.letters) {
    if (!l.pieces.length) continue;
    const parts = strokesOf(l.pieces, page.strokes);
    const ok = right(l.pieces, l.char).right;
    const color = ok ? COLORS[n++ % COLORS.length]! : '#d1242f';
    lines.push(...parts.map((points): Colored => ({ points, color, width: l.status === 'sure' ? 0.5 : 0.22 })));
    const all = parts.flat();
    notes.push({ x: Math.min(...all.map((p) => p[0])), y: Math.max(...all.map((p) => p[1])) + 2, text: l.char, color });
  }
const low = Math.max(...page.strokes.flatMap((s) => s.points.map((p) => p[1])));
writeFileSync(file, svgPage(lines, notes, 210, Math.ceil(low + 8)));
console.log(`${file}: ${n} Buchstaben richtig, ${steps} Schritte`);
