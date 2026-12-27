import { EngineError } from './errors.ts';
import { clamp, sheetToMat, transformer } from './geometry.ts';
import { NO_OFFSET, type Offset, type PlotGroup } from './output/guard.ts';
import { writableArea } from './place.ts';
import type { Paper, Pen, Point } from './types.ts';

/** Größter Versatz, der noch nach einem schief angelegten Blatt aussieht und nicht nach einem Messfehler. */
export const MAX_OFFSET = 20;
const ARM = 8;

/** Mitte des Messkreuzes ab der linken und oberen Blattkante, in ganzen mm und gut erreichbar. */
export function crossAt(paper: Paper): Point {
  const a = writableArea(paper);
  return [Math.ceil(clamp(40, a.minX + ARM, a.maxX - ARM)), Math.ceil(clamp(60, a.minY + ARM, a.maxY - ARM))];
}

/** Probeblatt mit einem Kreuz. Wie jeder andere Plot mit dem bisherigen Versatz des Druckers ausgeben. */
export function calibrationSheet(paper: Paper, pen: Pen): PlotGroup[] {
  const [x, y] = crossAt(paper);
  return [{ layerId: 'cross', name: '+', color: pen.color, penWidth: pen.width, pen, process: 'draw', strokes: ([[[x - ARM, y], [x + ARM, y]], [[x, y - ARM], [x, y + ARM]]] as Point[][]).map((s) => s.map(sheetToMat(paper))) }];
}

/**
 * Neuer Versatz aus den gemessenen Abständen der Kreuzmitte zur linken und oberen Blattkante. Gemessen minus Soll ist der
 * Fehler, abgezogen wird er: Liegt das Kreuz 2 mm zu weit rechts, muss alles 2 mm nach links. `current` war beim Zeichnen
 * des Probeblatts schon wirksam und bleibt enthalten.
 */
export function measuredOffset(paper: Paper, measured: { left: number; top: number }, current: Offset = NO_OFFSET): Offset {
  const [x, y] = crossAt(paper);
  const round = (v: number): number => Math.round(v * 100) / 100 + 0;
  // Gemessen wird am Blatt, versetzt wird an der Maschine.
  const [ex, ey] = transformer({ x: 0, y: 0, scale: 1, rotation: paper.rotation })([x - measured.left, y - measured.top]);
  const offset = { dx: round(current.dx + ex), dy: round(current.dy + ey) };
  if (!(Math.abs(offset.dx) <= MAX_OFFSET && Math.abs(offset.dy) <= MAX_OFFSET))
    throw new EngineError('offset-too-large', {
      de: `Das wären mehr als ${MAX_OFFSET} mm Versatz. Miss noch einmal nach und prüfe, ob das Blatt richtig anliegt.`,
      en: `That would be more than ${MAX_OFFSET} mm of offset. Measure again and check that the sheet is in the right place.`,
    });
  return offset;
}
