import type { Box } from './geometry.ts';

/** Linien, an denen Kanten und Mitten einrasten. Je Achse: Lage in mm und Ausdehnung quer dazu, für die Hilfslinie. */
export interface SnapLine {
  at: number;
  from: number;
  to: number;
}
export interface SnapLines {
  x: SnapLine[];
  y: SnapLine[];
}
export interface Snapped {
  dx: number;
  dy: number;
  x: SnapLine | null;
  y: SnapLine | null;
}

export function snapLines(sheet: { w: number; h: number }, boxes: readonly Box[], guides: { x: readonly number[]; y: readonly number[] }): SnapLines {
  const x: SnapLine[] = [0, sheet.w / 2, sheet.w].map((at) => ({ at, from: 0, to: sheet.h }));
  const y: SnapLine[] = [0, sheet.h / 2, sheet.h].map((at) => ({ at, from: 0, to: sheet.w }));
  for (const at of guides.x) x.push({ at, from: 0, to: sheet.h });
  for (const at of guides.y) y.push({ at, from: 0, to: sheet.w });
  for (const b of boxes) {
    for (const at of [b.minX, (b.minX + b.maxX) / 2, b.maxX]) x.push({ at, from: b.minY, to: b.maxY });
    for (const at of [b.minY, (b.minY + b.maxY) / 2, b.maxY]) y.push({ at, from: b.minX, to: b.maxX });
  }
  return { x, y };
}

function nearest(values: readonly number[], lines: readonly SnapLine[], reach: number): { by: number; line: SnapLine } | null {
  let best: { by: number; line: SnapLine } | null = null;
  for (const line of lines)
    for (const v of values) {
      const by = line.at - v;
      if (Math.abs(by) <= reach && (!best || Math.abs(by) < Math.abs(best.by) - 1e-9)) best = { by, line };
    }
  return best;
}

/** Schiebt einen Rahmen um höchstens `reach` mm auf die nächste Linie, je Achse für sich. */
export function snapBox(b: Box, lines: SnapLines, reach: number): Snapped {
  const x = nearest([b.minX, (b.minX + b.maxX) / 2, b.maxX], lines.x, reach);
  const y = nearest([b.minY, (b.minY + b.maxY) / 2, b.maxY], lines.y, reach);
  return { dx: x?.by ?? 0, dy: y?.by ?? 0, x: x?.line ?? null, y: y?.line ?? null };
}
export const snapValue = (v: number, lines: readonly SnapLine[], reach: number): { by: number; line: SnapLine } | null => nearest([v], lines, reach);
