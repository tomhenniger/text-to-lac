import type { Offset } from '../output/guard.ts';
import type { RulingContext } from '../text/layout.ts';
import type { Layer, LayerBase, Paper } from '../types.ts';
import { fillsPaper, onPaper, paperRoom } from './fill.ts';

// Eigene Datei, damit die Oberfläche vergleichen kann, ohne alle Generatoren zu laden.

/** Linien des Papiers in den Koordinaten einer Ebene; nur sinnvoll, solange sie nicht gedreht ist. */
export function rulingFor(layer: LayerBase, paper: Paper): RulingContext | null {
  if (paper.ruling === 'none' || layer.transform.rotation % 360 !== 0) return null;
  return { spacing: paper.rulingSpacing / layer.transform.scale, offset: (paper.rulingTop - layer.transform.y) / layer.transform.scale };
}

/** Alles, wovon die Zeichnung einer Ebene abhängt. Lage, Name und Farben gehören nicht dazu: Verschieben zeichnet nicht neu. */
export function layerSignature(own: Layer, paper: Paper, offset?: Offset): string {
  const room = fillsPaper(own) ? paperRoom(own, paper, offset) : null;
  const layer = room ? onPaper(own, room) : own;
  const { scale, rotation } = layer.transform;
  const content = { ...layer, id: '', name: '', visible: true, locked: false, transform: null, process: null, pen: null, dimPen: undefined, dimsHidden: undefined };
  const inked = layer.lineWidth || layer.second ? [layer.process === 'draw', layer.pen.width, scale, layer.second?.kind === 'shadow' ? rotation : 0] : null;
  const sized = (layer.type === 'text' && layer.frame) || ('params' in layer && layer.params.matchPen) ? [layer.pen.width, scale] : null;
  return JSON.stringify([content, inked, sized, layer.type === 'generator' ? [layer.pen.width, layer.dimPen?.width ?? layer.pen.width, layer.second && layer.dimsHidden] : 0, layer.type === 'text' && layer.onRuling ? rulingFor(layer, paper) : null, room]);
}
