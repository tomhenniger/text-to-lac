import type { Box } from '../geometry.ts';
import { NO_OFFSET, type Offset } from '../output/guard.ts';
import { paperMargins, writableArea } from '../place.ts';
import type { Layer, LayerBase, LayerContent, Paper } from '../types.ts';

/** Füllt diese Ebene immer das ganze Papier? Dann zählen ihre gespeicherte Lage, Größe und Spiegelung nicht. */
export const fillsPaper = (l: LayerContent): boolean => l.type === 'generator' && l.generator === 'model' && l.params.layout === 'technical';

/** Kleiner wird ein Blatt nie, auch wenn das Papier neben der Matte liegt. */
const LEAST = 40;
/** Fläche, die eine solche Ebene füllt: der beschreibbare Bereich, abzüglich dessen, was ein zweiter Strich übersteht. */
export function paperRoom(layer: Pick<LayerBase, 'second'>, paper: Paper, offset: Offset = NO_OFFSET): Box {
  let box = writableArea(paper, offset);
  if (box.maxX - box.minX < LEAST || box.maxY - box.minY < LEAST) {
    const m = paperMargins(paper);
    box = { minX: m.left, minY: m.top, maxX: paper.w - m.right, maxY: paper.h - m.bottom };
  }
  const s = layer.second;
  const by = !s ? 0 : s.kind === 'outline' ? s.distance + s.pen.width : Math.max(Math.abs(s.dx), Math.abs(s.dy));
  return { minX: box.minX + by, minY: box.minY + by, maxX: box.maxX - by, maxY: box.maxY - by };
}

/** Die Ebene, wie sie gezeichnet wird: fest auf ihrer Fläche, in Originalgröße. */
export const onPaper = (layer: Layer, room: Box): Layer => ({ ...layer, mirrored: undefined, transform: { x: room.minX, y: room.minY, scale: 1, rotation: 0 } });
