import { bbox } from '../../src/engine/geometry.ts';
import type { Rgba } from '../../src/engine/imaging/raster.ts';
import { rngAt } from '../../src/engine/rng.ts';
import { type Sheet, sheetArt, type SheetRequest } from '../../src/engine/template/sheet.ts';
import type { Stroke } from '../../src/engine/types.ts';
import { loadLegacy } from './legacy.ts';
import { type Camera, handwrite, photograph, SCANNER } from './synth.ts';

export const v1 = loadLegacy('fonts.js', 'vorlage_layout.js');
const FONT = v1.SL_FONTS.EMSFelix!;
export const request: SheetRequest = { extent: 'basic', lang: 'de', format: 'A4', positions: false };
export const PHONE: Camera = { ...SCANNER, pxPerMm: 9, rotation: 2, tiltX: 0.05, tiltY: 0.08, blurPx: 0.8, noise: 3, light: [1, 0.85, 0.7, 0.85], paper: [236, 232, 222] };

/** Schreibt Zeichen für Zeichen in ein Kästchen, auf dessen Breite gequetscht. */
function write(text: string, cap: number, room: number, seed: number): Stroke[] {
  let x = 0;
  const out: Stroke[] = [];
  [...text].forEach((ch, i) => {
    const g = handwrite(FONT, ch, cap, rngAt(seed, i));
    if (g) out.push(...g.strokes.map((s) => s.map(([a, b]): [number, number] => [a + x, b])));
    x += g?.advance ?? cap * 0.5;
  });
  const b = bbox(out);
  if (!b) return out;
  const k = Math.min(1, room / (b.maxX - b.minX));
  return out.map((s) => s.map(([a, y]) => [(a - b.minX) * k, y * k]));
}

export function filled(sheet: Sheet, cam: Partial<Camera>, skip: (i: number) => boolean = () => false): { image: Rgba; truth: (Stroke[] | null)[] } {
  const truth = sheet.cells.map((c, i) => {
    if (skip(i)) return null;
    const strokes = write(c.key, 5, c.w - c.inkX - 2.5, i);
    return strokes.length ? strokes.map((s) => s.map(([x, y]): [number, number] => [x + c.inkX + 1.2, y + c.baseY])) : null;
  });
  const strokes = truth.flatMap((t, i) => (t ?? []).map((s) => s.map(([x, y]): [number, number] => [x + sheet.cells[i]!.x, y + sheet.cells[i]!.y])));
  return { truth, image: photograph(sheetArt(sheet, 1), [{ strokes, ink: { rgb: [40, 45, 90], width: 0.45 } }], { ...PHONE, ...cam }, 5, v1.SL_FONTS.HersheySans1) };
}
