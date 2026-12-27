import { penId } from './pens.ts';
import type { Doc, Layer, Pen, SecondStroke, TextLayer } from './types.ts';

/** Alles, was sich von einer Ebene auf andere übertragen lässt. `auto` gibt es nur zwischen Texten, `dimPen` nur zwischen 3D-Modellen. */
export interface Ink {
  pen: Pen;
  lineWidth: number | undefined;
  second: SecondStroke | undefined;
  auto?: NonNullable<TextLayer['pens']>['auto'];
  /** Stift der Maße; `null`: derselbe wie für die Zeichnung. */
  dimPen?: Pen | null;
}
const isModel = (l: Layer): boolean => l.type === 'generator' && l.generator === 'model';
export const inkOf = (l: Layer): Ink => ({ pen: l.pen, lineWidth: l.lineWidth, second: l.second, ...(l.type === 'text' && { auto: l.pens?.auto ?? null }), ...(l.type === 'generator' && isModel(l) && { dimPen: l.dimPen ?? null }) });

function withInk(l: Layer, ink: Partial<Ink>): Layer {
  const { auto, dimPen, ...rest } = ink;
  const next = { ...l, ...rest };
  if (next.type === 'generator' && dimPen !== undefined && isModel(next)) return { ...next, dimPen: dimPen ?? undefined };
  return next.type === 'text' && auto !== undefined ? { ...next, pens: { marks: next.pens?.marks ?? [], auto } } : next;
}

/** Überträgt Stift und Strich auf Ebenen (`null` = alle). Markierte Textstellen und Maße behalten ihren Stift, Gesperrtes bleibt. */
export const applyInk = (doc: Doc, ids: readonly string[] | null, ink: Partial<Ink>): Doc =>
  mapLayers(doc, (l) => (ids === null || ids.includes(l.id) ? withInk(l, ink) : l));

const mapLayers = (doc: Doc, f: (l: Layer) => Layer): Doc => {
  const layers = doc.layers.map((l) => (l.locked ? l : f(l)));
  return layers.some((l, i) => l !== doc.layers[i]) ? { ...doc, layers } : doc;
};

/** Ersetzt einen Stift überall: Ebenen, Textstellen, Automatik, Maße, Zweitstriche und die eigenen Stifte des Projekts. */
export function replacePen(doc: Doc, from: Pen, to: Pen): Doc {
  const id = penId(from);
  const swap = (p: Pen): Pen => (penId(p) === id ? to : p);
  const swapAll = (list: Pen[]): Pen[] => (list.some((p) => penId(p) === id) ? list.map(swap) : list);
  const next = mapLayers(doc, (l) => {
    if (!layerPens(l).some((p) => penId(p) === id)) return l;
    const n = { ...l, pen: swap(l.pen), ...(l.second && { second: { ...l.second, pen: swap(l.second.pen) } }) };
    if (n.type === 'generator' && n.dimPen) return { ...n, dimPen: swap(n.dimPen) };
    if (n.type !== 'text' || !n.pens) return n;
    const { marks, auto } = n.pens;
    return { ...n, pens: { marks: marks.map((m) => ({ ...m, pen: swap(m.pen) })), auto: auto && { ...auto, pens: swapAll(auto.pens) } } };
  });
  const own = doc.pens && swapAll(doc.pens);
  return own === doc.pens ? next : { ...next, pens: own };
}

const layerPens = (l: Layer): Pen[] => [l.pen, ...(l.second ? [l.second.pen] : []), ...(l.type === 'generator' && l.dimPen ? [l.dimPen] : []), ...(l.type === 'text' && l.pens ? [...l.pens.marks.map((m) => m.pen), ...(l.pens.auto?.pens ?? [])] : [])];

/** Alle Stifte, die im Projekt vorkommen, ohne Doppelte. */
export const usedPens = (doc: Doc): Pen[] => [...new Map(doc.layers.flatMap(layerPens).map((p) => [penId(p), p])).values()];
