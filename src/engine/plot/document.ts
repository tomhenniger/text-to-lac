import type { FontFace } from '../font/face.ts';
import { generate, type GeneratorInput } from '../generators/index.ts';
import { bbox, mapStrokes, simplify, strokeLength, transformer } from '../geometry.ts';
import type { Rgba } from '../imaging/raster.ts';
import type { PlotGroup } from '../output/guard.ts';
import { itemStroke } from '../edit.ts';
import { svgStrokes } from '../svg/index.ts';
import { layoutText, type RulingContext } from '../text/layout.ts';
import { traceImage } from '../trace/auto.ts';
import { photoStrokes } from '../trace/styles.ts';
import type { Doc, Drawing, Layer, Paper, Point, StrokeGroup } from '../types.ts';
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
}

const EMPTY: LayerDrawing = { groups: [], w: 0, h: 0, missing: [], unavailable: null };

/** Linien des Papiers in den Koordinaten einer Ebene; nur sinnvoll, solange sie nicht gedreht ist. */
export function rulingFor(layer: Layer, paper: Paper): RulingContext | null {
  if (paper.ruling === 'none' || layer.transform.rotation % 360 !== 0) return null;
  return { spacing: paper.rulingSpacing / layer.transform.scale, offset: (paper.rulingTop - layer.transform.y) / layer.transform.scale };
}

/** Zeichnet eine Ebene in ihren eigenen Koordinaten (mm, ohne Lage, Drehung und Größe). */
export function drawLayer(layer: Layer, paper: Paper, src: Sources, onProgress?: (done: number) => void): LayerDrawing {
  switch (layer.type) {
    case 'text': {
      const face = src.font(layer.fontId);
      if (!face) return { ...EMPTY, unavailable: 'font' };
      const t = layoutText(layer, face, rulingFor(layer, paper));
      return { ...EMPTY, groups: one(t.strokes), w: t.w, h: t.h, missing: t.missing };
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
      return { ...EMPTY, ...photoStrokes(img, { ...layer, font }) };
    }
    case 'svg':
      return { ...EMPTY, ...svgStrokes(layer.source, layer.width, layer.params) };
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

const one = (strokes: StrokeGroup['strokes']): StrokeGroup[] => (strokes.length ? [{ name: '', color: null, strokes }] : []);

/** Alles, wovon die Zeichnung einer Ebene abhängt. Lage und Name gehören nicht dazu: Verschieben zeichnet nicht neu. */
export function layerSignature(layer: Layer, paper: Paper): string {
  const content = { ...layer, id: '', name: '', visible: true, locked: false, transform: null, process: null, pen: null };
  return JSON.stringify([content, layer.type === 'generator' ? layer.pen.width : 0, layer.type === 'text' && layer.onRuling ? rulingFor(layer, paper) : null]);
}

/** Größte Abweichung in mm je Auflösungsstufe (1 = grob, 5 = jeder Punkt), wie in v1. */
export const RESOLUTION_EPS = [0.3, 0.1, 0.03, 0.01, 0] as const;

/** Sichtbare Ebenen auf der Matte, von unten nach oben. */
export function placeLayers(doc: Doc, drawings: ReadonlyMap<string, Drawing>): PlotGroup[] {
  const eps = RESOLUTION_EPS[doc.resolution - 1]!;
  const out: PlotGroup[] = [];
  const onMat = transformer({ x: doc.paper.matX, y: doc.paper.matY, scale: 1, rotation: doc.paper.rotation });
  for (const layer of doc.layers) {
    const d = drawings.get(layer.id);
    if (!layer.visible || !d) continue;
    const move = transformer(layer.transform);
    const place = (p: Point): Point => onMat(move(p));
    for (const g of d.groups) {
      const strokes = mapStrokes(g.strokes, place).map((s) => simplify(s, eps)).filter((s) => s.length > 1 && strokeLength(s) > 0);
      if (strokes.length) out.push({ layerId: layer.id, name: [layer.name, g.name].filter(Boolean).join(' · '), color: g.color ?? layer.pen.color, penWidth: layer.pen.width, process: layer.process, strokes });
    }
  }
  return out;
}

/** Ordnet die Striche jeder Gruppe zu kurzen Leerwegen. Die Reihenfolge der Ebenen bleibt. */
export function planRoute(groups: readonly PlotGroup[]): PlotGroup[] {
  let at: Point = [0, 0];
  return groups.map((g) => {
    const strokes = chain(orderStrokes(g.strokes, at));
    const last = strokes[strokes.length - 1];
    if (last) at = last[last.length - 1]!;
    return { ...g, strokes };
  });
}
