import { MAT } from './machine/a2l.ts';
import type { Doc, Label, Paper } from './types.ts';

export interface PaperPreset {
  id: string;
  label: Label;
  w: number;
  h: number;
}
/** Kennungen wie in v1. */
export const PAPERS: readonly PaperPreset[] = [
  { id: 'A4P', label: { de: 'A4 hoch', en: 'A4 portrait' }, w: 210, h: 297 },
  { id: 'A4L', label: { de: 'A4 quer', en: 'A4 landscape' }, w: 297, h: 210 },
  { id: 'A5P', label: { de: 'A5 hoch', en: 'A5 portrait' }, w: 148, h: 210 },
  { id: 'A3P', label: { de: 'A3 hoch', en: 'A3 portrait' }, w: 297, h: 420 },
  { id: 'Letter', label: { de: 'US Letter', en: 'US Letter' }, w: 215.9, h: 279.4 },
  { id: 'none', label: { de: 'Ganze Matte', en: 'Whole mat' }, w: MAT.w, h: MAT.h },
];

/** Blatt mittig auf der Matte. Ein unbekannter Name mit Maßen ergibt ein eigenes Format. */
export function newPaper(preset = 'A4P', w = 210, h = 297): Paper {
  const p = PAPERS.find((x) => x.id === preset);
  const [pw, ph] = p ? [p.w, p.h] : [w, h];
  return { preset: p?.id ?? 'custom', w: pw, h: ph, ruling: 'none', rulingSpacing: 8, rulingTop: 20, matX: (MAT.w - pw) / 2, matY: (MAT.h - ph) / 2, rotation: 0 };
}

export const newDoc = (id: string, name: string, paper = newPaper()): Doc => ({ format: 'handschrift-doc', version: 2, id, name, paper, machine: 'A2L', resolution: 4, layers: [], underlay: null });
