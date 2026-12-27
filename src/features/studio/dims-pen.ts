import type { GeneratorLayer, Layer, LayerBase, Pen } from '../../engine/types.ts';
import { fillsPaper } from '../../engine/plot/fill.ts';
import { edit, editLayer, select, useEditor } from '../../store/editor.ts';
import { setStudio, useStudio } from './state.ts';

/** Maße eines Ansichtenblatts: dieselbe Ebene, aber mit eigenem Stift, eigenem Auge und eigener Zeile in der Liste. */

export const hasDims = (l: Layer | undefined): l is LayerBase & GeneratorLayer => l?.type === 'generator' && fillsPaper(l) && l.params.dimensions !== 'none' && l.params.dimensions !== false;
export const dimPenOf = (l: Layer): Pen => (l.type === 'generator' && l.dimPen) || l.pen;

/** `undefined`: wieder derselbe Stift wie für die Zeichnung. */
export const setDimPen = (id: string, dimPen: Pen | undefined): void =>
  editLayer(id, dimPen ? { de: 'Stift der Maße geändert', en: 'Changed pen of the dimensions' } : { de: 'Maße wieder wie die Zeichnung', en: 'Dimensions match the drawing again' }, (l) => (l.type === 'generator' ? { ...l, dimPen } : l), dimPen && 'dim-pen');
/** Wie beim Auge der Ebene geht es auch, wenn sie gesperrt ist. */
export const showDims = (id: string, on: boolean): void =>
  edit(on ? { de: 'Maße eingeblendet', en: 'Showed dimensions' } : { de: 'Maße ausgeblendet', en: 'Hid dimensions' }, (d) => ({ ...d, layers: d.layers.map((l) => (l.id === id && l.type === 'generator' ? { ...l, dimsHidden: !on || undefined } : l)) }));

/** Wählt die Ebene und meint damit nur ihre Maße, bis etwas anderes gewählt wird. */
export function pickDims(id: string): void {
  select([id]);
  setStudio({ dims: id });
}
useEditor.subscribe((s, old) => {
  const { dims } = useStudio.getState();
  if (!dims) return;
  const again = s.selection !== old.selection && s.doc === old.doc;
  if (again || s.selection.length !== 1 || s.selection[0] !== dims || !hasDims(s.doc.layers.find((l) => l.id === dims))) setStudio({ dims: null });
});
