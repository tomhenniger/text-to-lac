import type { Box } from '../engine/geometry.ts';
import { pageText, sizeFor, writableArea } from '../engine/place.ts';
import type { Layer, LayerBase, Paper, TextLayer } from '../engine/types.ts';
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

export type Text = LayerBase & TextLayer;
export const isText = (l: Layer): l is Text => l.type === 'text';
/** Beschreibbare Fläche, auf Wunsch mit überall gleichem Rand. */
export const roomFor = (paper: Paper, margin?: number): Box => writableArea(paper, printerOffset(), margin === undefined ? undefined : { left: margin, top: margin, right: margin, bottom: margin });

/** Füllt der Rahmen das Blatt, richtet sich der Text darin aus, statt sich zu verschieben. */
export function fillsPage(l: Text, paper: Paper): boolean {
  const area = roomFor(paper);
  return l.frame !== undefined && l.width !== null && l.transform.rotation === 0 && l.width * l.transform.scale > (area.maxX - area.minX) * 0.8 && l.frame.height * l.transform.scale > (area.maxY - area.minY) * 0.8;
}
export const onPage = (l: Text, area: Box): Text => ({
  ...l,
  width: (area.maxX - area.minX) / l.transform.scale,
  frame: { fit: false, maxSize: 40, align: 'top', ...l.frame, height: (area.maxY - area.minY) / l.transform.scale },
  transform: { ...l.transform, x: area.minX, y: area.minY },
});
/** Ein Text über das ganze Blatt füllt auch das neue, in passender Größe. Alles andere bleibt, wo es ist. */
export const refit = (l: Layer, from: Paper, to: Paper): Layer =>
  isText(l) && fillsPage(l, from) ? { ...onPage(l, roomFor(to)), ...(Math.abs(l.size - sizeFor(from)) < 0.05 && { size: sizeFor(to) }) } : l;
