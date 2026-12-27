import { bbox, type Box, distToSegment, inverseTransformer } from '../../engine/geometry.ts';
import type { Point, Stroke, StrokeGroup, Transform } from '../../engine/types.ts';
import { grow, inside, transformBox } from './geometry.ts';

/** Was auf dem Blatt liegt. Gleiches `groups` heißt: gleiche Zeichnung, dann wird nichts neu aufgebaut. */
export interface SceneItem {
  id: string;
  groups: readonly StrokeGroup[];
  transform: Transform;
  /** Farbe, wo die Gruppe keine eigene hat. */
  color: string;
  /** Stiftbreite in mm auf dem Blatt; skaliert nicht mit der Ebene. */
  width: number;
  /** Lässt sich nicht anfassen. */
  locked?: boolean;
  /** Liegt fest auf dem Blatt: auswählbar, aber nicht zu verschieben, zu drehen oder zu skalieren. */
  pinned?: boolean;
  /** Eigener Rahmen in Ebenen-mm, etwa der Umbruchkasten eines Textes. Sonst zählt die Tinte. */
  frame?: Box;
  /** Seitliche Griffe ändern den Rahmen, statt zu skalieren. */
  resizable?: boolean;
}

/** Ein Stück Zeichnung, klein genug für einen Zeitschritt. */
export interface Chunk {
  path: Path2D;
  box: Box;
  color: string | null;
  /** Breite des eigenen Stifts in mm; null = die der Ebene. */
  width: number | null;
  points: number;
}
interface Shape {
  chunks: Chunk[];
  box: Box | null;
}

const CHUNK_POINTS = 500;
const shapes = new WeakMap<readonly StrokeGroup[], Shape>();

function toChunks(group: StrokeGroup): Chunk[] {
  const out: Chunk[] = [];
  let part: Stroke[] = [];
  let points = 0;
  const flush = (): void => {
    if (!part.length) return;
    const path = new Path2D();
    for (const s of part) {
      path.moveTo(s[0]![0], s[0]![1]);
      // Ein einzelner Punkt braucht eine Strecke, damit das runde Ende erscheint.
      if (s.length === 1) path.lineTo(s[0]![0], s[0]![1] + 1e-3);
      for (let i = 1; i < s.length; i++) path.lineTo(s[i]![0], s[i]![1]);
    }
    out.push({ path, box: bbox(part)!, color: group.pen?.color ?? group.color, width: group.pen?.width ?? null, points });
    part = [];
    points = 0;
  };
  for (const s of group.strokes) {
    // Lange Linien teilen, mit einem gemeinsamen Punkt an der Naht.
    for (let i = 0; i < s.length; i += CHUNK_POINTS - 1) {
      const piece = i === 0 && s.length <= CHUNK_POINTS ? s : s.slice(i, i + CHUNK_POINTS);
      if (i > 0 && piece.length < 2) break;
      if (points + piece.length > CHUNK_POINTS) flush();
      part.push(piece);
      points += piece.length;
    }
  }
  flush();
  return out;
}

export function shapeOf(groups: readonly StrokeGroup[]): Shape {
  let s = shapes.get(groups);
  if (!s) {
    const chunks = groups.flatMap(toChunks);
    const boxes = chunks.map((c) => c.box);
    s = {
      chunks,
      box: boxes.length ? { minX: Math.min(...boxes.map((b) => b.minX)), minY: Math.min(...boxes.map((b) => b.minY)), maxX: Math.max(...boxes.map((b) => b.maxX)), maxY: Math.max(...boxes.map((b) => b.maxY)) } : null,
    };
    shapes.set(groups, s);
  }
  return s;
}

/** Rahmen in den Koordinaten der Ebene. */
export const localBox = (item: SceneItem): Box | null => item.frame ?? shapeOf(item.groups).box;
/** Achsparalleler Rahmen auf dem Blatt. */
export const sheetBox = (item: SceneItem): Box | null => {
  const b = localBox(item);
  return b && transformBox(b, item.transform);
};

/** Oberste Ebene unter dem Punkt: erst wer dort Tinte hat, dann der kleinste Rahmen. `reach` in mm. */
export function itemAt(items: readonly SceneItem[], p: Point, reach: number): SceneItem | null {
  let framed: SceneItem | null = null;
  let least = Infinity;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!;
    if (item.locked) continue;
    const box = localBox(item);
    if (!box) continue;
    const q = inverseTransformer(item.transform)(p);
    const r = reach / item.transform.scale;
    if (!inside(grow(box, r), q)) continue;
    if (inkAt(item, p, reach)) return item;
    const area = (box.maxX - box.minX) * (box.maxY - box.minY) * item.transform.scale ** 2;
    if (area < least) [framed, least] = [item, area];
  }
  return framed;
}
/** Gruppe, deren Tinte dem Punkt am nächsten liegt, höchstens `reach` entfernt. */
export function inkAt(item: SceneItem, at: Point, reach: number): StrokeGroup | undefined {
  const p = inverseTransformer(item.transform)(at);
  let least = (reach + item.width / 2) / item.transform.scale;
  let found: StrokeGroup | undefined;
  for (const g of item.groups)
    for (const s of g.strokes)
      for (let k = 0; k < s.length; k++) {
        const d = distToSegment(p, s[Math.max(0, k - 1)]!, s[k]!);
        if (d <= least) [least, found] = [d, g];
      }
  return found;
}
