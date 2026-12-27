import { addLayers, newLayer } from '../../app/layers.ts';
import { openFiles, pickFiles } from '../../app/files.ts';
import { errorLabel, notify, report } from '../../app/notify.ts';
import { chooseTool, SELECT } from '../../app/tool.ts';
import { generator, startValues } from '../../engine/generators/index.ts';
import { defaults, type ParamValues } from '../../engine/params.ts';
import { photoStyle, type PhotoStyle } from '../../engine/trace/styles.ts';
import { quadAspect } from '../../engine/trace/sheet.ts';
import { TRACE_PARAMS } from '../../engine/trace/auto.ts';
import type { GeneratorLayer, LayerContent, Point } from '../../engine/types.ts';
import { bbox } from '../../engine/geometry.ts';
import { writableArea } from '../../engine/place.ts';
import { fillsPaper } from '../../engine/plot/fill.ts';
import { centered } from '../../app/model-layout.ts';
import { DEFAULT_FONT_ID } from '../../engine/font/builtin.ts';
import { useEditor } from '../../store/editor.ts';
import { addAudio, addImage, addMesh } from '../../store/imports.ts';
import { printerOffset } from '../../store/printers.ts';
import { settings } from '../../store/settings.ts';
import type { Box, CanvasTool } from '../../ui/canvas/index.ts';
import { tasks } from '../../workers/client.ts';
import { setStudio, useStudio } from './state.ts';

/** Setzt Generatoren und Bilder aufs Blatt: mittig, an eine Stelle oder in einen aufgezogenen Rahmen. */

const NEW_IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif'];
const FILES = { mesh: ['stl', 'obj', '3mf'], audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'], image: NEW_IMAGE } as const;
const store = { mesh: addMesh, audio: addAudio, image: addImage } as const;

export const generatorContent = (id: string, presetId: string, assetId: string | null = null, over: ParamValues = {}): GeneratorLayer => {
  const g = generator(id);
  return { type: 'generator', generator: id, assetId, params: startValues(g, settings.getState().writingLang, over, g.presets.find((p) => p.id === presetId)) };
};

/** Fragt nach der Datei, die ein Generator braucht. `null`: abgebrochen. */
export async function askFile(id: string): Promise<string | null> {
  const kind = generator(id).needs?.kind;
  if (!kind || kind === 'code') return null;
  const [file] = await pickFiles(FILES[kind], false);
  return file ? store[kind](file) : null;
}

export async function placeGenerator(id: string, presetId: string, where: Box | Point | null = null, assetId: string | null = null): Promise<void> {
  const g = generator(id);
  const { paper } = useEditor.getState().doc;
  const area = writableArea(paper, printerOffset());
  const box = where && 'minX' in where ? where : null;
  const [w, h] = box ? [box.maxX - box.minX, box.maxY - box.minY] : [area.maxX - area.minX, area.maxY - area.minY];
  const fits = (key: string, to: number): ParamValues => {
    const p = g.params.find((x) => x.key === key);
    return p?.kind === 'number' ? { [key]: Math.round(Math.min(p.max, Math.max(p.min, box ? to : Math.min(to, p.default)))) } : {};
  };
  // Wer Breite und Höhe kennt, füllt den Rahmen; alle anderen werden danach passend skaliert.
  const content = generatorContent(id, presetId, assetId, g.params.some((p) => p.key === 'w') ? { ...fits('w', w), ...fits('h', h) } : {});
  const pen = useStudio.getState().pen;
  const name = g.label[settings.getState().lang];
  if (fillsPaper(content)) {
    const size = Number(content.type === 'generator' && content.params.size) || 120;
    addLayers([newLayer(content, name, centered(paper, size, size), pen)]);
    setStudio({ generator: { id, preset: presetId } });
    return;
  }
  let ink: Box = { minX: 0, minY: 0, maxX: w, maxY: h };
  try {
    // Beim Modell fehlen der Vorschau Schatten und damit Maße.
    const d = await tasks.run('draw', { layer: newLayer(content, name, {}, pen), paper, preview: id !== 'model' });
    ink = bbox(d.groups.flatMap((q) => q.strokes)) ?? ink;
  } catch (e) {
    // Die Ebene kommt trotzdem, dort lassen sich die Werte ändern; der Grund steht in ihren Eigenschaften.
    notify({ tone: 'warning', title: errorLabel(e) });
  }
  const [iw, ih] = [ink.maxX - ink.minX || 1, ink.maxY - ink.minY || 1];
  const fit = Math.min(w / iw, h / ih);
  const scale = Math.round((box ? fit : Math.min(1, fit)) * 1000) / 1000 || 1;
  const c: Point = box ? [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2] : where ? (where as Point) : [(area.minX + area.maxX) / 2, (area.minY + area.maxY) / 2];
  addLayers([newLayer(content, name, { x: c[0] - (ink.minX + iw / 2) * scale, y: c[1] - (ink.minY + ih / 2) * scale, scale }, pen)]);
  setStudio({ generator: { id, preset: presetId } });
}
/** Fragt erst nach der Datei, wenn eine nötig ist. */
export async function insertGenerator(id: string, presetId: string, where: Box | Point | null = null): Promise<void> {
  const needs = generator(id).needs;
  if (!needs) return placeGenerator(id, presetId, where);
  const asset = await askFile(id);
  if (asset) await placeGenerator(id, presetId, where, asset);
}

/** Bild als Linien nachzeichnen (`lines`) oder als Foto in einem Stil. */
export function photoContent(imageId: string, style: 'lines' | PhotoStyle, width: number): LayerContent {
  if (style === 'lines') return { type: 'trace', imageId, width, corners: null, params: defaults(TRACE_PARAMS) };
  return { type: 'image', imageId, width, style, params: defaults(photoStyle(style).params), palette: [], fontId: style === 'ascii' ? DEFAULT_FONT_ID : null };
}
export async function insertPhoto(file: File, style: 'lines' | PhotoStyle, where: Box | Point | null = null): Promise<void> {
  const { paper } = useEditor.getState().doc;
  const area = writableArea(paper, printerOffset());
  const box = where && 'minX' in where ? where : null;
  const imageId = await addImage(file);
  // Liegt ein Blatt Papier im Foto, zählt nur das Blatt.
  const corners = style === 'lines' ? await tasks.run('detectSheet', { imageId }).catch(() => null) : null;
  const photo = await tasks.run('preview', { imageId, longest: 64 });
  const aspect = corners ? quadAspect(corners, photo.w, photo.h) : photo.h / photo.w;
  const width = Math.floor(box ? box.maxX - box.minX : Math.min(180, area.maxX - area.minX, (area.maxY - area.minY) / aspect));
  const content = photoContent(imageId, style, width);
  if (content.type === 'trace') content.corners = corners;
  const at = box ? { x: box.minX, y: box.minY } : where ? { x: (where as Point)[0] - width / 2, y: (where as Point)[1] - width / 3 } : { x: area.minX, y: area.minY };
  addLayers([newLayer(content, file.name.replace(/\.[^.]+$/, ''), at, useStudio.getState().pen)]);
  chooseTool(SELECT);
  setStudio({ traceView: 'compare' });
}
export async function pickPhoto(where: Box | Point | null = null): Promise<void> {
  const [file] = await pickFiles([...NEW_IMAGE, 'svg'], false);
  if (!file) return;
  if (/\.svg$/i.test(file.name)) await openFiles([file]);
  else await insertPhoto(file, useStudio.getState().photoStyle, where);
}

/** Klick setzt an die Stelle, Aufziehen in den Rahmen. */
function placer(id: string, place: (where: Box | Point) => Promise<void>): CanvasTool {
  let g: { from: Point; to: Point } | null = null;
  return {
    id,
    cursor: 'crosshair',
    down(e) {
      g = { from: e.point, to: e.point };
      return true;
    },
    move: (e) => void (g &&= { ...g, to: e.point }),
    up(e, view) {
      if (!g) return;
      const { from } = g;
      g = null;
      const [w, h] = [Math.abs(e.point[0] - from[0]), Math.abs(e.point[1] - from[1])];
      const box: Box = { minX: Math.min(from[0], e.point[0]), minY: Math.min(from[1], e.point[1]), maxX: Math.max(from[0], e.point[0]), maxY: Math.max(from[1], e.point[1]) };
      void place(Math.min(w, h) * view.camera.scale > 12 ? box : from).catch(report);
    },
    cancel: () => void (g = null),
    key(e) {
      if (e.key !== 'Escape') return false;
      chooseTool(SELECT);
      return true;
    },
    draw(p) {
      if (!g) return;
      const [[ax, ay], [bx, by]] = [p.px(g.from), p.px(g.to)];
      p.ctx.strokeStyle = p.color('akzent');
      p.ctx.lineWidth = 1.5;
      p.ctx.strokeRect(ax, ay, bx - ax, by - ay);
    },
  };
}
export const traceTool = placer('trace', pickPhoto);
export const shapeTool = placer('shapes', async (where) => {
  const { id, preset } = useStudio.getState().generator;
  if (generator(id).needs?.kind === 'code') setStudio({ gallery: true });
  else await insertGenerator(id, preset, where);
  chooseTool(SELECT);
});
