import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { DRAWINGS } from '../../tests/support/drawings.ts';
import { SCENARIOS } from '../../tests/support/scenarios.ts';
import type { ScanResult, Score } from './scan-one.ts';
import type { TraceResult } from './trace-one.ts';

const run = promisify(execFile);
const one = async <T>(script: string, i: number): Promise<T> => JSON.parse((await run(process.execPath, [`${import.meta.dirname}/${script}`, String(i)], { maxBuffer: 1e8 })).stdout) as T;

/** Jede Seite in einem eigenen Prozess, höchstens sechs zugleich, damit die Zeiten vergleichbar bleiben. */
async function pool<T>(jobs: (() => Promise<T>)[], width = 6): Promise<T[]> {
  const out: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]!();
    }
  }));
  return out;
}

const n = (v: number, d: number): string => v.toFixed(d).replace('.', ',');
const head = (cols: string[]): string[] => [`| ${cols.join(' | ')} |`, `|${cols.map((_, i) => (i ? '--:' : '---')).join('|')}|`];
const line = (cells: string[]): string => `| ${cells.join(' | ')} |`;
const scanRow = (name: string, a: Score, b: Score): string =>
  line([name, `${a.found}/${a.expected}`, `${b.found}/${b.expected}`, n(a.mean, 3), `**${n(b.mean, 3)}**`, n(a.p95, 2), `**${n(b.p95, 2)}**`, n(a.strokeError, 2), n(b.strokeError, 2), n(a.visibleError, 2), `**${n(b.visibleError, 2)}**`]);

const done = await pool<ScanResult | TraceResult>([...SCENARIOS.map((_, i) => () => one<ScanResult>('scan-one.ts', i)), ...DRAWINGS.map((_, i) => () => one<TraceResult>('trace-one.ts', i))]);
const scans = done.slice(0, SCENARIOS.length) as ScanResult[];
const traces = done.slice(SCENARIOS.length) as TraceResult[];

const all = (v: 'v1' | 'v2'): Score => {
  const list = scans.map((s) => s[v]);
  const sum = (k: keyof Score): number => list.reduce((a, s) => a + s[k], 0);
  return Object.fromEntries((Object.keys(list[0]!) as (keyof Score)[]).map((k) => [k, ['found', 'expected', 'invented'].includes(k) ? sum(k) : sum(k) / list.length])) as unknown as Score;
};
const md = [
  '### Handschrift einlesen',
  '',
  ...head(['Seite', 'gefunden v1', 'v2', 'Abstand v1 (mm)', 'v2', '95 % v1 (mm)', 'v2', 'Strichfehler v1', 'v2', 'sichtbar v1', 'v2']),
  ...scans.map((s) => scanRow(s.title, s.v1, s.v2)),
  scanRow('**Alle**', all('v1'), all('v2')),
  '',
  `Leere Kästchen mit erfundenem Zeichen: v1 ${all('v1').invented}, v2 ${all('v2').invented}. Rechenzeit je Seite (sechs zugleich): v1 ${n(all('v1').ms / 1000, 1)} s, v2 ${n(all('v2').ms / 1000, 1)} s.`,
  '',
  '### Zeichnungen nachzeichnen',
  '',
  ...head(['Zeichnung', 'Striche wahr', 'v1', 'v2', 'Abstand v1 (mm)', 'v2', '95 % v1 (mm)', 'v2', 'Zittern wahr (°/mm)', 'v1', 'v2']),
  ...traces.map((t) => line([t.title, String(t.truth), String(t.v1.strokes), `**${t.v2.strokes}**`, n(t.v1.mean, 3), `**${n(t.v2.mean, 3)}**`, n(t.v1.p95, 2), `**${n(t.v2.p95, 2)}**`, n(t.turnTruth, 0), n(t.v1.turn, 0), n(t.v2.turn, 0)])),
].join('\n');
console.log(md);
const out = new URL('../../.pruefstand/', import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('ergebnis.json', out), JSON.stringify({ scans, traces }, null, 1));
writeFileSync(new URL('ergebnis.md', out), `${md}\n`);
