import { fillsPaper } from '../engine/plot/fill.ts';
import type { Doc, Label, Layer, LayerContent, Paper, Pen, Transform } from '../engine/types.ts';
import { edit, select, useEditor } from '../store/editor.ts';
import { newId } from '../store/ids.ts';
import type { Box } from '../ui/canvas/index.ts';
import { layerBox } from './scene.ts';

/** Was man mit Ebenen tut, einmal für Menüs, Tasten, Bereiche und Zwischenablage. Jede Funktion ist ein Schritt im Verlauf. */

export const DEFAULT_PEN: Pen = { color: '#23408f', width: 0.5 };
/** Wohin ein neues Stück kommt, wenn niemand eine Stelle nennt: mit Rand oben links. */
export const margin = (paper: Paper): number => Math.round(Math.min(paper.w, paper.h) * 0.1);

/** „Haus“ verschoben · 3 Ebenen verschoben */
export const namedLabel = (layers: readonly Layer[], de: string, en: string): Label =>
  layers.length === 1 ? { de: `„${layers[0]!.name}“ ${de}`, en: `${en} “${layers[0]!.name}”` } : { de: `${layers.length} Ebenen ${de}`, en: `${en} ${layers.length} layers` };
export const historyLabel = (ids: readonly string[], de: string, en: string): Label => namedLabel(useEditor.getState().doc.layers.filter((l) => ids.includes(l.id)), de, en);

export function newLayer(content: LayerContent, title: string, at?: Partial<Transform>, pen: Pen = DEFAULT_PEN): Layer {
  const m = margin(useEditor.getState().doc.paper);
  return { id: newId(), name: title.trim().slice(0, 100) || '–', visible: true, locked: false, transform: { x: m, y: m, scale: 1, rotation: 0, ...at }, pen, process: 'draw', ...content } as Layer;
}

/** Legt Ebenen über die oberste markierte und markiert sie. */
export function addLayers(layers: readonly Layer[], label: Label = namedLabel(layers, 'eingefügt', 'Inserted')): void {
  if (!layers.length) return;
  const { doc, selection } = useEditor.getState();
  const top = Math.max(-1, ...doc.layers.map((l, i) => (selection.includes(l.id) ? i : -1)));
  const at = top < 0 ? doc.layers.length : top + 1;
  edit(label, (d) => ({ ...d, layers: d.layers.toSpliced(at, 0, ...layers) }));
  select(layers.map((l) => l.id));
}

const free = (ids: readonly string[]): Layer[] => useEditor.getState().doc.layers.filter((l) => ids.includes(l.id) && !l.locked);

/** Lässt sich verschieben, drehen und skalieren. */
export const movable = (l: Layer): boolean => !l.locked && !fillsPaper(l);
const loose = (ids: readonly string[]): Layer[] => free(ids).filter(movable);

export function removeLayers(ids: readonly string[]): void {
  const gone = free(ids);
  if (gone.length) edit(namedLabel(gone, 'gelöscht', 'Deleted'), (d) => ({ ...d, layers: d.layers.filter((l) => !gone.includes(l)) }));
}
/** Kopien mit neuen Kennungen, leicht versetzt. */
export const copies = (layers: readonly Layer[], by = 5): Layer[] => layers.map((l) => ({ ...l, id: newId(), locked: false, transform: { ...l.transform, x: l.transform.x + by, y: l.transform.y + by } }));
export function duplicateLayers(ids: readonly string[]): void {
  const own = useEditor.getState().doc.layers.filter((l) => ids.includes(l.id));
  addLayers(copies(own), namedLabel(own, 'dupliziert', 'Duplicated'));
}

const patch = (ids: readonly string[], change: (l: Layer) => Layer) => (d: Doc): Doc => ({ ...d, layers: d.layers.map((l) => (ids.includes(l.id) ? change(l) : l)) });
export function setLocked(ids: readonly string[], locked: boolean): void {
  edit(historyLabel(ids, locked ? 'gesperrt' : 'entsperrt', locked ? 'Locked' : 'Unlocked'), patch(ids, (l) => ({ ...l, locked })));
}
export function setVisible(ids: readonly string[], visible: boolean): void {
  edit(historyLabel(ids, visible ? 'eingeblendet' : 'ausgeblendet', visible ? 'Showed' : 'Hid'), patch(ids, (l) => ({ ...l, visible })));
}
export function rename(id: string, title: string): void {
  const next = title.trim().slice(0, 100);
  const old = useEditor.getState().doc.layers.find((l) => l.id === id)?.name;
  if (next && next !== old) edit({ de: `In „${next}“ umbenannt`, en: `Renamed to “${next}”` }, patch([id], (l) => ({ ...l, name: next })));
}

/** Neue Reihenfolge, von unten nach oben. */
export function reorder(ids: readonly string[]): void {
  const label: Label = { de: 'Reihenfolge geändert', en: 'Changed order' };
  edit(label, (d) => ({ ...d, layers: ids.flatMap((id) => d.layers.find((l) => l.id === id) ?? []) }));
}
/** Schiebt die Markierten gemeinsam eine Stufe nach oben (`1`) oder unten (`-1`). */
export function raised(order: readonly string[], ids: readonly string[], by: 1 | -1): string[] {
  const next = by > 0 ? [...order].reverse() : [...order];
  for (let i = 1; i < next.length; i++) if (ids.includes(next[i]!) && !ids.includes(next[i - 1]!)) [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
  return by > 0 ? next.reverse() : next;
}

export type Edge = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
/** Um wie viel eine Ebene rücken muss, damit ihre Kante auf der des Ziels liegt. */
export function alignShift(box: Box, to: Box, edge: Edge): { dx: number; dy: number } {
  const x = { left: to.minX - box.minX, centerX: (to.minX + to.maxX - box.minX - box.maxX) / 2, right: to.maxX - box.maxX }[edge as 'left'];
  const y = { top: to.minY - box.minY, centerY: (to.minY + to.maxY - box.minY - box.maxY) / 2, bottom: to.maxY - box.maxY }[edge as 'top'];
  return { dx: x ?? 0, dy: y ?? 0 };
}
/** Richtet am Blatt aus oder, wenn mehrere markiert sind und `to` es will, an deren gemeinsamem Rahmen. */
export function align(ids: readonly string[], edge: Edge, to: 'sheet' | 'selection' = 'sheet'): void {
  const { paper } = useEditor.getState().doc;
  const boxes = new Map(loose(ids).flatMap((l) => (layerBox(l) ? [[l.id, layerBox(l)!] as const] : [])));
  if (!boxes.size) return;
  const all = [...boxes.values()];
  const target: Box =
    to === 'sheet' ? { minX: 0, minY: 0, maxX: paper.w, maxY: paper.h } : { minX: Math.min(...all.map((b) => b.minX)), minY: Math.min(...all.map((b) => b.minY)), maxX: Math.max(...all.map((b) => b.maxX)), maxY: Math.max(...all.map((b) => b.maxY)) };
  edit(historyLabel([...boxes.keys()], 'ausgerichtet', 'Aligned'), patch([...boxes.keys()], (l) => {
    const { dx, dy } = alignShift(boxes.get(l.id)!, target, edge);
    return { ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy } };
  }));
}
/** Dreht um die Mitte der Ebene, im Uhrzeigersinn. */
export function turn(ids: readonly string[], degrees: number): void {
  const boxes = new Map(loose(ids).map((l) => [l.id, layerBox(l)]));
  if (!boxes.size) return;
  const r = (degrees * Math.PI) / 180;
  edit(historyLabel([...boxes.keys()], 'gedreht', 'Rotated'), patch([...boxes.keys()], (l) => {
    const b = boxes.get(l.id);
    const c = b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : l.transform;
    const [dx, dy] = [l.transform.x - c.x, l.transform.y - c.y];
    return { ...l, transform: { ...l.transform, x: c.x + dx * Math.cos(r) - dy * Math.sin(r), y: c.y + dx * Math.sin(r) + dy * Math.cos(r), rotation: (l.transform.rotation + degrees) % 360 } };
  }));
}
