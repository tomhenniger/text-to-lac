import { loadBuiltinFont } from '../engine/font/builtin.ts';
import { type FontFace, faceOf } from '../engine/font/face.ts';
import type { HandFont } from '../engine/types.ts';
import { read } from './db.ts';
import { outlineAsset } from './files.ts';

const outlines = new Map<string, Promise<FontFace>>();

/** Das Ergänzen kommt erst mit der ersten eigenen Schrift, es gehört nicht ins Startpaket. */
const supplement = () => import('../engine/font/supplement.ts');
/** Eingebaute Schriften, aus denen Fehlendes ergänzt wird. */
export const helperFaces = async (): Promise<FontFace[]> => Promise.all((await supplement()).HELPER_FONTS.map((id) => loadBuiltinFont(id)!));
const completed = new Map<string, { stamp: string; face: FontFace }>();
/** Eigene Schrift mit Ergänztem; neu gerechnet nur, wenn sich die Schrift geändert hat. */
async function handFace(font: HandFont): Promise<FontFace> {
  const stamp = `${font.updatedAt} ${font.glyphs.reduce((n, g) => n + g.variants.length, 0)}`;
  const known = completed.get(font.id);
  if (known?.stamp === stamp) return known.face;
  const [{ completeFace }, helpers] = await Promise.all([supplement(), helperFaces()]);
  const face = completeFace(faceOf(font), helpers);
  completed.set(font.id, { stamp, face });
  return face;
}

/**
 * Schrift zu einer Kennung: eigene, eingebaute oder TTF aus den Dateien. Läuft auch im Worker.
 * Eigene Schriften werden jedes Mal frisch gelesen, sie können sich zwischen zwei Aufrufen geändert haben.
 */
export async function loadFont(id: string): Promise<FontFace | null> {
  const assetId = outlineAsset(id);
  if (assetId === null) {
    // Eingebaute zuerst: Sie gehen auch ohne Ablage, und keine fremde Datei kann sich für eine ausgeben.
    const builtin = loadBuiltinFont(id);
    if (builtin) return builtin;
    const own = await read('fonts', id);
    return own ? handFace(own) : null;
  }
  const known = outlines.get(id);
  if (known) return known;
  const a = await read('assets', assetId);
  if (a?.kind !== 'font') return null;
  // opentype.js wird erst geladen, wenn eine TTF gebraucht wird.
  const face = import('../engine/font/outline.ts').then((m) => m.loadOutlineFont(a.data, id, a.name));
  outlines.set(id, face);
  return face;
}
