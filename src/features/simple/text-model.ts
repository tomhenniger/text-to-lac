import { useEffect, useMemo, useState } from 'react';
import { FIRST_FONT } from '../../app/page-text.ts';
import { addLayers, DEFAULT_PEN, newLayer } from '../../app/layers.ts';
import type { FontFace } from '../../engine/font/face.ts';
import { inverseTransformer } from '../../engine/geometry.ts';
import { newPaper } from '../../engine/papers.ts';
import { alignShift, type Cell, type Margins, paperMargins, sizeFor, writableArea } from '../../engine/place.ts';
import { layoutLayer } from '../../engine/plot/document.ts';
import { newTextLayer, variationFrom } from '../../engine/text/defaults.ts';
import type { TextLayout } from '../../engine/text/layout.ts';
import { textChars } from '../../engine/text/marks.ts';
import type { Doc, GeneratorLayer, ImageStyleLayer, Layer, LayerBase, Paper, Pen, Point, TextLayer, Variation } from '../../engine/types.ts';
import { edit, editLayer, useEditor } from '../../store/editor.ts';
import { loadFont } from '../../store/fonts.ts';
import { useLibrary } from '../../store/library.ts';
import { printerOffset } from '../../store/printers.ts';
import type { Box } from '../../ui/canvas/index.ts';
import type { Place } from '../../ui/texts.ts';

export type Text = LayerBase & TextLayer;
/** Erzeugtes: aus einem Generator oder einem Foto. */
export type Piece = LayerBase & (GeneratorLayer | ImageStyleLayer);
export const isPiece = (l: Layer): l is Piece => l.type === 'generator' || l.type === 'image';
export const isText = (l: Layer): l is Text => l.type === 'text';


const faces = new Map<string, FontFace>();
/** Schon geladene Schrift. Sofort greifbar, damit ein Klick aufs Blatt gleich schreiben kann. */
export const readyFace = (id: string): FontFace | undefined => faces.get(id);
export async function needFace(id: string): Promise<FontFace> {
  const face = (await loadFont(id)) ?? (await loadFont(FIRST_FONT))!;
  faces.set(id, face);
  return face;
}
export function useFace(id: string | undefined): FontFace | null {
  const version = useLibrary((s) => s.fonts.find((f) => f.id === id)?.updatedAt);
  const [face, setFace] = useState<{ id: string; face: FontFace } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void needFace(id).then((next) => live && setFace({ id, face: next }), () => undefined);
    return () => void (live = false);
  }, [id, version]);
  return face && face.id === id ? face.face : ((id && faces.get(id)) || null);
}

export function useLayout(layer: Text | undefined, face: FontFace | null): TextLayout | null {
  const paper = useEditor((s) => s.doc.paper);
  return useMemo(() => (layer && face ? layoutLayer(layer, face, paper) : null), [layer, face, paper]);
}

/** Der Text, um den es gerade geht: der gewählte, sonst der erste auf dem Blatt. */
export function useText(): Text | undefined {
  const layers = useEditor((s) => s.doc.layers);
  const selection = useEditor((s) => s.selection);
  const texts = layers.filter(isText);
  return texts.find((l) => selection.includes(l.id)) ?? texts[0];
}

export const changeLayer = (layer: Text, de: string, en: string, change: (l: Text) => Text, merge = ''): void => editLayer(layer.id, { de, en }, (l) => (isText(l) ? change(l) : l), merge);

const title = (text: string): string => text.trim().split('\n')[0]!.slice(0, 40);
/** Der Name folgt den ersten Wörtern, bis ihn jemand selbst vergibt. */
export const renamed = (l: Text, text: string): Text => (l.name === 'Text' || l.name === title(l.text) ? { ...l, name: title(text) || 'Text' } : l);

/** Legt einen fertig platzierten Text an oder nimmt den leeren, der noch auf Wörter wartet. */
export function placeText(content: TextLayer, transform: Text['transform'], empty: Text | undefined, pen: Pen = DEFAULT_PEN): void {
  if (empty) changeLayer(empty, 'Text verschoben', 'Moved text', (l) => ({ ...l, frame: undefined, ...content, transform }));
  else addLayers([newLayer(content, 'Text', transform, pen)], { de: 'Text angelegt', en: 'Added text' });
}

/* --- Schrift und Lebendigkeit --- */

const LIVELY: Variation = { rotation: 1.2, size: 0.03, baseline: 0.02, spacing: 0.02, drift: 0.004, wobble: 0.012, slant: 1 };
const own = (face: FontFace): Variation => (face.kind === 'outline' ? LIVELY : variationFrom(face.style, face.metrics.cap));
/** 1 = so lebendig, wie die Schrift gemessen ist. */
export const liveliness = (l: TextLayer, face: FontFace): number => l.variation.rotation / own(face).rotation;
export const vary = (face: FontFace, k: number): Variation => Object.fromEntries(Object.entries(own(face)).map(([key, v]) => [key, (v as number) * k])) as unknown as Variation;
/** Neue Schrift mit ihren eigenen Abständen und Verbindungen; Größe, Platz und Lebendigkeit bleiben. */
export function withFont(l: Text, from: FontFace | null, to: FontFace): Text {
  const { letterSpacing, wordSpacing, slant, connect } = newTextLayer('', to);
  return { ...l, fontId: to.id, letterSpacing, wordSpacing, slant, connect, variation: vary(to, from ? liveliness(l, from) : 1) };
}

/* --- Platz auf dem Blatt --- */

const evenly = (m: number): Margins => ({ left: m, top: m, right: m, bottom: m });
/** Beschreibbare Fläche mit überall gleichem Rand. */
export const roomFor = (paper: Paper, margin?: number): Box => writableArea(paper, printerOffset(), margin === undefined ? undefined : evenly(margin));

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

const H = { left: 'start', center: 'center', right: 'end' } as const;
const V = { top: 'start', middle: 'center', bottom: 'end' } as const;
const COLS = ['Left', 'Center', 'Right'] as const;
const ROWS = ['top', 'middle', 'bottom'] as const;
const SIDES = ['start', 'center', 'end'] as const;
export const cellOf = (p: Place): Cell => ({ h: SIDES[COLS.findIndex((c) => p.endsWith(c))]!, v: SIDES[ROWS.findIndex((r) => p.startsWith(r))]! });
const placeOf = ({ h, v }: Cell): Place => `${ROWS[SIDES.indexOf(v)]!}${COLS[SIDES.indexOf(h)]!}`;
const key = <T extends string>(map: Record<T, string>, value: string): T => (Object.keys(map) as T[]).find((k) => map[k] === value)!;

export function moveTo(l: Text, box: Box | null, paper: Paper, margin: number, place: Place): Text {
  const cell = cellOf(place);
  const align = key(H, cell.h);
  if (fillsPage(l, paper)) return { ...l, align, frame: { ...l.frame!, align: key(V, cell.v) } };
  if (!box) return l;
  const [dx, dy] = alignShift(box, roomFor(paper, margin), cell);
  return { ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy } };
}
/** In welchem der neun Felder der Text liegt; null, wenn in keinem genau. */
export function placeNow(l: Text, box: Box | null, paper: Paper, margin: number): Place | null {
  if (fillsPage(l, paper)) return placeOf({ h: H[l.align], v: V[l.frame!.align] });
  // Auf Linien sitzt die Zeile nur ungefähr am Rand.
  return box && placeIn(box, roomFor(paper, margin), l.onRuling ? paper.rulingSpacing / 2 : 0.6);
}
/** An welcher der neun Stellen etwas liegt; null, wenn es frei steht. Passt `wanted`, bleibt es dabei. */
export function placeIn(box: Box, area: Box, slack = 0.6, wanted: Place | null = null): Place | null {
  const at = (cell: Cell): boolean => {
    const [dx, dy] = alignShift(box, area, cell);
    return Math.abs(dx) < 0.6 && Math.abs(dy) < slack;
  };
  if (wanted && at(cellOf(wanted))) return wanted;
  // Was die ganze Breite füllt, liegt überall richtig; dann gilt es als mittig.
  for (const v of ['center', 'start', 'end'] as const)
    for (const h of ['center', 'start', 'end'] as const) if (at({ h, v })) return placeOf({ h, v });
  return null;
}

/** Anderes Papier: Texte, die das Blatt füllen, füllen auch das neue, in passender Größe. */
export function changePaper(id: string): void {
  edit({ de: 'Papier geändert', en: 'Changed paper' }, (d: Doc) => {
    const fresh = newPaper(id);
    const paper: Paper = { ...fresh, ruling: d.paper.ruling, rulingSpacing: d.paper.rulingSpacing };
    return { ...d, paper, layers: d.layers.map((l) => (isText(l) && fillsPage(l, d.paper) ? { ...onPage(l, roomFor(paper)), ...(Math.abs(l.size - sizeFor(d.paper)) < 0.05 && { size: sizeFor(paper) }) } : l)) };
  });
}
export const defaultMargin = (paper: Paper): number => Math.round(paperMargins(paper).left);

/* --- Schreibmarke --- */

/** Stelle in Zeichen → Stelle im Eingabefeld. */
export const utf16 = (text: string, index: number): number => textChars(text).slice(0, index).join('').length;

/** Wo die Schreibmarke vor Zeichen `index` steht: Lage der Grundlinie in den Maßen der Ebene. */
export function caretAt(l: Text, layout: TextLayout, index: number): Point {
  const chars = textChars(l.text);
  const before = layout.glyphs.findLast((g) => g.index < index);
  const from = before ? before.index + before.length : 0;
  const breaks = chars.slice(from, index).filter((c) => c === '\n').length;
  const line = (before?.line ?? 0) + breaks;
  const row = layout.lines[Math.min(line, layout.lines.length - 1)];
  if (before && !breaks) return [before.box.maxX + (index - from) * layout.size * 0.45, row?.baseline ?? layout.size];
  const last = layout.lines[layout.lines.length - 1];
  const w = l.width ?? 0;
  const start = l.align === 'center' ? w / 2 : l.align === 'right' ? w : 0;
  return [row && row.width > 0 ? row.x : start, row ? row.baseline : (last?.baseline ?? layout.size) + (line - Math.max(0, layout.lines.length - 1)) * layout.size * l.lineHeight];
}

/** Liegt die Stelle auf den geschriebenen Zeilen, mit einer Zeile Spielraum? */
export function onLines(l: Text, layout: TextLayout, point: Point): boolean {
  const [x, y] = inverseTransformer(l.transform)(point);
  const rows = layout.lines.filter((r) => r.width > 0);
  const { size } = layout;
  return rows.length > 0 && y > rows[0]!.baseline - 2 * size && y < rows.at(-1)!.baseline + size && x > Math.min(...rows.map((r) => r.x)) - size && x < Math.max(...rows.map((r) => r.x + r.width)) + size;
}

/** Zeichen unter einer Stelle auf dem Blatt; davor oder dahinter, je nach Hälfte. */
export function indexAt(l: Text, layout: TextLayout, point: Point): { caret: number; char: number } {
  const [x, y] = inverseTransformer(l.transform)(point);
  const line = layout.lines.reduce((best, row, i) => (Math.abs(row.baseline - layout.size / 2 - y) < Math.abs(layout.lines[best]!.baseline - layout.size / 2 - y) ? i : best), 0);
  const row = layout.glyphs.filter((g) => g.line === line);
  if (!row.length) return { caret: textChars(l.text).length, char: -1 };
  const near = row.reduce((a, b) => (Math.abs((b.box.minX + b.box.maxX) / 2 - x) < Math.abs((a.box.minX + a.box.maxX) / 2 - x) ? b : a));
  const after = x > (near.box.minX + near.box.maxX) / 2;
  return { caret: near.index + (after ? near.length : 0), char: near.index };
}
