/**
 * Eicht die Sicherheit: logistische Regression auf den Zeilen der Abstimmmenge.
 * node tools/pruefstand/textprobe-eichen.ts zeilen1.json zeilen2.json …
 */
import { readFileSync } from 'node:fs';
import { inputs, type Traits } from '../../src/engine/align/confidence.ts';

interface Page {
  case: string;
  joined: boolean;
  page: number;
  rows: { t: Traits; right: boolean }[];
}
const pages = process.argv.slice(2).flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as Page[]);
// Seiten desselben Schreibers bleiben zusammen, sonst prüfte die Kreuzprobe Bekanntes.
const sources = [...new Set(pages.map((p) => p.case.split(' ')[0]!))];
const foldOf = (name: string): number => sources.indexOf(name.split(' ')[0]!) % 4;
const data = pages.flatMap((p) => p.rows.map((r) => ({ x: inputs(r.t, p.page), y: r.right ? 1 : 0, short: p.rows.length < 300, fold: foldOf(p.case), joined: p.joined })));
const D = data[0]!.x.length;
const mean = Array.from({ length: D }, (_, i) => data.reduce((s, d) => s + d.x[i]!, 0) / data.length);
const dev = mean.map((m, i) => Math.sqrt(data.reduce((s, d) => s + (d.x[i]! - m) ** 2, 0) / data.length) || 1);
for (const d of data) d.x = d.x.map((v, i) => (v - mean[i]!) / dev[i]!);

function fit(train: typeof data): number[] {
  const w = new Array<number>(D + 1).fill(0);
  const vel = new Array<number>(D + 1).fill(0);
  const total = train.reduce((s, d) => s + (d.short ? 3 : 1), 0);
  for (let it = 0; it < 400; it++) {
    const g = new Array<number>(D + 1).fill(0);
    for (const { x, y, short } of train) {
      let z = w[D]!;
      for (let i = 0; i < D; i++) z += w[i]! * x[i]!;
      // Kurze Texte sind der häufigere Fall, haben aber wenige Zeilen.
      const e = (1 / (1 + Math.exp(-z)) - y) * (short ? 3 : 1);
      for (let i = 0; i < D; i++) g[i]! += e * x[i]!;
      g[D]! += e;
    }
    for (let i = 0; i <= D; i++) {
      vel[i] = 0.9 * vel[i]! - 0.3 * (g[i]! / total + (i < D ? 1e-4 * w[i]! : 0));
      w[i]! += vel[i]!;
    }
  }
  return w;
}
const prob = (w: number[], x: number[]): number => 1 / (1 + Math.exp(-x.reduce((s, v, i) => s + v * w[i]!, w[D]!)));

// Kreuzweise über Seiten: Was brächte welche Schwelle auf ungesehenen Seiten?
const scored = [0, 1, 2, 3].flatMap((f) => {
  const w = fit(data.filter((d) => d.fold !== f));
  return data.filter((d) => d.fold === f).map((d) => ({ p: prob(w, d.x), y: d.y, joined: d.joined, short: d.short }));
});
for (const [joined, short] of [[false, false], [false, true], [true, false], [true, true]]) {
  const set = scored.filter((s) => s.joined === joined && s.short === short);
  if (!set.length) continue;
  console.log(`${joined ? 'verbunden' : 'Druckschrift'}, ${short ? 'kurz' : 'ganze Seite'}`);
  for (const t of [0.8, 0.9, 0.93, 0.95, 0.96, 0.97, 0.98, 0.985, 0.99]) {
    const a = set.filter((s) => s.p >= t);
    console.log(`  ab ${t}: übernommen ${((100 * a.length) / set.length).toFixed(1)} %, richtig ${((100 * a.reduce((s, d) => s + d.y, 0)) / a.length).toFixed(2)} %`);
  }
}
const w = fit(data);
const raw = w.slice(0, D).map((v, i) => v / dev[i]!);
console.log(`const BIAS = ${(w[D]! - raw.reduce((s, v, i) => s + v * mean[i]!, 0)).toFixed(3)};\nconst WEIGHTS: readonly number[] = [${raw.map((v) => v.toFixed(3)).join(', ')}];`);
