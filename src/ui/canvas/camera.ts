import { clamp } from '../../engine/geometry.ts';
import type { Point } from '../../engine/types.ts';
import type { Box } from './geometry.ts';

/** Ausschnitt: Bildpunkt = Millimeter × `scale` + Versatz. */
export interface Camera {
  x: number;
  y: number;
  /** CSS-Pixel je mm. */
  scale: number;
}
export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** 100 % heißt: So groß wie echtes Papier auf einem Bildschirm mit 96 Punkten je Zoll. */
export const ACTUAL = 96 / 25.4;
export const [MIN_SCALE, MAX_SCALE] = [0.05 * ACTUAL, 64 * ACTUAL];

export const toScreen = (c: Camera, [x, y]: Point): Point => [x * c.scale + c.x, y * c.scale + c.y];
export const toSheet = (c: Camera, [x, y]: Point): Point => [(x - c.x) / c.scale, (y - c.y) / c.scale];

/** Zoomt so, dass der Punkt `at` (Bildschirm) über derselben Stelle des Blatts bleibt. */
export function zoomAt(c: Camera, scale: number, at: Point): Camera {
  const s = clamp(scale, MIN_SCALE, MAX_SCALE);
  const [mx, my] = toSheet(c, at);
  return { scale: s, x: at[0] - mx * s, y: at[1] - my * s };
}

/** Passt eine Fläche des Blatts in den freien Teil des Fensters; auf große Fenster in glatten 5-%-Schritten. */
export function fit(box: Box, w: number, h: number, insets: Insets, max = 4 * ACTUAL): Camera {
  const freeW = Math.max(40, w - insets.left - insets.right);
  const freeH = Math.max(40, h - insets.top - insets.bottom);
  const small = Math.min(freeW, freeH) < 600;
  const pad = small ? 20 : 33;
  const [bw, bh] = [Math.max(1, box.maxX - box.minX), Math.max(1, box.maxY - box.minY)];
  const raw = Math.min((freeW - 2 * pad) / bw, (freeH - 2 * pad) / bh, max) / ACTUAL;
  const step = small || raw < 0.2 ? 0.01 : 0.05;
  const scale = clamp(Math.floor(raw / step + 0.05) * step * ACTUAL, MIN_SCALE, MAX_SCALE);
  return {
    scale,
    x: Math.round(insets.left + (freeW - bw * scale) / 2 - box.minX * scale),
    // Groß liegt das Blatt vier Pixel unter der Mitte: Der Schatten unten zählt fürs Auge mit.
    y: Math.round(insets.top + (freeH - bh * scale) / 2 - box.minY * scale) + (small ? 0 : 4),
  };
}

/** Nie ganz verlieren: Ein Streifen vom Blatt bleibt immer im freien Teil des Fensters. */
export function keepVisible(c: Camera, sheet: { w: number; h: number }, w: number, h: number, insets: Insets): Camera {
  const strip = 64;
  return {
    scale: c.scale,
    x: clamp(c.x, insets.left + strip - sheet.w * c.scale, w - insets.right - strip),
    y: clamp(c.y, insets.top + strip - sheet.h * c.scale, h - insets.bottom - strip),
  };
}

/** Nächste runde Stufe für Knöpfe und Kürzel. */
const STOPS = [0.05, 0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];
export const nextStop = (scale: number, up: boolean): number => {
  const z = scale / ACTUAL;
  return ((up ? STOPS.find((s) => s > z * 1.01) : STOPS.findLast((s) => s < z / 1.01)) ?? (up ? 64 : 0.05)) * ACTUAL;
};
