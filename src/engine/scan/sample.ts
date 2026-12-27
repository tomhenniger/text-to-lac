import type { AlignInput, PenStroke } from '../align/types.ts';
import { centerlines } from '../centerline/index.ts';
import { EngineError } from '../errors.ts';
import type { Rgba } from '../imaging/raster.ts';
import { sampleLines, type Sheet } from '../template/sheet.ts';
import type { Point, Stroke } from '../types.ts';
import { absorb, gauss, inkMask, quantile, rectify, removeGuides } from './cell.ts';
import { flatten, inkColor, locate, project, type ScanOptions, spreadOf } from './index.ts';

export interface SamplePage {
  sheet: Sheet;
  /** Mittellinien in mm auf dem Blatt. */
  strokes: Stroke[];
  baselines: number[];
}

/** Gröber als bei Kästchen: Eine ganze Seite am Stück muss auch auf dem iPad in den Speicher passen. */
const SCALE = 14;

/** Liest eine linierte Seite der Textprobe als Striche ein. */
export function scanSamplePage(img: Rgba, { onProgress }: ScanOptions = {}): SamplePage {
  const { sheet, align, bow } = locate(img);
  if (sheet.id?.extent !== 'sample') throw new EngineError('scan-not-sample', { de: 'Das ist keine Seite der Textprobe.', en: 'This page does not belong to the writing sample.' });
  const warp = flatten(img, sheet, align, bow);
  onProgress?.(0.2);
  const baselines = sampleLines(sheet);
  // Zwischen Anleitung oben und Fußzeile, von Blattrand zu Blattrand: Wer über die Linie hinausschreibt, verliert nichts.
  const x0 = 3;
  const y0 = 24.5;
  const w = sheet.w - 2 * x0;
  const h = sheet.h - 19 - y0;
  const ch = rectify(img, align.toImage, warp, x0, y0, w, h, SCALE);
  onProgress?.(0.4);
  absorb(ch, SCALE);
  const first = sheet.cells[0]!;
  const guides = baselines.map((y) => ({ a: [first.x, y] as Point, b: [sheet.w - first.x, y] as Point, width: 0.25 }));
  removeGuides(ch, guides, [-x0, -y0], SCALE, Math.max(0.6, (align.blurMm / 1.68) * SCALE));
  // Links und rechts unten ragen die Eckmarken ins Feld.
  for (const [mx, my] of sheet.marker.positions)
    for (const f of ch)
      for (let y = Math.max(0, Math.floor((my - 0.6 - y0) * SCALE)); y < Math.min(f.h, (my + sheet.marker.size + 0.6 - y0) * SCALE); y++)
        f.data.fill(0, y * f.w + Math.floor((mx - 0.6 - x0) * SCALE), y * f.w + Math.ceil((mx + sheet.marker.size + 0.6 - x0) * SCALE));
  onProgress?.(0.5);
  const ink = project(ch, inkColor([{ ch, cell: { inkX: 0, inkY: 0 } }], 0, SCALE).rgb);
  gauss(ink, Math.min(1.1, 0.35 * (SCALE / align.pxPerMm) + 0.3));
  const { mask } = inkMask(ink, spreadOf(ink), quantile(ink.data, 0.99), SCALE);
  onProgress?.(0.65);
  const strokes = centerlines(ink, mask, { tolerance: 0.35, minLength: 0.3 * SCALE, keepDots: true }).map((t) => t.points.map(([x, y]): Point => [x / SCALE + x0, y / SCALE + y0]));
  onProgress?.(1);
  if (strokes.length < 3) throw new EngineError('scan-sample-empty', { de: 'Auf der Seite ist keine Schrift zu finden.', en: 'No handwriting was found on the page.' });
  return { sheet, strokes, baselines };
}

/** Hängt mehrere Seiten in Druckreihenfolge untereinander, wie sie die Zuordnung braucht. */
export function joinSamplePages(pages: readonly SamplePage[]): Required<Pick<AlignInput, 'strokes' | 'baselines'>> {
  let top = 0;
  const strokes: PenStroke[] = [];
  const baselines: { y: number; slope: number }[] = [];
  for (const p of [...pages].sort((a, b) => a.sheet.page - b.sheet.page)) {
    strokes.push(...p.strokes.map((s) => ({ points: s.map(([x, y]): Point => [x, y + top]) })));
    baselines.push(...p.baselines.map((y) => ({ y: y + top, slope: 0 })));
    top += p.sheet.h;
  }
  return { strokes, baselines };
}
