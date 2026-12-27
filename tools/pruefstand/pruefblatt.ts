/** Prüfstand des Prüfblatts: node tools/pruefstand/pruefblatt.ts [abstimmen] [verbunden] [werte|foto|zeilen|gemischt] */
import type { ChangeKind, LineStatus } from '../../src/engine/proof/review.ts';
import { head, line, n, one, pool } from './pool.ts';
import { CAMS, JOINED, KINDS, LINE_CASES, MIXED_CASES, PHOTO_CASES, type ProofOutcome, type Value, VALUE_CASES } from './pruefblatt-one.ts';

const tune = process.argv.includes('abstimmen');
const parts: Record<string, [number, number]> = { werte: [0, VALUE_CASES], foto: [VALUE_CASES, PHOTO_CASES], zeilen: [VALUE_CASES + PHOTO_CASES, LINE_CASES], gemischt: [VALUE_CASES + PHOTO_CASES + LINE_CASES, MIXED_CASES] };
const wanted = Object.keys(parts).filter((p) => process.argv.includes(p));
const cases = (wanted.length ? wanted : Object.keys(parts)).flatMap((p) => Array.from({ length: parts[p]![1] }, (_, i) => parts[p]![0] + i + (process.argv.includes('verbunden') ? JOINED : 0)));
const done = (await pool(cases.map((i) => () => one<ProofOutcome | null>('pruefblatt-one.ts', tune ? -1 - i : i)), 9)).filter((x) => x !== null);

const NAMES: Record<ChangeKind, [string, number]> = { slant: ['Neigung (Grad)', 1], size: ['Größe (mm)', 2], width: ['Weite (Faktor)', 3], spacing: ['Buchstabenabstand (Einheiten)', 0], words: ['Wortabstand (Faktor)', 2], rise: ['Zeilen steigen (mm auf 1 m)', 1] };
const pick = (v: number[], q: number): number => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] ?? NaN;
const share = (v: boolean[]): string => (v.length ? `${v.filter(Boolean).length} von ${v.length}` : '–');
function table(values: Value[]): void {
  console.log(head(['Wert', 'Fehler, Mitte', '90 %', 'Wahrheit im Bereich', 'echter Unterschied vorgeschlagen', 'falsch vorgeschlagen', 'Unterschied nach Übernehmen', 'danach noch ein Vorschlag']).join('\n'));
  for (const kind of Object.keys(NAMES) as ChangeKind[]) {
    const v = values.filter((x) => x.kind === kind);
    const [name, d] = NAMES[kind];
    const off = v.map((x) => Math.abs(x.got - x.truth));
    const differs = (x: Value): boolean => Math.abs(x.truth - x.now) > 0.01 * Math.max(1, Math.abs(x.now));
    const taken = v.filter((x) => x.suggested && differs(x));
    const before = taken.reduce((s, x) => s + Math.abs(x.got - x.now), 0);
    console.log(line([name, n(pick(off, 0.5), d), n(pick(off, 0.9), d), share(v.map((x) => Math.abs(x.got - x.truth) <= x.margin)), kind === 'rise' ? 'nie, Vorgabe aus' : share(v.filter(differs).map((x) => x.suggested)), share(v.filter((x) => !differs(x)).map((x) => x.suggested)), taken.length ? `${n((100 * taken.reduce((s, x) => s + x.after, 0)) / before, 0)} %` : '–', share(taken.map((x) => x.again))]));
  }
}

const values = done.filter((x) => x.mode === 'werte');
for (const hand of ['dieselbe', 'andere']) {
  const mine = values.filter((x) => x.hand === hand);
  if (!mine.length) continue;
  console.log(`\n### ${hand} Hand, ${mine.length} Blätter; falsche Vorschläge für andere Formen: ${mine.reduce((s, x) => s + x.replace, 0)}, nach dem Übernehmen ${mine.reduce((s, x) => s + x.replaceAgain, 0)}\n`);
  table(mine.flatMap((x) => x.values));
}
const photos = done.filter((x) => x.mode === 'foto');
if (photos.length) {
  console.log(`\n### Foto, ${photos.length} Blätter\n`);
  console.log(head(['Aufnahme', 'Tinte gelesen', 'davon echte Handschrift', 'Lagefehler', 'Zeilen erkannt', 'Zeit']).join('\n'));
  for (const [cam] of CAMS) {
    const p = photos.filter((x) => x.cam === cam);
    const mean = (f: (x: (typeof p)[number]) => number): number => p.reduce((s, x) => s + f(x), 0) / p.length;
    console.log(line([cam, `${n(100 * mean((x) => x.seen), 1)} %`, `${n(100 * mean((x) => x.real), 1)} %`, `${n(mean((x) => x.offMm), 2)} mm`, share(p.flatMap((x) => x.status.map((s) => s === 'scored'))), `${n(mean((x) => x.ms) / 1000, 1)} s`]));
  }
  console.log('');
  table(photos.flatMap((x) => x.values));
}
const STATES: LineStatus[] = ['scored', 'partial', 'foreign', 'empty'];
const lines = done.filter((x) => x.mode === 'zeilen');
if (lines.length) {
  console.log(`\n### Zeilen, ${lines.length} Blätter\n`);
  console.log(head(['geschrieben', 'gewertet', 'angefangen', 'fremd', 'leer']).join('\n'));
  for (const kind of KINDS) {
    const all = lines.flatMap((x) => x.status[kind]);
    console.log(line([kind, ...STATES.map((s) => String(all.filter((x) => x === s).length))]));
  }
}
const mixed = done.filter((x) => x.mode === 'gemischt');
if (mixed.length) {
  console.log(`\n### Fotos mit nur einer ganzen Zeile, ${4 * mixed.length} Blätter\n`);
  console.log(head(['geschrieben', 'gewertet', 'angefangen', 'fremd', 'leer']).join('\n'));
  const pairs = mixed.flatMap((x) => x.pairs);
  for (const [want, name] of [['scored', 'ganz'], ['partial', 'drei Wörter'], ['foreign', 'anderer Text'], ['empty', 'leer']] as const)
    console.log(line([name, ...STATES.map((s) => String(pairs.filter(([w, g]) => w === want && g === s).length))]));
  const off = mixed.flatMap((x) => x.slantOff);
  console.log(`\nAusgewertet ${off.length} von ${3 * mixed.length} Blättern mit Schrift; Neigung ${n(pick(off, 0.5), 1)}° daneben (90 %: ${n(pick(off, 0.9), 1)}°), falsche Vorschläge für andere Werte: ${mixed.reduce((s, x) => s + x.wrong, 0)}`);
}
