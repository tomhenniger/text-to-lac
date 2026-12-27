import { loadBuiltinFont } from '../engine/font/builtin.ts';
import { type FontFace, faceOf } from '../engine/font/face.ts';
import { read } from './db.ts';
import { outlineAsset } from './files.ts';

const outlines = new Map<string, Promise<FontFace>>();

/**
 * Schrift zu einer Kennung: eigene, eingebaute oder TTF aus den Dateien. Läuft auch im Worker.
 * Eigene Schriften werden jedes Mal frisch gelesen, sie können sich zwischen zwei Aufrufen geändert haben.
 */
export async function loadFont(id: string): Promise<FontFace | null> {
  const assetId = outlineAsset(id);
  if (assetId === null) {
    const own = await read('fonts', id);
    return own ? faceOf(own) : await (loadBuiltinFont(id) ?? null);
  }
  const known = outlines.get(id);
  if (known) return known;
  const a = await read('assets', assetId);
  if (!a) return null;
  // opentype.js wird erst geladen, wenn eine TTF gebraucht wird.
  const face = import('../engine/font/outline.ts').then((m) => m.loadOutlineFont(a.data, id, a.name));
  outlines.set(id, face);
  return face;
}
