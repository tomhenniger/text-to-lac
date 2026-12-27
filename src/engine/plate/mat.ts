import type { Box } from '../geometry.ts';
import { A2L_CONFIG, MAT } from '../machine/a2l.ts';
import type { Point } from '../types.ts';

/**
 * Die Schneidplatte des A2L in Matten-mm: Ursprung an der oberen (hinteren) linken Ecke der Arbeitsfläche, y nach vorn,
 * genau wie `Paper.matX/matY`. Die Suite zählt von vorn links nach hinten.
 */
const machine = A2L_CONFIG.files['Bambu Lab A2L.config'];
const corners = (list: readonly string[]): Point[] => list.map((s) => s.split('x').map(Number) as Point);
const work = corners(machine.kc_working_area);
const left = Math.min(...work.map((p) => p[0]));
const back = Math.max(...work.map((p) => p[1]));
const plate = corners(machine.build_plate_area).map(([x, y]): Point => [x - left, back - y]);

/** Umriss der Platte: −17,5 bis 317,5 und −21,7 bis 324,8 mm. */
export const PLATE: Readonly<Box> = Object.freeze({
  minX: Math.min(...plate.map((p) => p[0])),
  minY: Math.min(...plate.map((p) => p[1])),
  maxX: Math.max(...plate.map((p) => p[0])),
  maxY: Math.max(...plate.map((p) => p[1])),
});

/**
 * Aufdruck laut Fotos des A2L-Sets: Kreuze alle 15 mm, das äußerste genau auf dem Rand der Arbeitsfläche. Gilt nur, wenn
 * ein Foto es bestätigt; die Lage wird sonst nicht als sicher ausgegeben.
 */
export const GRID = Object.freeze({ pitch: 15, count: MAT.w / 15, arm: 2.4 });

/** Helle Felder im Rand der Matte. Vorn fehlt das Schriftfeld, daran ist oben und unten zu unterscheiden. */
export const LABELS: readonly Box[] = [
  { minX: 90, minY: -11.5, maxX: 208, maxY: -6 },
  { minX: -11.5, minY: 90, maxX: -6, maxY: 208 },
  { minX: 306, minY: 90, maxX: 311.5, maxY: 208 },
];
/** Ebenso liegende Felder, die auf der echten Platte dunkel sind. */
export const BLANKS: readonly Box[] = [{ minX: 90, minY: 306, maxX: 208, maxY: 311.5 }];
