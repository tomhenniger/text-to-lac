import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { useGesturing } from '../../app/drawings.ts';
import { addLayers, newLayer } from '../../app/layers.ts';
import { centered, gridSize } from '../../app/model-layout.ts';
import { errorLabel } from '../../app/notify.ts';
import { GENERATORS_VIEW, go, showSheet, useRoute } from '../../app/route.ts';
import { summarize, type Summary } from '../../app/summarize.ts';
import { generator, startValues } from '../../engine/generators/index.ts';
import { formatViews, parseViews } from '../../engine/generators/model.ts';
import { newDoc } from '../../engine/papers.ts';
import { defaults, type Param, type ParamValues } from '../../engine/params.ts';
import type { LayerDrawing } from '../../engine/plot/document.ts';
import { photoStyle } from '../../engine/trace/styles.ts';
import type { GeneratorLayer, ImageStyleLayer, Label, Layer, Paper, Pen } from '../../engine/types.ts';
import { editLayer, openDoc, useEditor, usualPaper } from '../../store/editor.ts';
import { newId } from '../../store/ids.ts';
import { addAudio, addImage, addMesh } from '../../store/imports.ts';
import { printerOffset } from '../../store/printers.ts';
import { settings } from '../../store/settings.ts';
import { drawing as engine } from '../../workers/client.ts';
import { type Tile, tileOf } from './catalog.ts';
import { isPiece, type Piece, roomFor } from './text-model.ts';
import { sheetFor } from './trace-model.ts';

/** Was gerade eingestellt wird. Erst „Auf das Blatt legen“ macht daraus eine Ebene. */

export type Content = GeneratorLayer | ImageStyleLayer;

export interface Draft {
  content: Content;
  pen: Pen;
  /** Name der Datei, aus der es entsteht. */
  file: string;
}
/** Spielart einer Kachel: Drehfolge statt einer Ansicht, Spotify statt QR. */
export type Form = '' | 'blatt' | 'folge' | 'spotify';
/** Wer eine Ebene ändert, verstellt damit nicht den Entwurf für die nächste neue. */
const EDIT = '@';
const keyOf = (tile: string, form: Form, layer = useRoute.getState().params.ebene): string => `${layer ? EDIT : ''}${tile}${form && `-${form}`}`;

const useDrafts = create<Readonly<Record<string, Draft>>>(() => ({}));

/* --- Wohin damit --- */

export interface Target {
  paper: Paper;
  /** Kommt zu dem dazu, was schon auf dem Blatt ist. */
  add: boolean;
  /** Diese Ebene wird geändert. */
  layer: Piece | undefined;
}
/** Vom Start aus beginnt ein neues Projekt, vom Blatt aus kommt etwas dazu. */
export function useTarget(tile: string | undefined, form: Form): Target {
  const doc = useEditor((s) => s.doc);
  const { dazu, ebene } = useRoute((s) => s.params);
  const wide = tile === 'model' || (tile === 'fxplot' || tile === 'wave');
  const fresh = useMemo(() => sheetFor(usualPaper(), !wide), [wide]);
  const layer = ebene ? doc.layers.filter(isPiece).find((l) => l.id === ebene) : undefined;
  const own = layer && tileForContent(layer) === tile && formOf(layer) === form ? layer : undefined;
  const add = Boolean(dazu) || layer !== undefined;
  return { paper: add ? doc.paper : fresh, add, layer: own };
}

function tileForContent(c: Content): string {
  if (c.type === 'image' || c.generator === 'tsp') return 'punkte';
  return c.generator === 'spotify' ? 'qr' : c.generator;
}
function formOf(c: Content): Form {
  if (c.type === 'image') return '';
  if (c.generator === 'spotify') return 'spotify';
  if (c.generator !== 'model') return '';
  return c.params.layout === 'technical' ? 'blatt' : c.params.layout === 'grid' ? 'folge' : '';
}

/* --- Neue Entwürfe --- */

const NARROW = 0.3;
/** Maße, die ein Blatt sprengen könnten, höchstens so groß wie der Platz darauf. */
export function fit(params: ParamValues, paper: Paper): ParamValues {
  const a = roomFor(paper);
  const [w, h] = [Math.floor(a.maxX - a.minX), Math.floor(a.maxY - a.minY)];
  const tall = 'height' in params && 'size' in params;
  const most: Record<string, number> = { w, h, width: w, height: h, size: tall || 'formula' in params || 'style' in params || 'link' in params ? w : Math.min(w, h) };
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'number' && most[k] !== undefined ? Math.min(v, most[k]) : v]));
}

export function generated(id: string, assetId: string | null, paper: Paper, over: ParamValues = {}): GeneratorLayer {
  return { type: 'generator', generator: id, params: fit(startValues(generator(id), settings.getState().writingLang, over), paper), assetId };
}
export const SINGLE_LINE = 'tsp';
export function photo(style: string, imageId: string, paper: Paper): Content {
  const a = roomFor(paper);
  if (style === SINGLE_LINE) return generated('tsp', imageId, paper, { points: 4000 });
  // Feiner als der Stift dicht nebeneinander bleibt offen: So wirkt es gezeichnet statt ausgemalt.
  const params = defaults(photoStyle(style).params);
  return { type: 'image', imageId, width: Math.floor(Math.min(a.maxX - a.minX, a.maxY - a.minY)), style, params: { ...params, ...('matchPen' in params && { matchPen: false }) }, palette: [], fontId: null };
}

export const STEP = { count: 6, step: 40, tilt: 24, start: -50, captions: true };
export type Turn = typeof STEP;
/** Die Drehfolge steht als eigene Ansichten in den Werten: So behält jede ihren Winkel als Beschriftung. */
export function turnParams({ count, step, tilt, start, captions }: Turn): ParamValues {
  const word = { de: 'Grad', en: 'degrees' }[settings.getState().writingLang];
  const half = (v: number): number => ((((v + 180) % 360) + 360) % 360) - 180;
  const views = Array.from({ length: count }, (_, i) => start + i * step).map((yaw) => ({ yaw: half(yaw), pitch: tilt, shading: null, caption: captions ? `${(half(yaw) + 360) % 360} ${word}` : '' }));
  return { views: formatViews(views), count, columns: count <= 3 ? count : count === 4 ? 2 : count <= 6 ? 3 : count <= 8 ? 4 : count === 9 ? 3 : count === 10 ? 5 : 4, pitch: tilt, yaw: half(start), turn: Math.min(360, step * (count - 1)) };
}
export function turnOf(params: ParamValues): Turn {
  const views = parseViews(String(params.views));
  const [a, b] = views;
  if (!a) return STEP;
  return { count: views.length, step: b ? (((b.yaw - a.yaw) % 360) + 360) % 360 : STEP.step, tilt: a.pitch, start: a.yaw, captions: a.caption !== '' };
}

const stem = (file: string): string => file.replace(/\.[^.]+$/, '');
function modelParams(form: Form, paper: Paper, file: string): ParamValues {
  if (form === 'folge') return { layout: 'grid', ...gridSize(paper), gap: 12, shading: 'surface', shadow: false, hidden: 'visible', outlineWeight: 1, density: 0.8, ...turnParams(STEP) };
  if (form === 'blatt') {
    const { writingLang } = settings.getState();
    const date = new Date().toLocaleDateString(writingLang === 'de' ? 'de-DE' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' });
    return { layout: 'technical', hidden: 'dashed', shading: 'none', shadow: false, outlineWeight: 2, crease: 25, method: paper.preset.startsWith('A') ? 'first' : 'third', title: stem(file).slice(0, 60), date };
  }
  return { layout: 'single', size: Math.min(280, Math.round(Math.min(paper.w, paper.h) * 0.88)), shading: 'surface', density: 1, shadow: true, hidden: 'visible' };
}

/** Frischer Entwurf einer Kachel. Ohne nötige Datei gibt es keinen. */
function fresh(tile: Tile, form: Form, paper: Paper, assetId: string | null, file: string): Draft | null {
  const pen: Pen = { color: tile.ink, width: tile.id === 'paper' ? 0.5 : NARROW };
  if (tile.id === 'letter') return null;
  if (tile.id === 'punkte') return assetId ? { content: photo('stipple', assetId, paper), pen, file } : null;
  if (tile.id === 'model') return assetId ? { content: generated('model', assetId, { ...paper, w: 999, h: 999 }, modelParams(form, paper, file)), pen, file } : null;
  const id = form || tile.id;
  if (generator(id).needs && !assetId) return null;
  return { content: generated(id, assetId, paper, form ? {} : tile.start), pen, file };
}

export const assetOf = (c: Content): string | null => (c.type === 'image' ? c.imageId : c.assetId);
/** Der Entwurf einer Kachel; Kacheln ohne Datei haben immer einen. */
export function useDraft(tile: Tile, form: Form, target: Target): Draft | null {
  const editing = useRoute((s) => s.params.ebene);
  const kept = useDrafts((s) => s[keyOf(tile.id, form, editing)]);
  const twin = useDrafts((s) => s[keyOf(tile.id, '', editing)]);
  const { layer, paper } = target;
  const file = useRoute((s) => s.params.datei);
  const made = useMemo(() => {
    if (layer) return { content: contentOf(layer), pen: layer.pen, file: layer.name };
    const known = tile.id === 'model' && twin ? { id: assetOf(twin.content), name: twin.file } : { id: file ?? null, name: '' };
    return fresh(tile, form, paper, known.id, known.name);
  }, [layer, tile, form, paper, twin, file]);
  return kept ?? made;
}
function contentOf(l: Piece): Content {
  if (l.type === 'image') return { type: 'image', imageId: l.imageId, width: l.width, style: l.style, params: l.params, palette: l.palette, fontId: l.fontId };
  return { type: 'generator', generator: l.generator, params: l.params, assetId: l.assetId };
}
export const setDraft = (tile: string, form: Form, draft: Draft): void => useDrafts.setState({ [keyOf(tile, form)]: draft });
const dropDrafts = (): void => useDrafts.setState({}, true);
/** Eine Änderung, die niemand übernommen hat, ist beim nächsten Mal vergessen. */
export const dropEdits = (): void => useDrafts.setState((s) => Object.fromEntries(Object.entries(s).filter(([key]) => !key.startsWith(EDIT))), true);
export const changeParams = (tile: string, form: Form, draft: Draft, values: ParamValues): void =>
  setDraft(tile, form, { ...draft, content: { ...draft.content, params: { ...draft.content.params, ...values } } });

export const paramsOf = (c: Content): readonly Param[] => (c.type === 'image' ? photoStyle(c.style).params : generator(c.generator).params);

/* --- Dateien hinein --- */

export const FILES: Readonly<Record<string, readonly string[]>> = {
  model: ['stl', 'obj', '3mf'],
  punkte: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif'],
  wave: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'],
};
/** Was gerade hereinkommt. Steht außerhalb der Ansicht, weil Dateien auch per Ziehen kommen. */
export const useReading = create<{ tile: string | null; error: { tile: string; label: Label } | null }>(() => ({ tile: null, error: null }));
let turnstile = 0;
export function stopReading(): void {
  turnstile++;
  useReading.setState({ tile: null, error: null });
}
export async function takeFile(tile: Tile, file: File, paper: Paper): Promise<void> {
  const mine = ++turnstile;
  useReading.setState({ tile: tile.id, error: null });
  try {
    const id = await (tile.id === 'model' ? addMesh : tile.id === 'wave' ? addAudio : addImage)(file);
    if (mine !== turnstile) return;
    // Ein anderes Modell gilt für alle drei Zeichenarten.
    const kept = Object.entries(useDrafts.getState()).filter(([key]) => !key.startsWith(keyOf(tile.id, '')));
    useDrafts.setState({ ...Object.fromEntries(kept), [keyOf(tile.id, '')]: fresh(tile, '', paper, id, file.name)! }, true);
    useReading.setState({ tile: null, error: null });
    const { params } = useRoute.getState();
    const { form = '', ...rest } = params;
    if (tile.id === 'model') go(GENERATORS_VIEW, { ...rest, ...(form && { form }), art: 'model', datei: id }, Boolean(params.datei));
  } catch (e) {
    if (mine === turnstile) useReading.setState({ tile: null, error: { tile: tile.id, label: errorLabel(e) } });
  }
}
/** Datei von außen: öffnet die passende Kachel und liest sie ein. */
export async function bring(id: string, file: File): Promise<void> {
  const { params, view } = useRoute.getState();
  if (view !== GENERATORS_VIEW || params.art !== id) go(GENERATORS_VIEW, { ...(view === GENERATORS_VIEW && params.dazu && { dazu: params.dazu }), art: id });
  const paper = useRoute.getState().params.dazu ? useEditor.getState().doc.paper : sheetFor(usualPaper(), id === 'punkte');
  await takeFile(tileOf(id)!, file, paper);
}

/* --- Zeichnen --- */

export interface Shown {
  drawing: LayerDrawing | null;
  busy: boolean;
  progress: number | null;
  error: Label | null;
  /** Von Hand abgebrochen. */
  stopped: boolean;
}
interface Result {
  layer: Layer | null;
  coarse: boolean;
  drawing: LayerDrawing | null;
  progress: number | null;
  error: Label | null;
  stopped: boolean;
}
const EMPTY: Result = { layer: null, coarse: false, drawing: null, progress: null, error: null, stopped: false };
const PATIENCE = 1500;
/** Zeichnung des Entwurfs. Bis die neue da ist, bleibt die alte stehen; beim Drehen kommt sie grob. */
export function useDrawn(draft: Draft | null, paper: Paper): Shown & { cancel: () => void; retry: () => void; summary: Summary | null } {
  const [r, setR] = useState<Result>(EMPTY);
  const [round, setRound] = useState(0);
  const coarse = useGesturing((s) => s.active) && draft?.content.type === 'generator' && draft.content.generator === 'model';
  const layer = useMemo(() => (draft ? ({ id: 'entwurf', name: 'entwurf', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: draft.pen, process: 'draw', ...draft.content } as Layer) : null), [draft]);
  const job = useRef<{ stop: AbortController; started: number } | null>(null);
  useEffect(() => {
    if (!layer) return;
    const old = job.current;
    if (old && performance.now() - old.started > PATIENCE) old.stop.abort();
    const mine = { stop: new AbortController(), started: performance.now() };
    job.current = mine;
    const latest = (): boolean => job.current === mine;
    engine.run('draw', { layer, paper, offset: printerOffset(), ...(coarse && { preview: true }) }, { key: 'entwurf', signal: mine.stop.signal, onProgress: (progress) => latest() && setR((s) => ({ ...s, progress })) }).then(
      (drawing) => {
        const last = latest();
        if (last) job.current = null;
        // Auch ein überholtes Bild zeigt beim Ziehen, wohin es geht.
        setR((s) => (last ? { layer, coarse, drawing, progress: null, error: null, stopped: false } : { ...s, drawing }));
      },
      (e: unknown) => {
        if (!latest()) return;
        job.current = null;
        const stopped = e instanceof DOMException && e.name === 'AbortError';
        setR((s) => ({ ...s, layer, coarse, progress: null, stopped, error: stopped ? null : errorLabel(e) }));
      },
    );
  }, [layer, paper, coarse, round]);
  useEffect(
    () => () => {
      const last = job.current;
      job.current = null;
      last?.stop.abort();
    },
    [],
  );
  const busy = layer !== null && (r.layer !== layer || r.coarse !== coarse);
  const drawing = layer ? r.drawing : null;
  const summary = useMemo(() => {
    if (!layer || busy || !drawing?.groups.length) return null;
    const doc = { ...newDoc('entwurf', '', paper), layers: [layer] };
    return summarize(doc, new Map([[layer.id, { drawing, state: 'ready' as const, progress: null, error: null }]]));
  }, [layer, busy, drawing, paper]);
  return { drawing, busy, progress: busy ? r.progress : null, error: busy ? null : r.error, stopped: !busy && r.stopped, summary, cancel: () => job.current?.stop.abort(), retry: () => (setR((s) => ({ ...s, layer: null })), setRound(round + 1)) };
}

/* --- Aufs Blatt --- */

/** Mitte der Fläche, die der Stift erreicht; was das Blatt füllt, liegt in dessen Mitte. */
export function placeOn(paper: Paper, w: number, h: number): { x: number; y: number } {
  const a = roomFor(paper);
  const inside = w <= a.maxX - a.minX + 0.5 && h <= a.maxY - a.minY + 0.5;
  return inside ? { x: (a.minX + a.maxX - w) / 2, y: (a.minY + a.maxY - h) / 2 } : { x: (paper.w - w) / 2, y: (paper.h - h) / 2 };
}
/** Größe einer einzelnen Ansicht, falls aus dem Ansichtenblatt später eine wird. */
const SINGLE = 120;
export async function lay(draft: Draft, drawn: LayerDrawing, title: string, { paper, add, layer }: Target): Promise<void> {
  if (layer) {
    editLayer(layer.id, { de: `„${layer.name}“ geändert`, en: `Changed “${layer.name}”` }, ({ id, name, visible, locked, transform, process }) => ({ id, name, visible, locked, transform, process, pen: draft.pen, ...draft.content }));
    dropDrafts();
    showSheet();
    return;
  }
  if (!add) await openDoc(newDoc(newId(), title, paper));
  addLayers([newLayer(draft.content, title, drawn.place ? centered(paper, SINGLE, SINGLE) : placeOn(paper, drawn.w, drawn.h), draft.pen)]);
  if (!add) useEditor.setState({ past: [] });
  dropDrafts();
  showSheet();
}
