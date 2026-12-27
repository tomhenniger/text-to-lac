import type { FontFace } from '../font/face.ts';
import { generate, type GeneratorInput } from '../generators/index.ts';
import { bbox, mapStrokes, simplify, strokeLength, transformer } from '../geometry.ts';
import type { Rgba } from '../imaging/raster.ts';
import { type PlotGroup, sortByPen } from '../output/guard.ts';
import { outlineOf, outsideOf, thickenStrokes } from '../bold.ts';
import { penTitle } from '../pens.ts';
import { itemStroke } from '../edit.ts';
import { svgStrokes } from '../svg/index.ts';
import { layoutText, type RulingContext, type TextLayout } from '../text/layout.ts';
import { traceImage } from '../trace/auto.ts';
import { photoStrokes } from '../trace/styles.ts';
import type { Doc, Drawing, Layer, LayerBase, Paper, Pen, Point, StrokeGroup, TextLayer } from '../types.ts';
import { chain, orderStrokes } from './order.ts';

/** Was Ebenen außer sich selbst brauchen. Fehlt etwas, bleibt die Ebene leer. */
export interface Sources {
  font(id: string): FontFace | undefined;
  image(id: string): Rgba | undefined;
  /** Datei eines Generators (STL, Audio, Bild, Spotify-Code). */
  asset(id: string): GeneratorInput | undefined;
  /** Schnell und grob, solange am Modell gedreht wird. */
  preview?: boolean;
}

export interface LayerDrawing extends Drawing {
  /** Zeichen, die der Schrift fehlen. */
  missing: string[];
  /** Quelle ist nicht (mehr) da. */
  unavailable: 'font' | 'image' | 'asset' | null;
  /** Bei Text mit Rahmen: gesetzte Größe, ob etwas übersteht, und wie viele Zeichen keinen Platz haben. */
  frame?: Pick<TextLayout, 'size' | 'overflow' | 'cut'>;
}

const EMPTY: LayerDrawing = { groups: [], w: 0, h: 0, missing: [], unavailable: null };

/** Breite, die Strich, Kontur und Schatten einer Textebene höchstens belegen, in den Maßen der Ebene. */
export function inkWidth(l: LayerBase & TextLayer): number {
  const pens = [l.pen, ...(l.pens?.marks.map((m) => m.pen) ?? []), ...(l.pens?.auto?.pens ?? [])];
  const line = Math.max(l.lineWidth ?? 0, ...pens.map((p) => p.width));
  const s = l.second;
  const around = !s ? 0 : s.kind === 'outline' ? 2 * (s.distance + s.pen.width) : 2 * Math.max(Math.abs(s.dx), Math.abs(s.dy)) + Math.max(0, s.pen.width - line);
  return (line + around) / l.transform.scale;
}
/** Satz einer Textebene, wie er gezeichnet wird, zum Antippen und Markieren. */
export const layoutLayer = (l: LayerBase & TextLayer, face: FontFace, paper: Paper): TextLayout => layoutText(l, face, rulingFor(l, paper), l.frame ? inkWidth(l) : 0);

/** Linien des Papiers in den Koordinaten einer Ebene; nur sinnvoll, solange sie nicht gedreht ist. */
export function rulingFor(layer: LayerBase, paper: Paper): RulingContext | null {
  if (paper.ruling === 'none' || layer.transform.rotation % 360 !== 0) return null;
  return { spacing: paper.rulingSpacing / layer.transform.scale, offset: (paper.rulingTop - layer.transform.y) / layer.transform.scale };
}

/** Zeichnet eine Ebene in ihren eigenen Koordinaten (mm, ohne Lage, Drehung und Größe). */
export const drawLayer = (layer: Layer, paper: Paper, src: Sources, onProgress?: (done: number) => void): LayerDrawing => withInk(drawContent(layer, paper, src, onProgress), layer);

function drawContent(layer: Layer, paper: Paper, src: Sources, onProgress?: (done: number) => void): LayerDrawing {
  const penWidth = layer.pen.width / layer.transform.scale;
  switch (layer.type) {
    case 'text': {
      const face = src.font(layer.fontId);
      if (!face) return { ...EMPTY, unavailable: 'font' };
      const t = layoutLayer(layer, face, paper);
      const groups = t.groups.map(({ pen, strokes }): StrokeGroup => ({ name: '', color: null, ...(pen && { pen }), strokes }));
      return { ...EMPTY, groups, w: t.w, h: t.h, missing: t.missing, ...(layer.frame && { frame: { size: t.size, overflow: t.overflow, cut: t.cut } }) };
    }
    case 'trace': {
      const img = src.image(layer.imageId);
      return img ? { ...EMPTY, ...traceImage(img, layer, onProgress) } : { ...EMPTY, unavailable: 'image' };
    }
    case 'image': {
      const img = src.image(layer.imageId);
      if (!img) return { ...EMPTY, unavailable: 'image' };
      const font = layer.fontId ? (src.font(layer.fontId) ?? null) : null;
      if (layer.style === 'ascii' && !font) return { ...EMPTY, unavailable: 'font' };
      return { ...EMPTY, ...photoStrokes(img, { ...layer, font, penWidth }) };
    }
    case 'svg':
      return { ...EMPTY, ...svgStrokes(layer.source, layer.width, layer.params, penWidth) };
    case 'generator': {
      const input = layer.assetId ? src.asset(layer.assetId) : undefined;
      if (layer.assetId && !input) return { ...EMPTY, unavailable: 'asset' };
      return { ...EMPTY, ...generate(layer.generator, layer.params, { penWidth: layer.pen.width, input: input ?? null, quality: src.preview ? 'preview' : 'full' }, onProgress) };
    }
    case 'path': {
      const groups = new Map<string | null, StrokeGroup>();
      for (const item of layer.paths) {
        const g = groups.get(item.color) ?? { name: '', color: item.color, strokes: [] };
        g.strokes.push(itemStroke(item));
        groups.set(item.color, g);
      }
      const list = [...groups.values()];
      const b = bbox(list.flatMap((g) => g.strokes));
      return { ...EMPTY, groups: list, w: b?.maxX ?? 0, h: b?.maxY ?? 0 };
    }
  }
}

/**
 * Strichstärke und Zweitstrich. Beides sind Maße auf dem Papier, die Zeichnung liegt noch in den Maßen der Ebene;
 * Größe und Drehung der Ebene werden deshalb zurückgerechnet.
 */
function withInk(d: LayerDrawing, layer: Layer): LayerDrawing {
  const { lineWidth, second, process } = layer;
  if (process !== 'draw' || (!lineWidth && !second) || !d.groups.length) return d;
  const k = 1 / layer.transform.scale;
  const width = (g: StrokeGroup): number => Math.max(lineWidth ?? 0, (g.pen ?? layer.pen).width) * k;
  const groups = lineWidth ? d.groups.map((g) => ({ ...g, strokes: thickenStrokes(g.strokes, width(g), (g.pen ?? layer.pen).width * k) })) : d.groups;
  if (!second) return { ...d, groups };
  const own = second.pen.width * k;
  const all = d.groups.flatMap((g) => g.strokes);
  const widest = Math.max(...d.groups.map(width));
  const a = (-layer.transform.rotation * Math.PI) / 180;
  const [c, s] = [Math.cos(a) * k, Math.sin(a) * k];
  const [dx, dy] = [second.dx * c - second.dy * s, second.dx * s + second.dy * c];
  const strokes =
    second.kind === 'outline'
      ? outlineOf(all, widest + 2 * second.distance * k + own, own * 4)
      : // Unter dem Hauptstrich bleibt der Schatten weg, sonst mischen sich die Tinten.
        outsideOf(thickenStrokes(mapStrokes(all, ([x, y]) => [x + dx, y + dy]), widest, own), all, widest + own * 0.6, own);
  return { ...d, groups: strokes.length ? [{ name: '', color: null, pen: second.pen, strokes }, ...groups] : groups };
}

/** Alles, wovon die Zeichnung einer Ebene abhängt. Lage und Name gehören nicht dazu: Verschieben zeichnet nicht neu. */
export function layerSignature(layer: Layer, paper: Paper): string {
  const { scale, rotation } = layer.transform;
  const content = { ...layer, id: '', name: '', visible: true, locked: false, transform: null, process: null, pen: null };
  const inked = layer.lineWidth || layer.second ? [layer.process === 'draw', layer.pen.width, scale, layer.second?.kind === 'shadow' ? rotation : 0] : null;
  const sized = (layer.type === 'text' && layer.frame) || ('params' in layer && layer.params.matchPen) ? [layer.pen.width, scale] : null;
  return JSON.stringify([content, inked, sized, layer.type === 'generator' ? layer.pen.width : 0, layer.type === 'text' && layer.onRuling ? rulingFor(layer, paper) : null]);
}

/** Größte Abweichung in mm je Auflösungsstufe (1 = grob, 5 = jeder Punkt), wie in v1. */
export const RESOLUTION_EPS = [0.3, 0.1, 0.03, 0.01, 0] as const;

/** Sichtbare Ebenen auf der Matte, von unten nach oben. */
export function placeLayers(doc: Doc, drawings: ReadonlyMap<string, Drawing>): PlotGroup[] {
  const eps = RESOLUTION_EPS[doc.resolution - 1]!;
  const out: PlotGroup[] = [];
  for (const layer of doc.layers) {
    const d = drawings.get(layer.id);
    if (!layer.visible || !d) continue;
    const move = transformer(layer.transform);
    const place = (p: Point): Point => {
      const [x, y] = move(p);
      return [x + doc.paper.matX, y + doc.paper.matY];
    };
    // Nebeneinanderliegende Züge dürfen beim Vereinfachen nicht auseinanderlaufen.
    const fine = layer.lineWidth || layer.second ? 0.05 : Infinity;
    for (const g of d.groups) {
      const pen: Pen = g.pen ?? (g.color === null ? layer.pen : { ...layer.pen, color: g.color, name: undefined });
      const strokes = mapStrokes(g.strokes, place).map((s) => simplify(s, Math.min(eps, pen.width * fine))).filter((s) => s.length > 1 && strokeLength(s) > 0);
      if (strokes.length) out.push({ layerId: layer.id, name: [layer.name, g.name || (g.pen ? penTitle(pen) : '')].filter(Boolean).join(' · '), color: pen.color, penWidth: pen.width, pen, process: layer.process, strokes });
    }
  }
  return out;
}

/** Ordnet nach Stift und die Striche jeder Gruppe zu kurzen Leerwegen. Je Stift bleibt die Reihenfolge der Ebenen. */
export function planRoute(groups: readonly PlotGroup[]): PlotGroup[] {
  let at: Point = [0, 0];
  return sortByPen(groups).map((g) => {
    const strokes = chain(orderStrokes(g.strokes, at));
    const last = strokes[strokes.length - 1];
    if (last) at = last[last.length - 1]!;
    return { ...g, strokes };
  });
}
