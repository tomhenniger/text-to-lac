/**
 * Prüfstand der Textprobe: node tools/pruefstand/textprobe.ts [abstimmen|prüfen] [--uji] [--papier] [--per n] [--start minimum,fremd] [--länge kurz|wörter] [--rows datei]
 */
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { confidenceOf, isSure, type Traits } from '../../src/engine/align/confidence.ts';
import { type Case, fontCases, label, onSheet, type Start, ujiCases } from '../../tests/support/textprobe/cases.ts';
import type { Score } from '../../tests/support/textprobe/metric.ts';

interface Outcome {
  c: Case;
  ms: number;
  /** Anteil der geschriebenen Tinte, den der Scan wiederfindet. */
  kept: number;
  rounds: number[];
  score: Score;
  rows: { t: Traits; right: boolean; char: string }[];
  page: number;
  atoms: number;
  lines: number[];
  xh: number;
}

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const set: Case['set'] = args.includes('prüfen') ? 'prüfen' : 'abstimmen';
const paper = args.includes('--papier');
const starts = opt('--start')?.split(',') as Start[] | undefined;
const length = opt('--länge');
const drawn = (args.includes('--uji') ? ujiCases(set, Number(opt('--per') ?? 5), starts) : fontCases(set, Number(opt('--per') ?? 1))).map((c): Case => (length ? { ...c, length: length === 'kurz' ? length : Number(length) } : c));
const cases = paper ? onSheet(drawn) : drawn;
const results: Outcome[] = [];
const queue = [...cases];
const run = (c: Case): Promise<void> =>
  new Promise((ok, fail) => {
    const w = new Worker(new URL('./textprobe-lauf.ts', import.meta.url), { workerData: c });
    w.on('message', (m: Outcome) => results.push(m)).on('error', fail).on('exit', () => ok());
  });
await Promise.all(
  Array.from({ length: Math.max(1, Math.min(paper ? 5 : 8, availableParallelism() - 3)) }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) await run(c);
  }),
);
results.sort((a, b) => cases.indexOf(cases.find((c) => label(c) === label(a.c))!) - cases.indexOf(cases.find((c) => label(c) === label(b.c))!));

const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(1).replace('.', ',')} %` : '–');
if (!args.includes('--kurz')) console.log('| Fall | richtig gelegt | übernommen | davon richtig | falsch | Runden | Zeit |\n|---|---|---|---|---|---|---|');
for (const r of results) {
  const s = r.score;
  const odd = r.lines[0] !== r.lines[1] || Math.abs(r.xh - 1) > 0.15 ? ` (Zeilen ${r.lines.join('/')}, xh ${r.xh.toFixed(2)})` : '';
  console.log(`| ${label(r.c)}${odd} | ${pct(s.foundRight, s.written)} | ${pct(s.sure, s.written)} | ${pct(s.sureRight, s.sure)} | ${s.sure - s.sureRight} | ${r.rounds.map((v) => Math.round(v * 100)).join(' ')} | ${(r.ms / 1000).toFixed(1)} s |`);
}
/** Wie viele der Kleinbuchstaben im Text am Ende mindestens eine sichere Form haben. */
const covered = ({ rows, page }: Outcome): number => {
  const small = rows.filter((r) => /\p{Ll}/u.test(r.char));
  return new Set(small.filter((r) => isSure(r.t, confidenceOf(r.t, page))).map((r) => r.char)).size / new Set(small.map((r) => r.char)).size;
};
const groups = new Map<string, Outcome[]>();
for (const r of results)
  for (const g of [r.c.joined ? 'verbunden, alle' : 'Druckschrift, alle', `${r.c.joined ? 'verbunden' : 'Druckschrift'}, Start ${r.c.start}`, ...(r.c.paper ? [`${r.c.joined ? 'verbunden' : 'Druckschrift'}, ${r.c.paper.tiltX ? 'Foto' : 'Scanner'}`] : [])]) groups.set(g, [...(groups.get(g) ?? []), r]);
console.log('\n| Gruppe | Seiten | richtig gelegt | übernommen | davon richtig | streng | Buchstaben mit Form | Tinte gelesen |\n|---|---|---|---|---|---|---|---|');
for (const [g, list] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const sum = (f: (s: Score) => number): number => list.reduce((a, r) => a + f(r.score), 0);
  console.log(`| ${g} | ${list.length} | ${pct(sum((s) => s.foundRight), sum((s) => s.written))} | ${pct(sum((s) => s.sure), sum((s) => s.written))} | ${pct(sum((s) => s.sureRight), sum((s) => s.sure))} | ${pct(sum((s) => s.sureStrict), sum((s) => s.sure))} | ${pct(list.reduce((a, r) => a + covered(r), 0), list.length)} | ${paper ? pct(list.reduce((a, r) => a + r.kept, 0), list.length) : '–'} |`);
}
const file = opt('--rows');
if (file) writeFileSync(file, JSON.stringify(results.map((r) => ({ case: label(r.c), joined: r.c.joined, page: r.page, rows: r.rows }))));
