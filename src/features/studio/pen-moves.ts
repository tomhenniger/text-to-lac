import { report } from '../../app/notify.ts';
import { historyLabel } from '../../app/layers.ts';
import type { Pen } from '../../engine/types.ts';
import { useEditor } from '../../store/editor.ts';
import { useInk } from '../../store/ink.ts';
import { copyInk, pasteInk, pickInk, setPen } from '../../store/pens.ts';
import { dimPenOf, setDimPen } from './dims-pen.ts';
import { layerOf } from './edit.ts';
import { markedRange, setStudio, useStudio, useTextEdit } from './state.ts';

/** Stifte vergeben, kopieren und weitergeben. Sind nur die Maße eines Blatts gemeint (`dims`), geht es um deren Stift. */

const now = (): string | null => useStudio.getState().dims;
/** Markierte Textstelle der einzigen gewählten Ebene. */
const marked = (selection: readonly string[]) => (selection.length === 1 ? markedRange(useTextEdit.getState(), selection[0]!) : null);

export function givePen(pen: Pen): void {
  const { selection } = useEditor.getState();
  const dims = now();
  const range = marked(selection);
  if (dims) setDimPen(dims, pen);
  else if (range) void import('./text-pens.ts').then((m) => m.markText(selection[0]!, range, pen), report);
  else if (selection.length) setPen(selection, pen, historyLabel(selection, 'mit neuem Stift', 'New pen for'));
}

export function copyPen(dims = now()): void {
  const id = dims ?? useEditor.getState().selection[0];
  const layer = layerOf(id);
  if (!layer) return;
  if (dims) useInk.setState({ copied: { pen: dimPenOf(layer) } });
  else copyInk(layer.id);
}
export function pastePen(dims = now()): void {
  const { selection } = useEditor.getState();
  const pen = useInk.getState().copied?.pen;
  if (dims && pen) setDimPen(dims, pen);
  else if (!dims) pasteInk(selection, historyLabel(selection, 'mit kopiertem Stift', 'Pasted pen to'));
}
/** Der Stift der Maße geht an alle anderen Ebenen, die eigene Zeichnung behält ihren. */
export function penToAll(dims = now()): void {
  const { selection, doc } = useEditor.getState();
  const label = { de: 'Stift auf alle Ebenen', en: 'Pen to all layers' };
  if (dims) setPen(doc.layers.flatMap((l) => (l.id === dims ? [] : l.id)), dimPenOf(layerOf(dims)!), label);
  else pickInk(selection[0]!, null, label);
}

/** Pipette: holt den Stift einer anderen Ebene, mit `give` gibt sie den eigenen dorthin. `part`: Getroffen sind die Maße von `from`. */
export function dropper(from: string, give: boolean, part = false): void {
  const { selection } = useEditor.getState();
  const [own, source] = [layerOf(selection[0]), layerOf(from)];
  if (!own || !source) return;
  const dims = now();
  if (give) {
    const label = historyLabel([from], 'mit übertragenem Stift', 'Pen handed to');
    const pen = dims ? dimPenOf(own) : own.pen;
    if (part) setDimPen(from, pen);
    else if (dims) setPen([from], pen, label);
    else pickInk(own.id, [from], label);
    return;
  }
  const label = historyLabel(selection, 'mit übernommenem Stift', 'Picked up pen for');
  const pen = part ? dimPenOf(source) : source.pen;
  if (dims || marked(selection)) givePen(pen);
  else if (part) setPen(selection, pen, label);
  else pickInk(from, selection, label);
  setStudio({ pen, pipette: false, target: null });
}
