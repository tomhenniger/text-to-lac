import type { AlignInput } from '../../../src/engine/align/types.ts';
import { joinSamplePages, scanSamplePage } from '../../../src/engine/scan/sample.ts';
import { createSampleSheets, sampleArt, sampleLines } from '../../../src/engine/template/sheet.ts';
import type { Lang, Point } from '../../../src/engine/types.ts';
import { loadLegacy } from '../legacy.ts';
import { type Camera, photograph, SCANNER } from '../synth.ts';
import type { InkStroke, Page } from './writer.ts';

export const FLATBED: Camera = SCANNER;
export const PHONE: Camera = { ...SCANNER, pxPerMm: 11.5, rotation: 1.8, tiltX: 0.06, tiltY: 0.09, bend: 1, blurPx: 0.9, noise: 3.5, light: [1, 0.86, 0.72, 0.86], paper: [236, 232, 222], table: [96, 74, 58] };

/** Anleitung und Fußzeile stehen mit auf dem Bild und dürfen nicht als Schrift gelesen werden. */
const label = loadLegacy('fonts.js').SL_FONTS.HersheySans1;

const middle = (s: InkStroke): number => s.points.reduce((a, p) => a + p[1], 0) / s.points.length;

/** Schreibt die Seite auf die linierte Vorlage, nimmt sie auf, liest sie ein und überträgt die Wahrheit auf die gelesenen Striche. */
export function onPaper(page: Page, lang: Lang, cam: Camera, seed: number): { page: Page; truth: InkStroke[]; baselines: AlignInput['baselines']; kept: number } {
  const sheets = createSampleSheets(lang, 'A4', 3);
  const lines = sampleLines(sheets[0]!);
  const pitch = lines[1]! - lines[0]!;
  const count = Math.ceil(page.baselines.length / lines.length);
  // Seitlich misst die linierte Seite keine Wölbung. Dieser bekannte Rest gehört in die Wahrheit, sonst zählte er als Lesefehler.
  const { h, marker } = sheets[0]!;
  const sway = (y: number): number => cam.bend * 0.35 * Math.sin((y / h) * Math.PI * 1.3);
  const ys = marker.positions.map((p) => p[1] + marker.size / 2);
  const [top, low] = [Math.min(...ys), Math.max(...ys)];
  const rest = (y: number): number => sway(y) - sway(top) - ((sway(low) - sway(top)) * (y - top)) / (low - top);
  // Zeilen der Seite liegen im selben Abstand wie die Linien; je Blatt nur verschieben.
  const truth: InkStroke[] = [];
  const read = Array.from({ length: count }, (_, k) => {
    const from = 20 + (k * lines.length - 0.55) * pitch;
    const shift = lines[0]! - 20 - k * lines.length * pitch;
    const mine = page.strokes.filter((s) => middle(s) >= from && middle(s) < from + lines.length * pitch).map((s) => ({ ...s, points: s.points.map(([x, y]): Point => [x, y + shift]) }));
    truth.push(...mine.map((s) => ({ ...s, points: s.points.map(([x, y]): Point => [x + rest(y), y + k * h]) })));
    const pen = { rgb: [28, 36, 96] as [number, number, number], width: 0.45 };
    return scanSamplePage(photograph(sampleArt(sheets[k]!, count), [{ strokes: mine.map((s) => s.points), ink: pen }], cam, seed + k, label));
  });
  const { strokes, baselines } = joinSamplePages(read);
  const near = lookup(truth.flatMap((s) => s.points.map((p, i) => ({ p, owner: s.owner[i]! }))));
  const seen = lookup(strokes.flatMap((s) => dense(s.points).map((p) => ({ p, owner: 0 }))));
  let kept = 0;
  let all = 0;
  for (const s of truth)
    for (const p of s.points) {
      all++;
      if (seen(p, 0.35) !== null) kept++;
    }
  const out = strokes.map((s): InkStroke => {
    const points = dense(s.points);
    return { points, owner: points.map((p) => near(p, 0.8) ?? -1) };
  });
  return { page: { ...page, strokes: out }, truth, baselines, kept: kept / all };
}

/** Der Besitzer wechselt zwischen Stützpunkten; dichter lesen, damit die Wahrheit genau bleibt. */
function dense(s: readonly Point[]): Point[] {
  const out: Point[] = [s[0]!];
  for (let i = 1; i < s.length; i++) {
    const [a, b] = [s[i - 1]!, s[i]!];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.12));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

function lookup(items: { p: Point; owner: number }[]): (p: Point, max: number) => number | null {
  const grid = new Map<number, typeof items>();
  const key = (x: number, y: number): number => Math.floor(x) + Math.floor(y) * 1000;
  for (const it of items) {
    const k = key(it.p[0], it.p[1]);
    const cell = grid.get(k);
    if (cell) cell.push(it);
    else grid.set(k, [it]);
  }
  return ([x, y], max) => {
    let best: number | null = null;
    let d2 = max * max;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++)
        for (const it of grid.get(key(x + i, y + j)) ?? []) {
          const d = (it.p[0] - x) ** 2 + (it.p[1] - y) ** 2;
          if (d < d2) {
            d2 = d;
            best = it.owner;
          }
        }
    return best;
  };
}
