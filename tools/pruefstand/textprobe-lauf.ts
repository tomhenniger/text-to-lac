/** Ein Prüffall in einem eigenen Thread. */
import { parentPort, workerData } from 'node:worker_threads';
import { Aligner } from '../../src/engine/align/align.ts';
import { judge, score } from '../../tests/support/textprobe/metric.ts';
import { build, type Case } from '../../tests/support/textprobe/cases.ts';

const c = workerData as Case;
const { page, start, baselines, kept } = build(c);
const t0 = performance.now();
const a = new Aligner({ text: page.text, strokes: page.strokes, start, ...(baselines ? { baselines } : {}) });
const rounds: number[] = [];
for (const p of a.run())
  if (p.phase === 'learn') {
    const s = score(page, a.result());
    rounds.push(s.foundRight / s.written);
  }
const ms = performance.now() - t0;
const result = a.result();
const check = judge(page);
const rows = result.words.flatMap((w, j) =>
  w.letters.flatMap((l, i) => {
    const slot = a.tokens[j]!.slots[i]!;
    const t = slot < 0 ? null : a.state[j]!.traits[slot];
    return t ? [{ t, right: check(l.pieces, l.char).right, char: l.char }] : [];
  }),
);
parentPort!.postMessage({ c, ms, kept, rounds, score: score(page, result), rows, page: a.pageShape, atoms: a.ink.atoms.length, lines: [page.baselines.length, result.lines.length], xh: result.xHeight / page.xHeight });
