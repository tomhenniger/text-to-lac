import { textContent } from '../../app/insert.ts';
import { addLayers, margin, newLayer } from '../../app/layers.ts';
import { useEditor } from '../../store/editor.ts';

/** Leere Textebene über die ganze Breite des Blatts. */
export async function addTextLayer(): Promise<void> {
  const { paper } = useEditor.getState().doc;
  addLayers([newLayer(await textContent('', undefined, { width: paper.w - 2 * margin(paper) }), 'Text')], { de: 'Text angelegt', en: 'Added text' });
}
