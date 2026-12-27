import { bbox, type Box } from '../engine/geometry.ts';
import type { ParamValues } from '../engine/params.ts';
import { writableArea } from '../engine/place.ts';
import type { LayerDrawing } from '../engine/plot/document.ts';
import type { Layer, Paper, Transform } from '../engine/types.ts';
import { printerOffset } from '../store/printers.ts';

/** Aufbau eines 3D-Modells wechseln: eine Ansicht liegt frei, das Ansichtenblatt füllt das Papier von selbst, die Drehfolge fängt blattfüllend an. */
export type ModelLayout = 'single' | 'technical' | 'grid';

const area = (paper: Paper): Box => writableArea(paper, printerOffset());
const HAIR = { left: 1, top: 1, right: 1, bottom: 1 };
/** Mittig, wo der Stift hinkommt: mit Rand, sonst bis an die Kante, und erst dann kleiner. Schwünge über die Maße der Zeichnung hinaus zählen mit. */
export function centeredBox(paper: Paper, { w, h, groups }: Pick<LayerDrawing, 'w' | 'h' | 'groups'>): Transform {
  const ink = bbox([...groups.flatMap((g) => g.strokes), [[0, 0], [w, h]]])!;
  const [iw, ih] = [ink.maxX - ink.minX, ink.maxY - ink.minY];
  const [a, b] = [area(paper), writableArea(paper, printerOffset(), HAIR)];
  const box = iw <= a.maxX - a.minX + 0.5 && ih <= a.maxY - a.minY + 0.5 ? a : b;
  const scale = Math.min(1, (box.maxX - box.minX) / iw, (box.maxY - box.minY) / ih);
  return { x: (box.minX + box.maxX - iw * scale) / 2 - ink.minX * scale, y: (box.minY + box.maxY - ih * scale) / 2 - ink.minY * scale, scale, rotation: 0 };
}
/** Maße, mit denen die Drehfolge das Papier füllt. */
export function gridSize(paper: Paper): { w: number; h: number } {
  const a = area(paper);
  return { w: Math.floor(a.maxX - a.minX), h: Math.floor(a.maxY - a.minY) };
}
/** Mitten auf der beschreibbaren Fläche und nie größer als sie. */
export function centered(paper: Paper, w: number, h: number): Transform {
  const a = area(paper);
  const scale = Math.min(1, (a.maxX - a.minX) / w, (a.maxY - a.minY) / h);
  return { x: (a.minX + a.maxX - w * scale) / 2, y: (a.minY + a.maxY - h * scale) / 2, scale, rotation: 0 };
}

/** Lage der einzelnen Ansicht, solange die Drehfolge das Blatt belegt. */
const before = new Map<string, Transform>();

export function withLayout(l: Layer, layout: ModelLayout, paper: Paper): Layer {
  if (l.type !== 'generator' || l.params.layout === layout) return l;
  const was = l.params.layout;
  const params: ParamValues = { ...l.params, layout };
  if (layout === 'technical') return { ...l, params: { ...params, hidden: 'dashed' } };
  if (layout === 'grid') {
    before.set(l.id, l.transform);
    const size = gridSize(paper);
    return { ...l, params: { ...params, ...size }, transform: centered(paper, size.w, size.h) };
  }
  const at = (was === 'grid' && before.get(l.id)) || (was === 'grid' ? null : l.transform);
  const size = Number(l.params.size) || 120;
  // Die Mitte muss auf dem Papier liegen und das Modell zum größten Teil auch, sonst kommt es in die Mitte.
  const half = at && (size * at.scale) / 2;
  const slack = half ? half * 0.35 : 0;
  const a = at && (at.rotation * Math.PI) / 180;
  const middle = at && half && a !== null ? [at.x + half * Math.cos(a) - half * Math.sin(a), at.y + half * Math.sin(a) + half * Math.cos(a)] : null;
  const stays = at && half && middle && middle[0]! - half >= -slack && middle[1]! - half >= -slack && middle[0]! + half <= paper.w + slack && middle[1]! + half <= paper.h + slack;
  return { ...l, params, transform: stays ? at : centered(paper, size, size) };
}
