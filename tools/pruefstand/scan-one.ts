import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../../src/engine/imaging/png.ts';
import { blankRgba, drawLine, field, paint, type Rgba } from '../../src/engine/imaging/raster.ts';
import { scanPage } from '../../src/engine/scan/index.ts';
import type { Stroke } from '../../src/engine/types.ts';
import { loadLegacy } from '../../tests/support/legacy.ts';
import { compare, type Comparison, visibleStrokes } from '../../tests/support/metric.ts';
import { drawStrokes, sheet } from '../../tests/support/overlay.ts';
import { buildPage, SCENARIOS } from '../../tests/support/scenarios.ts';

export interface Score {
  found: number;
  expected: number;
  /** Leere Kästchen, in denen trotzdem ein Zeichen erkannt wurde. */
  invented: number;
  mean: number;
  p95: number;
  strokeError: number;
  /** Wie `strokeError`, gegen die auf dem Papier unterscheidbaren Striche. */
  visibleError: number;
  exactStrokes: number;
  turn: number;
  ms: number;
}
export interface ScanResult {
  id: string;
  title: string;
  size: string;
  turnTruth: number;
  v1: Score;
  v2: Score;
}

const out = new URL('../../.pruefstand/', import.meta.url);

type Rated = Comparison & { visibleError: number };

function score(cells: (Rated | null)[], invented: number, ms: number): Score {
  const ok = cells.filter((c) => c !== null);
  const mean = (f: (c: Rated) => number): number => ok.reduce((s, c) => s + f(c), 0) / (ok.length || 1);
  return { found: ok.length, expected: cells.length, invented, mean: mean((c) => c.mean), p95: mean((c) => c.p95), strokeError: mean((c) => c.strokeError), visibleError: mean((c) => c.visibleError), exactStrokes: mean((c) => (c.strokeError ? 0 : 1)), turn: mean((c) => c.turnResult), ms };
}

export async function runScenario(index: number, pictures = true): Promise<ScanResult> {
  const v1 = loadLegacy('fonts.js', 'vorlage_layout.js', 'scan.js');
  const sc = SCENARIOS[index]!;
  const page = buildPage(v1, sc, index);

  let t = performance.now();
  const old = await v1.ScanImport.processFiles([{ name: sc.id, image: page.image }], v1.VORLAGE_LAYOUT);
  const msOld = performance.now() - t;
  t = performance.now();
  const now = scanPage(page.image);
  const msNew = performance.now() - t;

  // v1 merkt sich das Kästchen nicht; je Zeichen zählt darum die Form, die am besten passt.
  const pool = new Map(Object.entries(old.glyphsVar).map(([k, list]) => [k, list.map((g) => g.strokes.map((s) => s.map(([x, y]): [number, number] => [x / 100, -y / 100])))]));
  const oldTotal = [...pool.values()].reduce((s, l) => s + l.length, 0);
  const rows = page.cells.map(({ cell, truth }) => {
    const local = truth.map((s) => s.map(([x, y]): [number, number] => [x, y - cell.base_y]));
    let a: { strokes: Stroke[]; c: Comparison } | null = null;
    const list = pool.get(cell.char) ?? [];
    for (const strokes of list) {
      const c = compare(local, strokes, true);
      if (!a || c.mean < a.c.mean) a = { strokes, c };
    }
    if (a) list.splice(list.indexOf(a.strokes), 1);
    const hit = now.cells.find((c) => c.cell.key === cell.char && c.cell.variant === cell.variant && c.strokes.length);
    const mine = hit ? hit.strokes.map((s) => s.map(([x, y]): [number, number] => [x, y - cell.base_y])) : null;
    return { cell, local, visible: visibleStrokes(local), a, b: mine ? { strokes: mine, c: compare(local, mine, true), hit: hit! } : null };
  });
  const foundOld = rows.filter((r) => r.a).length;
  const inventedNew = page.empty.filter((e) => now.cells.some((c) => c.cell.key === e.char && c.cell.variant === e.variant && c.strokes.length)).length;

  if (pictures) {
    mkdirSync(out, { recursive: true });
    const S = 11;
    const tile = (r: (typeof rows)[number]): Rgba[] => {
      const make = (strokes: Stroke[] | undefined, snippet?: Rgba): Rgba => {
        const img = blankRgba(20 * S, 16 * S);
        if (snippet)
          for (let y = 0; y < img.h; y++)
            for (let x = 0; x < img.w; x++) {
              const sx = Math.min(snippet.w - 1, Math.floor(((x / S + 4) * snippet.w) / r.cell.w));
              const sy = Math.min(snippet.h - 1, Math.floor(((y / S) * snippet.h) / r.cell.h));
              for (let c = 0; c < 3; c++) img.data[(y * img.w + x) * 4 + c] = 90 + 0.65 * snippet.data[(sy * snippet.w + sx) * 4 + c]!;
            }
        else {
          const f = field(img.w, img.h);
          for (const s of r.local) drawLine(f, s.map(([x, y]) => [(x - 4) * S, (y + r.cell.base_y) * S]), sc.ink.width * S);
          paint(img, f, [205, 205, 205]);
        }
        if (strokes) {
          const dx = snippet ? 0 : Math.min(...r.local.flat().map((p) => p[0])) - Math.min(...strokes.flat().map((p) => p[0]));
          drawStrokes(img, strokes, ([x, y]) => [(x + dx - 4) * S, (y + r.cell.base_y) * S], 1.6);
        }
        return img;
      };
      return [make(r.a?.strokes), make(r.b?.strokes), make(r.b?.strokes, r.b?.hit.snippet)];
    };
    const pick = rows.filter((_, i) => i % Math.ceil(rows.length / 24) === 0).slice(0, 24);
    writeFileSync(new URL(`scan-${sc.id}.png`, out), await encodePng(sheet(pick.flatMap(tile), 9)));
  }
  const rate = (r: (typeof rows)[number], hit: { strokes: Stroke[]; c: Comparison } | null): Rated | null => hit && { ...hit.c, visibleError: Math.abs(hit.strokes.length - r.visible) };
  return {
    id: sc.id,
    title: sc.title,
    size: `${page.image.w}×${page.image.h}`,
    turnTruth: rows.reduce((s, r) => s + (r.b ?? r.a ?? { c: { turnTruth: 0 } }).c.turnTruth, 0) / rows.length,
    v1: score(rows.map((r) => rate(r, r.a)), Math.max(0, oldTotal - foundOld), msOld),
    v2: score(rows.map((r) => rate(r, r.b)), inventedNew, msNew),
  };
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(await runScenario(Number(process.argv[2]))));
