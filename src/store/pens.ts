import { create } from 'zustand';
import { applyInk, type Ink, inkOf, penId, replacePen } from '../engine/pens.ts';
import type { Label, Layer, Pen } from '../engine/types.ts';
import { edit, useEditor } from './editor.ts';

/** Zwischenablage für „Stift kopieren“: Stift, Strichstärke, Zweitstrich und bei Text die Automatik. */
export const useInk = create<{ copied: Ink | null }>(() => ({ copied: null }));

const layer = (id: string): Layer | undefined => useEditor.getState().doc.layers.find((l) => l.id === id);

// Jede Übertragung ist ein Schritt im Verlauf; `label` steht dort und kommt aus dem Wörterbuch der Oberfläche.

export function copyInk(id: string): void {
  const l = layer(id);
  if (l) useInk.setState({ copied: inkOf(l) });
}
export function pasteInk(ids: readonly string[], label: Label): void {
  const { copied } = useInk.getState();
  if (copied) edit(label, (d) => applyInk(d, ids, copied));
}
/** Pipette: nimmt den Strich der Ebene `from`. `null` überträgt auf alle Ebenen. */
export function pickInk(from: string, to: readonly string[] | null, label: Label): void {
  const l = layer(from);
  if (l) edit(label, (d) => applyInk(d, to, inkOf(l)));
}
/** Setzt nur den Stift; Strichstärke und Zweitstrich bleiben. */
export const setPen = (ids: readonly string[] | null, pen: Pen, label: Label): void => edit(label, (d) => applyInk(d, ids, { pen }));
export const replaceEverywhere = (from: Pen, to: Pen, label: Label): void => edit(label, (d) => replacePen(d, from, to));

/** Legt einen eigenen Stift im Projekt ab. */
export const addPen = (pen: Pen, label: Label): void => edit(label, (d) => (d.pens?.some((p) => penId(p) === penId(pen)) ? d : { ...d, pens: [...(d.pens ?? []), pen] }));
export const dropPen = (pen: Pen, label: Label): void => edit(label, (d) => ({ ...d, pens: d.pens?.filter((p) => penId(p) !== penId(pen)) }));
