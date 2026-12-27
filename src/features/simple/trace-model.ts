import { create } from 'zustand';
import { newDocument } from '../../app/files.ts';
import { addLayers, margin, newLayer } from '../../app/layers.ts';
import { errorLabel } from '../../app/notify.ts';
import { onPlate, plateWaits } from '../../app/plate.ts';
import { INKS } from '../../app/pens.ts';
import { go, TRACE } from '../../app/route.ts';
import { applyH, homography } from '../../engine/imaging/homography.ts';
import { unwarp } from '../../engine/imaging/image.ts';
import type { Rgba } from '../../engine/imaging/raster.ts';
import { newPaper, PAPERS } from '../../engine/papers.ts';
import { defaults, type ParamValue } from '../../engine/params.ts';
import { placePaper } from '../../engine/place.ts';
import { TRACE_PARAMS } from '../../engine/trace/auto.ts';
import { FULL_QUAD, type Quad, quadAspect } from '../../engine/trace/sheet.ts';
import type { Doc, Label, Layer, LayerBase, Paper, Pen, Point, TraceLayer } from '../../engine/types.ts';
import { read } from '../../store/db.ts';
import { edit, editLayer, useEditor, usualPaper } from '../../store/editor.ts';
import { addImage } from '../../store/imports.ts';
import { tasks } from '../../workers/client.ts';
import { layPaper, LOW } from './occasion-model.ts';
import { roomFor } from './text-model.ts';

export type Trace = LayerBase & TraceLayer;
const isTrace = (l: Layer): l is Trace => l.type === 'trace';
/** Die Zeichnung, um die es geht: die gewählte, sonst die erste. */
export function useTrace(): Trace | undefined {
  const layers = useEditor((s) => s.doc.layers);
  const selection = useEditor((s) => s.selection);
  const all = layers.filter(isTrace);
  return all.find((l) => selection.includes(l.id)) ?? all[0];
}

/* --- Foto hinein --- */

export interface Photo {
  imageId: string;
  name: string;
  /** Verkleinert, für die Anzeige. */
  image: Rgba;
  /** Pixel des Originals. */
  full: readonly [w: number, h: number];
}
let last: { imageId: string; photo: Promise<Photo> } | null = null;
/** Lädt ein Foto fürs Anzeigen; das zuletzt gezeigte bleibt greifbar. */
export function loadPhoto(imageId: string): Promise<Photo> {
  if (last?.imageId !== imageId) {
    const photo = Promise.all([tasks.run('preview', { imageId, longest: 1600 }), read('assets', imageId)]).then(([{ full, ...image }, asset]): Photo => ({ imageId, image, full, name: asset?.name ?? '' }));
    last = { imageId, photo };
    photo.catch(() => (last = null));
  }
  return last!.photo;
}

/** Was gerade hereinkommt. Steht außerhalb der Ansicht, weil Fotos auch per Ziehen und Einfügen kommen. */
export const useIncoming = create<{ busy: boolean; error: Label | null }>(() => ({ busy: false, error: null }));
let turnstile = 0;
export function forgetPhoto(): void {
  turnstile++;
  useIncoming.setState({ busy: false, error: null });
}
/** Liest ein Foto, sucht das Blatt darin und legt ein neues Projekt an. */
export async function takePhoto(file: File): Promise<void> {
  const mine = ++turnstile;
  useIncoming.setState({ busy: true, error: null });
  try {
    const imageId = await addImage(file);
    const [photo, corners] = await Promise.all([loadPhoto(imageId), tasks.run('detectSheet', { imageId })]);
    if (mine !== turnstile) return;
    const title = file.name.replace(/\.[^.]+$/, '');
    // Ein fotografiertes Papier wartet schon auf die Zeichnung.
    const waits = plateWaits();
    if (!waits) await newDocument(title || undefined);
    const pen: Pen = { color: INKS[1].hex, width: 0.5 };
    const layer = newLayer({ type: 'trace', imageId, width: 100, corners, params: defaults(TRACE_PARAMS) }, title, {}, pen) as Trace;
    const placed = fitted(layer, photo, corners ?? FULL_QUAD, FREE);
    if (!waits) useEditor.setState((s) => ({ doc: { ...s.doc, paper: placed.paper } }));
    addLayers([placed.layer]);
    if (!waits) useEditor.setState({ past: [] });
    useIncoming.setState({ busy: false });
    go(TRACE, { schritt: 'blatt' });
  } catch (e) {
    if (mine === turnstile) useIncoming.setState({ busy: false, error: errorLabel(e) });
  }
}

/* --- Ecken --- */

/** Vierteldrehungen im Uhrzeigersinn: Die erste Ecke der Zeichnung ist nicht mehr die obere linke im Bild. */
export const turnOf = (q: Quad): number => q.reduce((best, p, i) => (p[0] + p[1] < q[best]![0] + q[best]![1] ? i : best), 0);
export const rotated = (q: Quad, by = 1): Quad => q.map((_, i) => q[(i - by + 4 * 4) % 4]!) as Quad;
const spin = ([x, y]: Point): Point => [1 - y, x];
const times = (p: Point, n: number): Point => (n > 0 ? times(spin(p), n - 1) : p);
/** Ecken im Bild, wie es gedreht dasteht, und zurück. */
export const shownCorners = (q: Quad, turn: number): Quad => q.map((p) => times(p, turn)) as Quad;
export const imageCorners = (q: Quad, turn: number): Quad => q.map((p) => times(p, (4 - turn) % 4)) as Quad;

/** Raster im Viereck, in Hundertsteln des Bilds. */
export function gridPath(q: Quad): string {
  const map = homography([[0, 0], [1, 0], [1, 1], [0, 1]], q);
  if (!map) return '';
  const at = (x: number, y: number): string => applyH(map, [x, y]).map((v) => (v * 100).toFixed(2)).join(' ');
  return [0.25, 0.5, 0.75].map((t) => `M${at(t, 0)}L${at(t, 1)}M${at(0, t)}L${at(1, t)}`).join('');
}

/** Bild auf eine Leinwand, um Vierteldrehungen gewendet. */
export function paintPhoto(el: HTMLCanvasElement, img: Rgba, turn: number): void {
  const source = new OffscreenCanvas(img.w, img.h);
  source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  const [w, h] = turn % 2 ? [img.h, img.w] : [img.w, img.h];
  Object.assign(el, { width: w, height: h });
  const ctx = el.getContext('2d')!;
  ctx.translate(w / 2, h / 2);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.drawImage(source, -img.w / 2, -img.h / 2);
}
/** Das Blatt im Foto, gerade gezogen. */
export function flatten({ image: img }: Photo, q: Quad): Rgba | null {
  const w = Math.min(1400, Math.max(200, Math.round(Math.hypot((q[1][0] - q[0][0]) * img.w, (q[1][1] - q[0][1]) * img.h))));
  const h = Math.round(w * quadAspect(q, img.w, img.h));
  const map = homography([[0, 0], [w, 0], [w, h], [0, h]], q.map(([x, y]): Point => [x * img.w, y * img.h]));
  return map && h > 0 && h < 6000 ? unwarp(img, map, w, h) : null;
}

/* --- Größe und Platz --- */

export const FREE = 'frei';
/** Übliche Blätter ohne Lage; die ergibt sich aus der Zeichnung. */
export const ORIGINALS = ['A3P', 'A4P', 'A5P', 'A6L', 'Letter', 'HalfLetterL'] as const;
const sizeOf = (id: string): [number, number] => {
  const p = PAPERS.find((x) => x.id === id)!;
  return [Math.min(p.w, p.h), Math.max(p.w, p.h)];
};
/** Übliches Blatt in der gewünschten Lage, so auf der Matte, dass der Stift am weitesten reicht. */
export function sheetFor(id: string, tall: boolean): Paper {
  const [short, long] = sizeOf(id);
  const [w, h] = tall ? [short, long] : [long, short];
  const preset = PAPERS.find((p) => p.w === w && p.h === h)?.id ?? 'custom';
  return layPaper(placePaper(newPaper(preset, w, h), LOW));
}
export function originalOf(doc: Doc, l: Trace): string {
  const [short, long] = [Math.min(doc.paper.w, doc.paper.h), Math.max(doc.paper.w, doc.paper.h)];
  if (Math.abs(l.width * l.transform.scale - doc.paper.w) > 0.5) return FREE;
  return ORIGINALS.find((id) => sizeOf(id)[0] === short && sizeOf(id)[1] === long) ?? FREE;
}
/** Papier und Platz: eins zu eins auf ein Blatt in der Größe des Originals oder so groß, wie es auf das übliche passt. */
function fitted(l: Trace, photo: Photo, q: Quad, original: string): { paper: Paper; layer: Trace } {
  const { doc } = useEditor.getState();
  const aspect = quadAspect(q, photo.image.w, photo.image.h);
  const free = original === FREE;
  // Unter einem Foto der Platte liegt das Papier fest.
  const paper = onPlate(doc) ? doc.paper : sheetFor(free ? usualPaper() : original, aspect > 1);
  const a = free || onPlate(doc) ? roomFor(paper, margin(paper)) : { minX: 0, minY: 0, maxX: paper.w, maxY: paper.h };
  const width = free || onPlate(doc) ? Math.min(a.maxX - a.minX, (a.maxY - a.minY) / aspect) : paper.w;
  const corners = q.every((p, i) => p[0] === FULL_QUAD[i]![0] && p[1] === FULL_QUAD[i]![1]) ? null : q;
  return { paper, layer: { ...l, corners, width, transform: { x: (a.minX + a.maxX - width) / 2, y: (a.minY + a.maxY - width * aspect) / 2, scale: 1, rotation: 0 } } };
}
export function setSheet(l: Trace, photo: Photo, q: Quad, original: string): void {
  const { doc } = useEditor.getState();
  if (JSON.stringify(q) === JSON.stringify(l.corners ?? FULL_QUAD) && original === originalOf(doc, l)) return;
  const next = fitted(l, photo, q, original);
  // Steht noch mehr auf dem Blatt, bleibt alles, wo es ist.
  const alone = doc.layers.length === 1;
  edit({ de: 'Blatt ausgerichtet', en: 'Aligned the sheet' }, (d) => ({ ...d, ...(alone && { paper: next.paper }), layers: d.layers.map((x) => (x.id === l.id ? (alone ? next.layer : { ...l, corners: next.layer.corners }) : x)) }));
}

export const setParam = (l: Trace, key: string, value: ParamValue): void =>
  editLayer(l.id, { de: 'Linien eingestellt', en: 'Adjusted the lines' }, (x) => (isTrace(x) ? { ...x, params: { ...x.params, [key]: value } } : x), key);
export const setPen = (l: Trace, pen: Pen): void => editLayer(l.id, { de: 'Stift gewechselt', en: 'Changed pen' }, (x) => ({ ...x, pen }), 'stift');
