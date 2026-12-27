import { dimAt, dimKey, dimOf, dimParams, drag, drop, grab, holding, type Host, marksOf, pickTarget, removeDim, targetAt } from '../../app/dims/controller.ts';
import { useDims } from '../../app/dims/state.ts';
import { gesture, useDrawings } from '../../app/drawings.ts';
import { historyLabel } from '../../app/layers.ts';
import { sheet } from '../../app/ui-state.ts';
import { fillsPaper } from '../../engine/plot/fill.ts';
import type { Layer, SheetInfo } from '../../engine/types.ts';
import type { LayerDrawing } from '../../engine/plot/document.ts';
import { settings } from '../../store/settings.ts';
import { dropStep, editLayer, useEditor } from '../../store/editor.ts';
import { type CanvasTool, createSelectTool, drawLabel, type ToolEvent, type SheetView } from '../../ui/canvas/index.ts';
import { onlySelected } from './edit.ts';

let moves = 0;
/** Ansichtenblatt als Gegenstand der Maß-Bedienung; null, solange noch keine Zeichnung da ist oder die Maße ausgeblendet sind. */
export function hostOf(layer: Layer | undefined, drawing: LayerDrawing | null | undefined): Host | null {
  if (layer?.type !== 'generator' || !layer.assetId || !fillsPaper(layer) || layer.dimsHidden || !drawing?.sheet || !drawing.place) return null;
  const { id, assetId } = layer;
  return {
    key: id,
    assetId,
    params: dimParams(layer.params),
    sheet: drawing.sheet as SheetInfo,
    place: drawing.place,
    set: (values) => editLayer(id, historyLabel([id], 'neu bemaßt', 'Changed dimensions of'), (l) => (l.type === 'generator' ? { ...l, params: { ...l.params, ...values } } : l), holding() ? `dims${moves}` : ''),
  };
}
const now = (): Host | null => {
  const l = onlySelected();
  return hostOf(l, l && useDrawings.getState().byLayer.get(l.id)?.drawing);
};
const reach = (e: ToolEvent, view: SheetView): number => (e.pointer === 'mouse' ? 7 : 16) / view.camera.scale;
const free = (): boolean => !onlySelected()?.locked;
export const deletePicked = (): void => {
  const h = now();
  const d = h && dimOf(h, useDims.getState().picked);
  if (d) removeDim(h, d);
};
const active = (h: Host | null): h is Host => h !== null && useDims.getState().adding === h.key;

const whole = createSelectTool();
let before = 0;
/** Auswahlwerkzeug, solange ein Ansichtenblatt gewählt ist: Maße setzen, greifen und verschieben. */
export const dimsTool: CanvasTool = {
  id: 'dims',
  cursor(e, view) {
    const h = now();
    if (active(h)) return 'crosshair';
    if (h && e && free() && dimAt(h, e.point, reach(e, view))) return holding() ? 'grabbing' : 'grab';
    return typeof whole.cursor === 'function' ? whole.cursor(e, view) : 'default';
  },
  hover(e, view) {
    const h = now();
    if (active(h)) useDims.setState({ hover: targetAt(h, e.point, reach(e, view)) });
    else {
      const lit = (h && dimAt(h, e.point, reach(e, view))?.id) ?? null;
      if (useDims.getState().lit !== lit) useDims.setState({ lit });
      whole.hover?.(e, view);
    }
  },
  down(e, view) {
    const h = now();
    if (active(h)) {
      useDims.setState({ hover: targetAt(h, e.point, reach(e, view)) });
      return true;
    }
    if (h && free() && grab(h, e.point, reach(e, view))) {
      moves++;
      before = useEditor.getState().past.length;
      gesture(true);
      return true;
    }
    useDims.setState({ picked: null });
    return whole.down!(e, view);
  },
  move(e, view) {
    const h = now();
    if (h && holding()) drag(h, e.point, 3 / view.camera.scale);
    else if (active(h)) useDims.setState({ hover: targetAt(h, e.point, reach(e, view)) });
    else whole.move!(e, view);
  },
  up(e, view) {
    const h = now();
    if (holding()) {
      drop();
      gesture(false);
    } else if (active(h)) pickTarget(h);
    else whole.up!(e, view);
  },
  cancel(view) {
    if (holding()) {
      if (useEditor.getState().past.length > before) dropStep();
      drop();
      gesture(false);
    } else if (active(now())) useDims.setState({ hover: null });
    else whole.cancel!(view);
  },
  tap: (e, view) => whole.tap!(e, view),
  key(e, view) {
    const h = now();
    return (h !== null && free() && dimKey(h, e)) || whole.key!(e, view);
  },
  draw(p) {
    whole.draw!(p);
    const h = now();
    if (!h) return;
    const { marks, label } = marksOf(h, settings.getState().lang);
    const { ctx } = p;
    ctx.save();
    ctx.strokeStyle = p.color('akzent');
    ctx.lineWidth = 2.5;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const m of marks) {
      ctx.globalAlpha = m.tone === 'hover' ? 0.6 : 1;
      ctx.beginPath();
      for (const s of m.strokes) s.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](...p.px(q)));
      if (m.dot) ctx.arc(...p.px(m.dot), 5, 0, 7);
      ctx.stroke();
    }
    ctx.restore();
    if (label) {
      const [x, y] = p.px(label.at);
      drawLabel(p, label.text, [x + 12, y - 28]);
    }
  },
};
useDims.subscribe(() => sheet.schedule());
