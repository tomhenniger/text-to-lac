import { useMemo } from 'react';
import { fillsPaper } from '../engine/plot/fill.ts';
import type { Layer } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { type Box, type SceneItem, sheetBox } from '../ui/canvas/index.ts';
import { type Drawn, useDrawings } from './drawings.ts';

const NONE: SceneItem['groups'] = [];
const memo = new WeakMap<Layer, { drawing: Drawn['drawing']; item: SceneItem }>();

/** Ebene, wie sie auf dem Blatt liegt. Dasselbe Objekt, solange sich nichts geändert hat. */
export function sceneItem(layer: Layer, drawn: Drawn | undefined): SceneItem {
  const drawing = drawn?.drawing ?? null;
  const old = memo.get(layer);
  if (old?.drawing === drawing) return old.item;
  const box = layer.type === 'text' && layer.width !== null && layer.arrange === 'lines';
  const item: SceneItem = {
    id: layer.id,
    groups: drawing?.groups ?? NONE,
    transform: drawing?.place ?? layer.transform,
    color: layer.pen.color,
    width: layer.pen.width,
    locked: layer.locked,
    ...(fillsPaper(layer) && { pinned: true, ...(drawing && { frame: { minX: 0, minY: 0, maxX: drawing.w, maxY: drawing.h } }) }),
    ...(box && { frame: { minX: 0, minY: 0, maxX: layer.width!, maxY: layer.frame?.height ?? Math.max(drawing?.h ?? 0, layer.size) }, resizable: true }),
  };
  memo.set(layer, { drawing, item });
  return item;
}

/** Sichtbare Ebenen, von unten nach oben. */
export function useScene(): SceneItem[] {
  const layers = useEditor((s) => s.doc.layers);
  const drawn = useDrawings((s) => s.byLayer);
  return useMemo(() => layers.filter((l) => l.visible).map((l) => sceneItem(l, drawn.get(l.id))), [layers, drawn]);
}
/** Rahmen des Gezeichneten auf dem Blatt, auch bei Text in einem größeren Rahmen; null, solange nichts da ist. */
export function inkBox(layer: Layer, drawn: Drawn | undefined): Box | null {
  const groups = drawn?.drawing?.groups;
  const transform = drawn?.drawing?.place ?? layer.transform;
  return groups?.length ? sheetBox({ id: layer.id, groups, transform, color: layer.pen.color, width: layer.pen.width }) : null;
}
/** Rahmen einer Ebene auf dem Blatt in mm; null, solange nichts gezeichnet ist. */
export const layerBox = (layer: Layer): Box | null => sheetBox(sceneItem(layer, useDrawings.getState().byLayer.get(layer.id)));
