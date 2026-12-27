import type { FontFace } from '../../engine/font/face.ts';
import { clamp, sheetToMat } from '../../engine/geometry.ts';
import type { Offset } from '../../engine/output/guard.ts';
import { frameText, pageText, writableArea } from '../../engine/place.ts';
import { paperFrom, type Place, placeOn, type PlateSheet, type SheetPose } from '../../engine/plate/index.ts';
import type { Paper, Point, TextLayer, Transform } from '../../engine/types.ts';
import { newTextLayer } from '../../engine/text/defaults.ts';

/** Rechnen mit den Papieren auf der Platte. Alles in mm, ohne Oberfläche. */

type Spot = Pick<Paper, 'matX' | 'matY' | 'rotation'>;
export const MAT_SPOT: Spot = { matX: 0, matY: 0, rotation: 0 };

/** Dieselbe Stelle auf der Matte, einmal vom einen und einmal vom anderen Blatt aus gesehen. */
export function carry(t: Transform, from: Spot, to: Spot): Transform {
  const at = placeOn(from as SheetPose, [t.x, t.y], to as Paper);
  return { ...at, scale: t.scale, rotation: at.rotation + t.rotation };
}
export const toPaper = (paper: Paper) => (p: Point): Point => {
  const { x, y } = placeOn(MAT_SPOT as SheetPose, p, paper);
  return [x, y];
};

export const onSheet = (paper: Paper, pose: SheetPose): boolean => paper.matX === pose.matX && paper.matY === pose.matY && paper.rotation === pose.rotation && paper.w === pose.w;

/** Text für ein ganzes Blatt oder einen Platz darauf, mit Größe und Lage, wie man ihn von Hand schriebe. */
export function textOn(sheet: PlateSheet, place: Place | null, text: string, face: FontFace, paper: Paper, offset: Offset): { content: TextLayer; transform: Transform } {
  const own = paperFrom(sheet, paper);
  const put = (content: TextLayer, x: number, y: number): { content: TextLayer; transform: Transform } => ({ content, transform: placeOn(sheet.pose, [x, y], paper) });
  if (place?.baseline != null) {
    const size = clamp(place.h * 0.5, 2.5, 5);
    return put(newTextLayer(text, face, { size, lineHeight: 1.8 }), place.x + 1.5, place.baseline - size - 0.3);
  }
  if (place) {
    const pad = Math.min(1.5, place.h * 0.1);
    const box = { minX: place.x + pad, minY: place.y + pad, maxX: place.x + place.w - pad, maxY: place.y + place.h - pad };
    const placed = frameText(text, face, own, box, true, { onRuling: false, frame: { maxSize: clamp(place.h * 0.42, 2, 6), align: place.h > 25 ? 'top' : 'middle' } });
    return put(placed.content, placed.transform.x, placed.transform.y);
  }
  if (own.ruling === 'none' || onSheet(paper, sheet.pose)) {
    const placed = pageText(text, face, own, offset);
    return put(placed.content, placed.transform.x, placed.transform.y);
  }
  // Die Ebene kennt nur die Linien des Dokuments; auf einem anderen Blatt trifft der Zeilenabstand sie genau.
  const area = writableArea(own, offset);
  const size = clamp(own.rulingSpacing * 0.5, 2, 12);
  const line = own.rulingTop + own.rulingSpacing * Math.ceil(Math.max(0, area.minY + size - own.rulingTop) / own.rulingSpacing);
  return put(newTextLayer(text, face, { size, width: area.maxX - area.minX, lineHeight: own.rulingSpacing / size }), area.minX, line - size);
}

const center = ({ pose }: PlateSheet): Point => sheetToMat(pose)([pose.w / 2, pose.h / 2]);
const sameSize = (a: { w: number; h: number }, b: { w: number; h: number }, within: number): boolean => Math.abs(a.w - b.w) < within && Math.abs(a.h - b.h) < within;

/** Welches Blatt des neuen Fotos dasselbe ist wie im alten: gleiche Größe, dann das nächste. */
export function follow(old: readonly PlateSheet[], next: readonly PlateSheet[]): (number | null)[] {
  const left = new Set(next.keys());
  return old.map((o) => {
    const [x, y] = center(o);
    const far = (i: number): number => Math.hypot(center(next[i]!)[0] - x, center(next[i]!)[1] - y);
    const best = [...left].filter((i) => sameSize(o.pose, next[i]!.pose, 8)).sort((a, b) => far(a) - far(b))[0];
    if (best === undefined) return null;
    left.delete(best);
    return best;
  });
}
/** Dasselbe Papier, aber die andere Seite ist oben: Ohne Schrift darauf verrät ein Foto nicht, wie herum es gemeint ist. */
export const sideways = ({ pose }: PlateSheet, paper: Paper): boolean => pose.w > pose.h !== paper.w > paper.h && sameSize(pose, { w: paper.h, h: paper.w }, 4);
/** Das Blatt, für das der Entwurf gedacht ist. */
export const fitting = (sheets: readonly PlateSheet[], paper: Paper): number | null => {
  const i = sheets.findIndex((s) => !s.doubts.length && (sameSize(s.pose, paper, 4) || sideways(s, paper)));
  return i < 0 ? null : i;
};

/** Vorgegebene Größe an der Stelle, an der das Blatt vermutet wird. */
export function sized(sheet: PlateSheet, w: number, h: number): PlateSheet['corners'] {
  const { pose } = sheet;
  const turned = pose.w > pose.h !== w > h;
  const [a, b] = turned ? [h, w] : [w, h];
  const map = sheetToMat(pose);
  const [mx, my] = [pose.w / 2, pose.h / 2];
  return ([[-a, -b], [a, -b], [a, b], [-a, b]] as Point[]).map(([x, y]) => map([mx + x / 2, my + y / 2])) as PlateSheet['corners'];
}

/** Felder in Lesereihenfolge: Zeile für Zeile, von links nach rechts. */
export function inOrder(sheet: PlateSheet): PlateSheet {
  const rows: Place[][] = [];
  for (const p of [...sheet.places].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && p.y - row[0]!.y < 4) row.push(p);
    else rows.push([p]);
  }
  return { ...sheet, places: rows.flatMap((r) => r.sort((a, b) => a.x - b.x)) };
}
