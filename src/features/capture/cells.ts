import { type CaptureTask, openTasks, textTasks } from '../../engine/font/build.ts';
import { LSB, V1_METRICS } from '../../engine/font/face.ts';
import { bbox, mapStrokes } from '../../engine/geometry.ts';
import { type Extent, slotList } from '../../engine/template/charset.ts';
import { charsOf } from '../../engine/template/sheet.ts';
import type { Glyph, HandFont, Lang, Point, Stroke } from '../../engine/types.ts';

/** Alle Kästchen eines Umfangs, auch die schon beschriebenen. */
export const slotsOf = (choice: Extent, lang: Lang, text: string): readonly CaptureTask[] =>
  choice === 'text' ? charsOf(text).map((key) => ({ key, variant: 0, position: 'any', kind: 'glyph' })) : slotList(choice, lang).filter((s) => s.position === 'any');

export const openOf = (font: HandFont | null, choice: Extent, lang: Lang, text: string): readonly CaptureTask[] =>
  !font ? slotsOf(choice, lang, text) : choice === 'text' ? textTasks(font, text) : openTasks(font, choice, lang, false);

/** Rund drei Sekunden je Kästchen, zwanzig je Satz; so rechnet auch `nextStep`. */
export const minutesOf = (tasks: readonly CaptureTask[]): number => Math.max(1, Math.round(tasks.reduce((s, t) => s + (t.kind === 'sentence' ? 20 : 3), 0) / 60));

/** Übungsblatt am Bildschirm: wie viele Kästchen passen und wo ihre Linien liegen. */

export type Shape = 'narrow' | 'wide' | 'line';
export interface CellSize {
  w: number;
  h: number;
  cols: number;
  rows: number;
  /** Grundlinie ab Oberkante und Versalhöhe in px. */
  base: number;
  cap: number;
}
const GAP = 14;
const LOOK: Record<Shape, { min: number; max: number; cols: number; rows: number; ratio: number; cap: number }> = {
  narrow: { min: 84, max: 98, cols: 8, rows: 4, ratio: 134 / 98, cap: 0.36 },
  wide: { min: 150, max: 196, cols: 4, rows: 4, ratio: 146 / 196, cap: 0.36 },
  line: { min: 280, max: 784, cols: 1, rows: 3, ratio: 0, cap: 0.26 },
};

export const shapeOf = (t: CaptureTask): Shape => (t.kind === 'sentence' ? 'line' : [...t.key].length > 1 ? 'wide' : 'narrow');

export function cellSize(shape: Shape, width: number, height: number): CellSize {
  const { min, max, cols: most, rows: mostRows, ratio, cap } = LOOK[shape];
  const cols = Math.max(1, Math.min(most, Math.floor(width / min)));
  const w = Math.floor(Math.min(max, width / cols));
  const h = Math.round(ratio ? w * ratio : 146);
  const rows = Math.max(1, Math.min(mostRows, Math.floor((height + GAP) / (h + GAP))));
  return { w, h, cols, rows, base: Math.round(h * 0.69), cap: h * cap };
}

/** Teilt die Kästchen auf Blätter auf. Schmale und breite stehen nie auf demselben. */
export function pagesOf(tasks: readonly CaptureTask[], size: (s: Shape) => Pick<CellSize, 'cols' | 'rows'>): { shape: Shape; from: number; to: number }[] {
  const pages: { shape: Shape; from: number; to: number }[] = [];
  tasks.forEach((t, i) => {
    const shape = shapeOf(t);
    const last = pages.at(-1);
    const { cols, rows } = size(shape);
    if (last?.shape === shape && last.to - last.from < cols * rows) last.to = i + 1;
    else pages.push({ shape, from: i, to: i + 1 });
  });
  return pages;
}

/** Tinte eines Kästchens in Versalhöhen: x ab dem linken Rand, y ab der Grundlinie nach unten. So übersteht sie jede Größe. */
export interface CellInk {
  id: string;
  strokes: readonly Stroke[];
}

export function inkOf(glyph: Glyph, size: Pick<CellSize, 'w' | 'cap'>): CellInk {
  const b = bbox(glyph.strokes);
  const dx = b ? (size.w / size.cap - (b.maxX - b.minX) / V1_METRICS.cap) / 2 - LSB / V1_METRICS.cap : 0;
  return { id: glyph.id, strokes: mapStrokes(glyph.strokes, ([x, y]): Point => [x / V1_METRICS.cap + dx, -y / V1_METRICS.cap]) };
}

/** Ordnet jedem Kästchen die Form zu, die es schon gibt. */
export function filledCells(font: HandFont | null, tasks: readonly CaptureTask[], size: (s: Shape) => Pick<CellSize, 'w' | 'cap'>): Map<number, CellInk> {
  const out = new Map<number, CellInk>();
  const known = new Map((font?.glyphs ?? []).map((g) => [g.key, g.variants]));
  tasks.forEach((t, i) => {
    const glyph = t.kind === 'glyph' ? known.get(t.key.normalize('NFC'))?.filter((v) => v.position === t.position)[t.variant] : undefined;
    if (glyph) out.set(i, inkOf(glyph, size(shapeOf(t))));
  });
  return out;
}
