import { pageText } from '../engine/place.ts';
import { useEditor } from '../store/editor.ts';
import { loadFont } from '../store/fonts.ts';
import { useLibrary } from '../store/library.ts';
import { printerOffset } from '../store/printers.ts';
import { newDocument } from './files.ts';
import { addLayers, newLayer } from './layers.ts';

/** Schwungvoll, solange es noch keine eigene Handschrift gibt. */
export const FIRST_FONT = 'EMSAllure';
export const firstFont = (): string => useLibrary.getState().fonts[0]?.id ?? FIRST_FONT;

/** Text über die ganze beschreibbare Fläche. */
export async function addPageText(text = '', fontId = firstFont()): Promise<void> {
  const face = (await loadFont(fontId)) ?? (await loadFont(FIRST_FONT))!;
  const { content, transform } = pageText(text, face, useEditor.getState().doc.paper, printerOffset());
  addLayers([newLayer(content, text.trim().split('\n')[0]!.slice(0, 40) || 'Text', transform)], { de: 'Text angelegt', en: 'Added text' });
}
/** Neues Blatt mit einem Text; Rückgängig beginnt bei der ersten eigenen Änderung. */
export async function startText(text = '', fontId = firstFont()): Promise<void> {
  if (useEditor.getState().doc.layers.length) await newDocument();
  await addPageText(text, fontId);
  useEditor.setState({ past: [] });
}
