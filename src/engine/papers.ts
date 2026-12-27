import { MAT } from './machine/a2l.ts';
import type { Doc, Label, Paper } from './types.ts';

export interface PaperPreset {
  id: string;
  label: Label;
  w: number;
  h: number;
}
/** Die ersten fünf und „none“ heißen wie in v1. */
export const PAPERS: readonly PaperPreset[] = [
  { id: 'A4P', label: { de: 'A4 hoch', en: 'A4 portrait' }, w: 210, h: 297 },
  { id: 'A4L', label: { de: 'A4 quer', en: 'A4 landscape' }, w: 297, h: 210 },
  { id: 'A5P', label: { de: 'A5 hoch', en: 'A5 portrait' }, w: 148, h: 210 },
  { id: 'A3P', label: { de: 'A3 hoch', en: 'A3 portrait' }, w: 297, h: 420 },
  { id: 'Letter', label: { de: 'US Letter', en: 'US Letter' }, w: 215.9, h: 279.4 },
  { id: 'A5L', label: { de: 'A5 quer', en: 'A5 landscape' }, w: 210, h: 148 },
  { id: 'A6L', label: { de: 'Postkarte A6 quer', en: 'Postcard A6 landscape' }, w: 148, h: 105 },
  { id: 'HalfLetterL', label: { de: 'Halbes US Letter quer', en: 'Half letter landscape' }, w: 215.9, h: 139.7 },
  { id: 'Card6x4', label: { de: 'Postkarte 6 × 4 Zoll', en: 'Postcard 6 × 4 in' }, w: 152.4, h: 101.6 },
  { id: 'DL', label: { de: 'Umschlag DIN lang', en: 'Envelope DL' }, w: 220, h: 110 },
  { id: 'C6', label: { de: 'Umschlag C6', en: 'Envelope C6' }, w: 162, h: 114 },
  { id: 'C5', label: { de: 'Umschlag C5', en: 'Envelope C5' }, w: 229, h: 162 },
  { id: 'No10', label: { de: 'Umschlag Nr. 10 (USA)', en: 'Envelope No. 10' }, w: 241.3, h: 104.8 },
  { id: 'none', label: { de: 'Ganze Matte', en: 'Whole mat' }, w: MAT.w, h: MAT.h },
];

/** Blatt mittig auf der Matte. Ein unbekannter Name mit Maßen ergibt ein eigenes Format. */
export function newPaper(preset = 'A4P', w = 210, h = 297): Paper {
  const p = PAPERS.find((x) => x.id === preset);
  const [pw, ph] = p ? [p.w, p.h] : [w, h];
  return { preset: p?.id ?? 'custom', w: pw, h: ph, ruling: 'none', rulingSpacing: 8, rulingTop: 20, matX: (MAT.w - pw) / 2, matY: (MAT.h - ph) / 2, rotation: 0 };
}

export const newDoc = (id: string, name: string, paper = newPaper()): Doc => ({ format: 'handschrift-doc', version: 2, id, name, paper, machine: 'A2L', resolution: 4, layers: [], underlay: null });
