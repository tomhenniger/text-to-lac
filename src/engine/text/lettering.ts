import type { FontFace } from '../font/face.ts';
import type { Lettering } from '../lettering.ts';
import { newTextLayer } from './defaults.ts';
import { layoutText } from './layout.ts';

/** Beschriftung in einer geladenen Schrift. Fehlende Zeichen meldet die Ebene nicht, `completeFace` hat sie schon ergänzt. */
export const faceLettering =
  (face: FontFace): Lettering =>
  (text, height) => {
    const t = layoutText(newTextLayer(text, face, { size: height, width: null }), face);
    return { strokes: t.strokes, width: t.lines[0]?.width ?? 0 };
  };
