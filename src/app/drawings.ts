import { create } from 'zustand';
import type { LayerDrawing } from '../engine/plot/document.ts';
import { fillsPaper } from '../engine/plot/fill.ts';
import { layerSignature } from '../engine/plot/signature.ts';
import type { Doc, Label, Layer, Paper } from '../engine/types.ts';
import { holdStep, useEditor } from '../store/editor.ts';
import { useLibrary } from '../store/library.ts';
import { printerOffset, usePrinters } from '../store/printers.ts';
import { drawing } from '../workers/client.ts';
import { errorLabel } from './notify.ts';

/** Zeichnung einer Ebene und wie es um sie steht. Bis die neue da ist, bleibt die alte stehen. */
export interface Drawn {
  drawing: LayerDrawing | null;
  state: 'ready' | 'busy' | 'failed';
  /** 0..1, soweit bekannt. */
  progress: number | null;
  error: Label | null;
}
export const useDrawings = create<{ byLayer: ReadonlyMap<string, Drawn> }>(() => ({ byLayer: new Map() }));

const WAITING: Drawn = { drawing: null, state: 'busy', progress: null, error: null };
/** Rechnet ein überholter Auftrag schon so lange, wird er abgebrochen statt abgewartet. */
const PATIENCE = 1500;

interface Job {
  signature: string;
  started: number;
  stop: AbortController;
}
interface Known {
  layer: Layer;
  paper: Paper;
  fonts: string;
  signature: string;
  preview: boolean;
}
const known = new Map<string, Known>();
const jobs = new Map<string, Job>();

/** Fertige Zeichnungen, damit Widerrufen und Umschalten sofort wirken. Das Älteste geht zuerst. */
const cache = new Map<string, { drawing: LayerDrawing; size: number }>();
const CACHE_POINTS = 3e6;
let cached = 0;
const pointsOf = (d: LayerDrawing): number => d.groups.reduce((n, g) => n + g.strokes.reduce((k, s) => k + s.length, 0), 0);
/** Punkte des ganzen Blatts. Darüber geht dem Browser der Speicher aus, und die Seite stürzt mitsamt der Arbeit ab. */
const MAX_POINTS = 3e6;
const TOO_MUCH: Label = { de: 'Das Blatt hat zu viele Striche. Lösche Ebenen, die du nicht brauchst.', en: 'The sheet has too many strokes. Delete layers you do not need.' };
const fits = (id: string, d: LayerDrawing): boolean => {
  let sum = pointsOf(d);
  for (const [other, { drawing: o }] of useDrawings.getState().byLayer) if (other !== id && o) sum += pointsOf(o);
  return sum <= MAX_POINTS;
};
function remember(signature: string, d: LayerDrawing): void {
  if (cache.has(signature)) return;
  const size = signature.length / 10 + pointsOf(d);
  cache.set(signature, { drawing: d, size });
  cached += size;
  for (const [key, old] of cache) {
    if (cached <= CACHE_POINTS || cache.size <= 1) break;
    cache.delete(key);
    cached -= old.size;
  }
}

/** Fassung der eigenen Schrift; sie kann sich ändern, ohne dass die Ebene es merkt. */
const fontVersion = (l: Layer): string => {
  const id = l.type === 'text' || l.type === 'image' || l.type === 'generator' ? l.fontId : null;
  return id ? (useLibrary.getState().fonts.find((f) => f.id === id)?.updatedAt ?? '') : '';
};

const LOOSE = new Set(['id', 'name', 'visible', 'locked', 'transform', 'process', 'pen']);
/** Schneller Vergleich ohne den ganzen Inhalt zu durchlaufen: Beim Verschieben ist nur `transform` neu. */
function sameContent(a: Layer, b: Layer, pa: Paper, pb: Paper): boolean {
  if (a === b && pa === pb) return true;
  if (a.type !== b.type || (a.type === 'generator' && a.pen.width !== b.pen.width)) return false;
  if (fillsPaper(b) && pa !== pb) return false;
  // Strichstärke, Zweitstrich, Rahmen und „Abstand nach Stiftbreite“ rechnen mit Stift und Größe; ob es zählt, sagt die Signatur.
  const inked = b.lineWidth || b.second || (b.type === 'text' && b.frame) || ('params' in b && b.params.matchPen);
  if (inked && (a.pen.width !== b.pen.width || a.process !== b.process || a.transform.scale !== b.transform.scale || a.transform.rotation !== b.transform.rotation)) return false;
  if (a.type === 'text' && a.onRuling && (pa !== pb || a.transform !== b.transform)) return false;
  // Beide Seiten: Beim Widerrufen fehlt ein Schlüssel womöglich nur in der neuen Fassung.
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => LOOSE.has(k) || a[k as keyof Layer] === b[k as keyof Layer]);
}

const put = (id: string, change: Partial<Drawn>): void =>
  useDrawings.setState((s) => {
    const now = s.byLayer.get(id) ?? WAITING;
    return { byLayer: new Map(s.byLayer).set(id, { ...now, ...change }) };
  });

function request(id: string, k: Known): void {
  const hit = k.preview ? undefined : cache.get(k.signature);
  const job = jobs.get(id);
  if (hit) {
    // Noch einmal ans Ende: zuletzt gebraucht.
    cache.delete(k.signature);
    cache.set(k.signature, hit);
    jobs.delete(id);
    job?.stop.abort();
    put(id, { drawing: hit.drawing, state: 'ready', progress: null, error: null });
    return;
  }
  if (job && performance.now() - job.started > PATIENCE) job.stop.abort();
  const stop = new AbortController();
  const mine: Job = { signature: k.signature, started: performance.now(), stop };
  jobs.set(id, mine);
  put(id, { state: 'busy', progress: null, error: null });
  const latest = (): boolean => jobs.get(id) === mine;
  drawing.run('draw', { layer: k.layer, paper: k.paper, offset: printerOffset(), ...(k.preview && { preview: true }) }, { key: id, signal: stop.signal, onProgress: (progress) => latest() && put(id, { progress }) }).then(
    (d) => {
      if (!fits(id, d)) {
        if (!latest()) return;
        jobs.delete(id);
        put(id, { drawing: null, state: 'failed', progress: null, error: TOO_MUCH });
        return;
      }
      if (!k.preview && !d.unavailable) remember(k.signature, d);
      if (latest()) {
        jobs.delete(id);
        put(id, { drawing: d, state: 'ready', progress: null, error: null });
        // Ein überholtes Ergebnis zeigt beim Ziehen, wohin es geht, aber nur solange das richtige noch aussteht.
      } else if (jobs.has(id)) put(id, { drawing: d });
    },
    (e: unknown) => {
      if (!latest()) return;
      jobs.delete(id);
      if (e instanceof DOMException && e.name === 'AbortError') put(id, { state: 'ready', progress: null });
      else put(id, { state: 'failed', progress: null, error: errorLabel(e) });
    },
  );
}

/** Eine Hand liegt am Regler oder am Blatt. */
export const useGesturing = create<{ active: boolean }>(() => ({ active: false }));
export const gesturing = (): boolean => useGesturing.getState().active;

function follow(doc: Doc): void {
  const coarse = gesturing();
  const here = new Set(doc.layers.map((l) => l.id));
  const gone = [...known.keys()].filter((id) => !here.has(id));
  for (const id of gone) {
    known.delete(id);
    jobs.get(id)?.stop.abort();
    jobs.delete(id);
  }
  if (gone.length) useDrawings.setState((s) => ({ byLayer: new Map([...s.byLayer].filter(([id]) => here.has(id))) }));
  for (const layer of doc.layers) {
    const was = known.get(layer.id);
    const fonts = fontVersion(layer);
    if (was && !(was.preview && !coarse) && was.fonts === fonts && sameContent(was.layer, layer, was.paper, doc.paper)) {
      if (was.layer !== layer || was.paper !== doc.paper) known.set(layer.id, { ...was, layer, paper: doc.paper });
      continue;
    }
    const preview = coarse && layer.type === 'generator' && layer.assetId !== null;
    const next: Known = { layer, paper: doc.paper, fonts, preview, signature: layerSignature(layer, doc.paper, printerOffset()) + fonts };
    known.set(layer.id, next);
    if (was?.signature !== next.signature || was.preview !== preview) request(layer.id, next);
  }
}

/** Noch einmal versuchen, nach einem Fehler oder wenn eine fehlende Datei wieder da ist. */
export function redraw(id: string): void {
  const k = known.get(id);
  if (k) request(id, k);
}
/** Bricht die Rechnung ab; die alte Zeichnung bleibt. */
export const cancelDrawing = (id: string): void => jobs.get(id)?.stop.abort();

let holding = 0;
/** Eine Geste beginnt oder endet: Bis dahin bleibt alles ein Schritt, und große Modelle werden grob gezeichnet. */
export function gesture(active: boolean): void {
  holding = Math.max(0, holding + (active ? 1 : -1));
  const now = holding > 0;
  if (now === gesturing()) return;
  useGesturing.setState({ active: now });
  holdStep(now);
  if (!now) follow(useEditor.getState().doc);
}
/** Verbindet das Dokument mit dem Worker. */
export function watchDrawings(): () => void {
  follow(useEditor.getState().doc);
  const a = useEditor.subscribe((s, old) => s.doc !== old.doc && follow(s.doc));
  const b = useLibrary.subscribe((s, old) => s.fonts !== old.fonts && follow(useEditor.getState().doc));
  // Ein anderer Versatz verschiebt, was der Stift auf dem Papier erreicht.
  const c = usePrinters.subscribe(() => {
    for (const [id, k] of known) if (fillsPaper(k.layer)) known.delete(id);
    follow(useEditor.getState().doc);
  });
  return () => {
    a();
    b();
    c();
  };
}
