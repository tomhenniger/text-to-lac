import type { CanvasTool, Paint, SceneItem, SheetView } from '../../ui/canvas/index.ts';
import { drawLabel, itemAt, sheetBox as boxOnSheet } from '../../ui/canvas/index.ts';
import { historyLabel } from '../../app/layers.ts';
import { textsOf } from '../../i18n/index.ts';
import { useEditor } from '../../store/editor.ts';
import { pickInk } from '../../store/pens.ts';
import { layerOf } from './edit.ts';
import { penShort } from './pens.ts';
import { markText } from './text-pens.ts';
import { markedRange, setStudio, useStudio, useTextEdit } from './state.ts';
import { penTexts } from './texts.ts';

/** Pipette: Ein Klick holt den Stift einer anderen Ebene, mit Umschalt gibt er den eigenen dorthin. */
export function dropper(from: string, give: boolean): void {
  const { selection } = useEditor.getState();
  const own = selection[0];
  if (!own) return;
  const source = layerOf(from);
  if (!source) return;
  if (give) pickInk(own, [from], historyLabel([from], 'mit übertragenem Stift', 'Pen handed to'));
  else {
    const range = selection.length === 1 ? markedRange(useTextEdit.getState(), own) : null;
    if (range) markText(own, range, source.pen);
    else pickInk(from, selection, historyLabel(selection, 'mit übernommenem Stift', 'Picked up pen for'));
    setStudio({ pen: source.pen });
  }
  if (!give) setStudio({ pipette: false, target: null });
}

const CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M2 22l1-1h3l9-9-3-3-9 9v3l-1 1zM10 7l7 7 1.500-1.500-1.500-1.500 3-3a3 3 0 0 0-4-4l-3 3L11.500 5.500z" fill="#fff" stroke="#1a1f1c" stroke-width="1.500" stroke-linejoin="round"/></svg>')}") 2 22, crosshair`;
/** Auch von einer gesperrten Ebene darf man den Stift holen. */
const unlocked = (view: SheetView): SceneItem[] => view.props!.items.map((i) => ({ ...i, locked: false }));
let over: { id: string; at: readonly [number, number]; give: boolean } | null = null;

export const pipetteTool: CanvasTool = {
  id: 'pipette',
  cursor: CURSOR,
  down(e, view) {
    const hit = itemAt(e.shift ? view.props!.items : unlocked(view), e.point, 6 / view.camera.scale);
    if (hit) dropper(hit.id, e.shift);
    return true;
  },
  hover(e, view) {
    const hit = itemAt(unlocked(view), e.point, 6 / view.camera.scale);
    over = hit && { id: hit.id, at: e.screen, give: e.shift };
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
    const pen = over.give ? (own?.pen ?? layer.pen) : layer.pen;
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

