import { createHash } from 'node:crypto';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { newDoc, newPaper } from '../../src/engine/papers.ts';
import { type LayerDrawing, drawLayer, placeLayers, type Sources } from '../../src/engine/plot/document.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import type { Doc, Layer, LayerContent } from '../../src/engine/types.ts';
import { perle } from './inputs.ts';

const face = (await loadBuiltinFont('EMSAllure'))!;
export const sources: Sources = { font: () => face, image: () => perle(), asset: () => undefined };

const pen = { color: '#16243d', width: 0.4 };
const layer = (id: string, content: LayerContent, y: number): Layer => ({ id, name: id, visible: true, locked: false, transform: { x: 15, y, scale: id === 'text' ? 1.3 : 1, rotation: id === 'svg' ? 12 : 0 }, pen, process: id === 'form' ? 'fill' : 'draw', ...content });

/** Projekt, wie v2 es vor den Stiften gespeichert hat: nur Farbe und Breite, keine neuen Felder. */
export function oldDoc(): Doc {
  const paper = { ...newPaper('A4P'), ruling: 'lined' as const };
  return {
    ...newDoc('alt', 'Alt', paper),
    layers: [
      layer('text', newTextLayer('Liebe Oma,\nalles Gute zum schönen Geburtstag! „Für dich“ – dein Jörg', face, { width: 110, connect: 0.6, onRuling: true, glyphOverrides: [{ index: 2, char: 'e', dx: 1, dy: 0, variant: null }], lineOffsets: [{ line: 1, dx: 2, dy: 0 }] }), 50),
      layer('ring', newTextLayer('Rundum gut ', face, { arrange: 'circle', size: 6 }), 120),
      layer('svg', { type: 'svg', source: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><rect width="20" height="20" fill="#c00"/><circle cx="30" cy="10" r="8" fill="#00c"/></svg>', width: 60, params: { mode: 'fill', spacing: 0.8 } }, 150),
      layer('photo', { type: 'image', imageId: 'x', width: 60, style: 'cross', params: {}, palette: ['#000000', '#aa3311'], fontId: null }, 170),
      layer('path', { type: 'path', paths: [{ kind: 'line', points: [[0, 0], [30, 5], [10, 20]], color: null }, { kind: 'bezier', closed: true, color: '#00aa00', anchors: [{ x: 0, y: 0, in: null, out: [5, 5] }, { x: 20, y: 5, in: [0, 6], out: null }] }] }, 230),
      layer('form', { type: 'generator', generator: 'letter', params: {}, assetId: null }, 60),
    ],
  };
}

export const drawAll = (doc: Doc, src = sources): Map<string, LayerDrawing> => new Map(doc.layers.map((l) => [l.id, drawLayer(l, doc.paper, src)]));
/** Auf 0,00001 mm gerundet: Sinus und Kosinus weichen je Rechner in den letzten Stellen ab. */
export function fingerprint(doc: Doc): string {
  const groups = placeLayers(doc, drawAll(doc)).map((g) => [g.layerId, g.name, g.color, g.penWidth, g.process, g.strokes.map((s) => s.map((p) => p.map((v) => Math.round(v * 1e5) + 0)))]);
  return createHash('sha256').update(JSON.stringify(groups)).digest('hex');
}
