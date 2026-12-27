import { DEFAULT_FONT_ID } from '../engine/font/builtin.ts';
import { generator, startValues } from '../engine/generators/index.ts';
import { defaults, type ParamValues } from '../engine/params.ts';
import { SVG_PARAMS } from '../engine/svg/index.ts';
import { newTextLayer } from '../engine/text/defaults.ts';
import { TRACE_PARAMS } from '../engine/trace/auto.ts';
import type { LayerContent, Point, TextLayer } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { loadFont } from '../store/fonts.ts';
import { addAudio, addImage, addMesh, readSvgFile } from '../store/imports.ts';
import { addOutlineFont } from '../store/library.ts';
import { settings } from '../store/settings.ts';
import { addLayers, margin, newLayer } from './layers.ts';
import { notify } from './notify.ts';

/** Neue Ebenen aus Text und Dateien. Zieht die Vorgaben der Engine nach sich und wird deshalb erst bei Bedarf geladen. */

const title = (file: File): string => file.name.replace(/\.[^.]+$/, '');
const paper = () => useEditor.getState().doc.paper;
/** So breit wie das Blatt ohne Ränder, höchstens `most`. */
const room = (most = Infinity): number => Math.min(most, paper().w - 2 * margin(paper()));
/** Fallen gelassen wird mittig unter den Zeiger. */
const under = (at: Point | null, width: number) => (at ? { x: at[0] - width / 2, y: at[1] - width / 3 } : {});
const place = (content: LayerContent, name: string, at: Point | null, width: number): void => addLayers([newLayer(content, name, under(at, width))]);

export async function textContent(text: string, fontId = DEFAULT_FONT_ID, over: Partial<TextLayer> = {}): Promise<TextLayer> {
  const face = (await loadFont(fontId)) ?? (await loadFont(DEFAULT_FONT_ID))!;
  return newTextLayer(text, face, { size: 5, lineHeight: 2.1, ...over });
}
export async function insertText(text: string, at: Point | null = null): Promise<void> {
  const words = text.replace(/\r\n?/g, '\n').slice(0, 200_000);
  addLayers([newLayer(await textContent(words, undefined, { width: room() }), words.trim().split('\n')[0]!.slice(0, 40), at ? { x: at[0], y: at[1] } : {})]);
}

export async function insertImage(file: File, at: Point | null): Promise<void> {
  const width = room(180);
  place({ type: 'trace', imageId: await addImage(file), width, corners: null, params: defaults(TRACE_PARAMS) }, title(file), at, width);
}
export async function insertSvg(file: File, at: Point | null): Promise<void> {
  const width = room(120);
  place({ type: 'svg', source: await readSvgFile(file), width, params: defaults(SVG_PARAMS) }, title(file), at, width);
}
const generated = (id: string, assetId: string, over: ParamValues = {}): LayerContent => ({ type: 'generator', generator: id, params: startValues(generator(id), settings.getState().writingLang, over), assetId });
export async function insertModel(file: File, at: Point | null): Promise<void> {
  place(generated('model', await addMesh(file)), title(file), at, 150);
}
export async function insertAudio(file: File, at: Point | null): Promise<void> {
  const width = room(180);
  place(generated('wave', await addAudio(file), { size: width }), title(file), at, width);
}
export async function addFont(file: File): Promise<void> {
  await addOutlineFont(file);
  notify({ tone: 'info', title: { de: `Schrift „${title(file)}“ ist da.`, en: `Font “${title(file)}” is ready.` } });
}
