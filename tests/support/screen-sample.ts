import { bbox } from '../../src/engine/geometry.ts';
import type { Point, Stroke } from '../../src/engine/types.ts';
import { BASE, breakLines, MM, ROW } from '../../src/features/capture/lines.ts';
import { fontScript } from './textprobe/scripts.ts';
import { HAND, type Hand, writePage } from './textprobe/writer.ts';

/** Ein Text, wie ihn ein simulierter Schreiber Zeile für Zeile auf die linierte Bildschirmseite setzt, in mm. */
export function screenLines(text: string, width: number, font = 'EMSTech', hand: Partial<Hand> = {}, seed = 5): { lines: string[]; strokes: Stroke[] } {
  const lines = breakLines(text, width);
  const strokes = lines.flatMap((line, i) => {
    const page = writePage(line, fontScript(font), { ...HAND, xHeightMm: 3, pitchMm: 40, trouble: 0, ...hand }, seed + i, { widthMm: 1000 });
    const all = page.strokes.map((s) => s.points);
    const b = bbox(all)!;
    return all.map((s) => s.map(([x, y]): Point => [x - b.minX + 1, y - page.baselines[0]! + (i * ROW + BASE) * MM]));
  });
  return { lines, strokes };
}
