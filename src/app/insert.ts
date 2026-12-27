import { DEFAULT_FONT_ID } from '../engine/font/builtin.ts';
import { generator, startValues } from '../engine/generators/index.ts';
import { defaults, type ParamValues } from '../engine/params.ts';
import { SVG_PARAMS } from '../engine/svg/index.ts';
import { newTextLayer } from '../engine/text/defaults.ts';
import { writableArea } from '../engine/place.ts';
import { TRACE_PARAMS } from '../engine/trace/auto.ts';
import { bbox, type Box } from '../engine/geometry.ts';
import type { LayerContent, Point, TextLayer } from '../engine/types.ts';
import { useEditor } from '../store/editor.ts';
import { loadFont } from '../store/fonts.ts';
import { addAudio, addImage, addMesh, readSvgFile } from '../store/imports.ts';
import { addOutlineFont } from '../store/library.ts';
import { printerOffset } from '../store/printers.ts';
import { settings } from '../store/settings.ts';
import { tasks } from '../workers/client.ts';
import { addLayers, newLayer } from './layers.ts';
import { notify } from './notify.ts';

/** Neue Ebenen aus Text und Dateien. Zieht die Vorgaben der Engine nach sich und wird deshalb erst bei Bedarf geladen. */

const title = (file: File): string => file.name.replace(/\.[^.]+$/, '');
/** Fläche, auf der Neues landet: mit Rand und nur, wo der Stift hinkommt. */
const area = (): Box => writableArea(useEditor.getState().doc.paper, printerOffset());
const room = (most = Infinity): number => Math.floor(Math.min(most, area().maxX - area().minX));
const inkOf = (content: LayerContent, name: string): Promise<Box | null> =>
  tasks.run('draw', { layer: newLayer(content, name), paper: useEditor.getState().doc.paper, preview: true }).then((d) => bbox(d.groups.flatMap((g) => g.strokes)), () => null);
/** Fallen gelassen wird mittig unter den Zeiger, sonst oben auf die freie Fläche und nie größer als sie. */
async function place(content: LayerContent, name: string, at: Point | null, width: number): Promise<void> {
  if (at) {
    addLayers([newLayer(content, name, { x: at[0] - width / 2, y: at[1] - width / 3 })]);
    return;
  }
  const a = area();
  // Wie hoch es wird, zeigt erst die Zeichnung. Misslingt sie, kommt die Ebene trotzdem und nennt dort den Grund.
  const ink = (await inkOf(content, name)) ?? { minX: 0, minY: 0, maxX: width, maxY: width };
  const [w, h] = [ink.maxX - ink.minX || 1, ink.maxY - ink.minY || 1];
  const scale = Math.min(1, (a.maxX - a.minX) / w, (a.maxY - a.minY) / h);
  addLayers([newLayer(content, name, { x: (a.minX + a.maxX - w * scale) / 2 - ink.minX * scale, y: a.minY - ink.minY * scale, scale })]);
}
/** Breite, mit der ein Bild ganz auf die freie Fläche passt. */
async function imageRoom(imageId: string, most: number): Promise<number> {
  const { w, h } = await tasks.run('preview', { imageId, longest: 64 });
  return Math.floor(Math.min(room(most), ((area().maxY - area().minY) * w) / h));
}

export async function textContent(text: string, fontId = DEFAULT_FONT_ID, over: Partial<TextLayer> = {}): Promise<TextLayer> {
  const face = (await loadFont(fontId)) ?? (await loadFont(DEFAULT_FONT_ID))!;
  return newTextLayer(text, face, { size: 5, lineHeight: 2.1, ...over });
}
export async function insertText(text: string, at: Point | null = null, fontId?: string, name?: string): Promise<void> {
  const words = text.replace(/\r\n?/g, '\n').slice(0, 200_000);
  let content = await textContent(words, fontId, { width: room() });
  const called = name ?? words.trim().split('\n')[0]!.slice(0, 40);
  let [x, y] = at ?? [0, 0];
  if (!at) {
    // Schwünge ragen über die erste Zeile und beide Ränder hinaus; auch sie sollen erreichbar sein.
    let ink = await inkOf(content, called);
    const more = Math.ceil(Math.max(0, -(ink?.minX ?? 0)) + Math.max(0, (ink?.maxX ?? 0) - room()));
    if (more && more < room() / 2) {
      content = { ...content, width: room() - more };
      ink = await inkOf(content, called);
    }
    [x, y] = [area().minX - Math.min(0, ink?.minX ?? 0), area().minY - Math.min(0, ink?.minY ?? 0)];
  }
  addLayers([newLayer(content, called, { x, y })]);
}

export async function insertImage(file: File, at: Point | null): Promise<void> {
  const imageId = await addImage(file);
  const width = await imageRoom(imageId, 180);
  const [x, y] = at ? [at[0] - width / 2, at[1] - width / 3] : [area().minX, area().minY];
  addLayers([newLayer({ type: 'trace', imageId, width, corners: null, params: defaults(TRACE_PARAMS) }, title(file), { x, y })]);
}
export async function insertSvg(file: File, at: Point | null): Promise<void> {
  const width = room(120);
  await place({ type: 'svg', source: await readSvgFile(file), width, params: defaults(SVG_PARAMS) }, title(file), at, width);
}
const generated = (id: string, assetId: string, over: ParamValues = {}): LayerContent => ({ type: 'generator', generator: id, params: startValues(generator(id), settings.getState().writingLang, over), assetId });
export async function insertModel(file: File, at: Point | null): Promise<void> {
  await place(generated('model', await addMesh(file)), title(file), at, 150);
}
export async function insertAudio(file: File, at: Point | null): Promise<void> {
  const width = room(180);
  await place(generated('wave', await addAudio(file), { size: width }), title(file), at, width);
}
export async function addFont(file: File): Promise<void> {
  await addOutlineFont(file);
  notify({ tone: 'info', title: { de: `Schrift „${title(file)}“ ist da.`, en: `Font “${title(file)}” is ready.` } });
}
