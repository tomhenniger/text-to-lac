import { bbox } from '../../src/engine/geometry.ts';
import { rngAt } from '../../src/engine/rng.ts';
import type { Rgba } from '../../src/engine/imaging/raster.ts';
import type { Stroke } from '../../src/engine/types.ts';
import type { LegacyCell, LegacyWindow } from './legacy.ts';
import { type Camera, handwrite, type Ink, legacyArt, photograph, SCANNER } from './synth.ts';

export interface Scenario {
  id: string;
  title: string;
  font: string;
  page: number;
  slant: number;
  ink: Ink;
  cam: Partial<Camera>;
}

const BLUE: Ink['rgb'] = [38, 58, 150];
const BLACK: Ink['rgb'] = [35, 35, 38];
const photo: Partial<Camera> = { pxPerMm: 11.5, rotation: 1.8, tiltX: 0.06, tiltY: 0.09, blurPx: 0.8, noise: 3.5, light: [1, 0.86, 0.74, 0.88], paper: [236, 232, 222] };

export const SCENARIOS: Scenario[] = [
  { id: 'scanner', title: 'Scanner 300 dpi, schwarz 0,5 mm', font: 'EMSFelix', page: 0, slant: 0, ink: { rgb: BLACK, width: 0.5 }, cam: {} },
  { id: 'foto-schwarz', title: 'Foto, schwarz 0,5 mm', font: 'EMSElfin', page: 1, slant: 4, ink: { rgb: BLACK, width: 0.5 }, cam: photo },
  { id: 'foto-blau', title: 'Foto mit Schatten, blau 0,4 mm', font: 'EMSAllure', page: 0, slant: 6, ink: { rgb: BLUE, width: 0.4 }, cam: { ...photo, rotation: -2.5, light: [0.62, 0.8, 1, 0.75], noise: 5 } },
  { id: 'duenn', title: 'Fineliner blau 0,25 mm, Raumlicht', font: 'EMSReadabilityItalic', page: 0, slant: 0, ink: { rgb: [60, 80, 165], width: 0.25 }, cam: { ...photo, light: [0.7, 0.66, 0.6, 0.64], noise: 6 } },
  { id: 'gross', title: 'Foto 24 Megapixel, schwarz 0,4 mm', font: 'EMSNixish', page: 2, slant: 3, ink: { rgb: BLACK, width: 0.4 }, cam: { ...photo, pxPerMm: 18.5, blurPx: 1.2 } },
  { id: 'filzstift', title: 'Filzstift 0,8 mm, Schreibschrift', font: 'HersheyScript1', page: 0, slant: 0, ink: { rgb: BLACK, width: 0.8 }, cam: photo },
  { id: 'gewoelbt', title: 'Gewölbtes Blatt, blau 0,5 mm', font: 'EMSFelix', page: 1, slant: 8, ink: { rgb: BLUE, width: 0.5 }, cam: { ...photo, bend: 1.4 } },
  { id: 'kopfueber', title: 'Kopfüber, kleine Auflösung', font: 'HersheySans1', page: 0, slant: 0, ink: { rgb: BLACK, width: 0.5 }, cam: { ...photo, pxPerMm: 8, rotation: 181.5 } },
];

export interface SynthCell {
  cell: LegacyCell;
  /** mm relativ zur Zellecke. */
  truth: Stroke[];
}

/** Baut die Seite eines Szenarios auf der v1-Vorlage; nur die kennen beide Verfahren. */
export function buildPage(v1: LegacyWindow, sc: Scenario, index: number): { image: Rgba; cells: SynthCell[]; empty: LegacyCell[] } {
  const layout = v1.VORLAGE_LAYOUT;
  const font = v1.SL_FONTS[sc.font]!;
  const cells: SynthCell[] = [];
  const empty: LegacyCell[] = [];
  layout.cells.forEach((cell, i) => {
    if (cell.page !== sc.page) return;
    const r = rngAt(9000 + index, i);
    const g = i % 11 === 10 ? null : handwrite(font, cell.char, cell.base_y - cell.cap_y, r, sc.slant);
    if (!g) {
      empty.push(cell);
      return;
    }
    // Wer schreibt, bleibt im Kästchen: Hohe und breite Zeichen werden wie von Hand etwas kleiner.
    const b = bbox(g.strokes)!;
    const m = 0.5 + sc.ink.width / 2;
    const fit = Math.min(1, (cell.base_y - m) / -b.minY, b.maxY > 0 ? (cell.h - cell.base_y - m) / b.maxY : 1, (cell.w - cell.x0 - 2 * m) / (b.maxX - b.minX));
    const free = cell.w - cell.x0 - 2 * m - (b.maxX - b.minX) * fit;
    const x0 = cell.x0 + m - b.minX * fit + Math.min(free, 1 + r() * 2);
    cells.push({ cell, truth: g.strokes.map((s) => s.map(([x, y]) => [x * fit + x0, y * fit + cell.base_y])) });
  });
  const ink = { ink: sc.ink, strokes: cells.flatMap(({ cell, truth }) => truth.map((s) => s.map(([x, y]): [number, number] => [x + cell.x, y + cell.y]))) };
  return { image: photograph(legacyArt(layout, sc.page), [ink], { ...SCANNER, ...sc.cam }, index, v1.SL_FONTS.HersheySans1), cells, empty };
}
