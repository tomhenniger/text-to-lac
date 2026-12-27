import type { CanvasTool, Paint, SceneItem, SheetView, ToolEvent } from '../../ui/canvas/index.ts';
import { drawLabel, inkAt, itemAt, sheetBox as boxOnSheet } from '../../ui/canvas/index.ts';
import { textsOf } from '../../i18n/index.ts';
import { useEditor } from '../../store/editor.ts';
import { dimPenOf } from './dims-pen.ts';
import { layerOf } from './edit.ts';
import { dropper } from './pen-moves.ts';
import { penShort } from './pens.ts';
import { setStudio, useStudio } from './state.ts';
import { penTexts } from './texts.ts';

const CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2 22l1-1h3l9-9-3-3-9 9v3l-1 1zM10 7l7 7 1.500-1.500-1.500-1.500 3-3a3 3 0 0 0-4-4l-3 3L11.500 5.500z" fill="#fff" stroke="#1a1f1c" stroke-width="1.500" stroke-linejoin="round"/></svg>')}") 2 22, crosshair`;
/** Auch von einer gesperrten Ebene darf man den Stift holen. */
const unlocked = (view: SheetView): SceneItem[] => view.props!.items.map((i) => ({ ...i, locked: false }));
/** Liegt unter dem Zeiger ein Maß? Dann gilt dessen Stift. */
const onDims = (hit: SceneItem, e: ToolEvent, view: SheetView): boolean => inkAt(hit, e.point, 6 / view.camera.scale)?.dims === true;
let over: { id: string; dims: boolean; at: readonly [number, number]; give: boolean } | null = null;

export const pipetteTool: CanvasTool = {
  id: 'pipette',
  cursor: CURSOR,
  down(e, view) {
    const hit = itemAt(e.shift ? view.props!.items : unlocked(view), e.point, 6 / view.camera.scale);
    if (hit) dropper(hit.id, e.shift, onDims(hit, e, view));
    return true;
  },
  hover(e, view) {
    const hit = itemAt(unlocked(view), e.point, 6 / view.camera.scale);
    over = hit && { id: hit.id, dims: onDims(hit, e, view), at: e.screen, give: e.shift };
    const id = hit?.id ?? null;
    if (useStudio.getState().target !== id) setStudio({ target: id });
  },
  key(e) {
    if (e.key !== 'Escape') return false;
    setStudio({ pipette: false, target: null });
    return true;
  },
  draw(p: Paint) {
    const { view } = p;
    for (const i of view.props!.items) if (view.props!.selection.includes(i.id)) outline(p, i.id);
    const layer = layerOf(over?.id);
    if (!over || !layer || !view.pointer) return;
    const t = textsOf(penTexts);
    const own = layerOf(useEditor.getState().selection[0]);
    const from = over.give ? (own ?? layer) : layer;
    const pen = (over.give ? useStudio.getState().dims : over.dims) ? dimPenOf(from) : from.pen;
    const [x, y] = [Math.max(4, Math.min(view.w - 220, over.at[0] + 14)), Math.max(4, over.at[1] - 34)];
    drawLabel(p, `      ${over.give ? t.give(penShort(pen), layer.name) : t.take(penShort(pen))}`, [x, y]);
    p.ctx.fillStyle = pen.color;
    p.ctx.strokeStyle = p.color('papier');
    p.ctx.lineWidth = 1;
    p.ctx.fillRect(x + 7, y + 5, 10, 10);
    p.ctx.strokeRect(x + 6.5, y + 4.5, 11, 11);
  },
};
function outline(p: Paint, id: string): void {
  const item = p.view.props!.items.find((i) => i.id === id)!;
  const b = boxOnSheet(item);
  if (!b) return;
  const [[x0, y0], [x1, y1]] = [p.px([b.minX, b.minY]), p.px([b.maxX, b.maxY])];
  p.ctx.strokeStyle = p.color('akzent');
  p.ctx.lineWidth = 1.5;
  p.ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
}

