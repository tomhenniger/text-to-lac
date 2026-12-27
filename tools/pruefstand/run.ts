import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { SCENARIOS } from '../../tests/support/scenarios.ts';
import type { ScanResult, Score } from './scan-one.ts';

const run = promisify(execFile);
const one = async <T>(script: string, i: number): Promise<T> => JSON.parse((await run(process.execPath, [`${import.meta.dirname}/${script}`, String(i)], { maxBuffer: 1e8 })).stdout) as T;

const n = (v: number, d = 3): string => v.toFixed(d).replace('.', ',');
const row = (name: string, a: Score, b: Score): string =>
  `| ${name} | ${a.found}/${a.expected} | ${b.found}/${b.expected} | ${n(a.mean)} | **${n(b.mean)}** | ${n(a.p95, 2)} | ${n(b.p95, 2)} | ${n(a.strokeError, 2)} | ${n(b.strokeError, 2)} | ${n(a.ms / 1000, 1)} s | ${n(b.ms / 1000, 1)} s |`;

const scans = await Promise.all(SCENARIOS.map((_, i) => one<ScanResult>('scan-one.ts', i)));
const mean = (v: 'v1' | 'v2'): Score => {
  const list = scans.map((s) => s[v]);
  const avg = (k: keyof Score): number => list.reduce((a, s) => a + s[k], 0) / list.length;
  const sum = (k: keyof Score): number => list.reduce((a, s) => a + s[k], 0);
  return { found: sum('found'), expected: sum('expected'), invented: sum('invented'), mean: avg('mean'), p95: avg('p95'), strokeError: avg('strokeError'), exactStrokes: avg('exactStrokes'), turn: avg('turn'), ms: avg('ms') };
};
const table = [
  '| Seite | Zeichen v1 | v2 | Abstand v1 (mm) | v2 | p95 v1 | v2 | Strichfehler v1 | v2 | Zeit v1 | v2 |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  ...scans.map((s) => row(s.title, s.v1, s.v2)),
  row('**Alle**', mean('v1'), mean('v2')),
].join('\n');
console.log(table);
writeFileSync(new URL('../../.pruefstand/scan.json', import.meta.url), JSON.stringify(scans, null, 1));
writeFileSync(new URL('../../.pruefstand/scan.md', import.meta.url), `${table}\n`);
