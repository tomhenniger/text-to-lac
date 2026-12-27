import { bbox } from '../../engine/geometry.ts';
import type { ScanIssue, ScannedPage } from '../../engine/scan/index.ts';
import { getMeta, setMeta } from '../../store/db.ts';

/** Was beim Einlesen auffiel, samt Ausschnitt. Nur Auffälliges wird aufgehoben, bis es geklärt ist. */
export interface Note {
  key: string;
  /** Kennung der Form in der Schrift. */
  id: string;
  issue: ScanIssue;
  snippet: { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> };
  /** Lage der Form im Ausschnitt: linker Rand der Tinte und Grundlinie in mm. */
  left: number;
  base: number;
}

const name = (font: string): string => `auffaellig:${font}`;
export const loadNotes = async (font: string): Promise<Note[]> => ((await getMeta(name(font))) as Note[] | undefined) ?? [];
export const saveNotes = (font: string, notes: readonly Note[]): Promise<void> => setMeta(name(font), notes);

/** Mehr als das prüft niemand; die unsichersten zuerst. */
const MOST = 24;

export function notesOf(pages: readonly ScannedPage[]): Note[] {
  return pages
    .flatMap((p) => p.cells)
    .filter((c) => c.glyph && c.issues.length)
    .sort((a, b) => a.confidence - b.confidence)
    .slice(0, MOST)
    .map((c) => ({ key: c.cell.key, id: `paper:${c.glyph!.id}`, issue: c.issues[0]!, snippet: { w: c.snippet.w, h: c.snippet.h, data: new Uint8ClampedArray(c.snippet.data) }, left: bbox(c.strokes)!.minX, base: c.cell.baseY }));
}
/** Neu Eingelesenes ersetzt, was dieselbe Form vorher hatte. */
export async function addNotes(font: string, pages: readonly ScannedPage[]): Promise<void> {
  const read = new Set(pages.flatMap((p) => p.cells.flatMap((c) => (c.glyph ? [`paper:${c.glyph.id}`] : []))));
  await saveNotes(font, [...notesOf(pages), ...(await loadNotes(font)).filter((n) => !read.has(n.id))]);
}
