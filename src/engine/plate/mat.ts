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

/** Hinterkante der Platte zwischen den beiden Laschen. */
export const BACK = -17;

/** Kreuze alle 15 mm, das äußerste genau auf dem Rand der Arbeitsfläche; dort fehlt ein Arm, in den Ecken zwei. */
export const GRID = Object.freeze({ pitch: 15, count: MAT.w / 15, arm: 2.1 });

/** Klebefläche: ein eigenes, etwas dunkleres Rechteck innerhalb der Platte. */
export const ADHESIVE: Readonly<Box> = Object.freeze({ minX: -5, minY: -4.5, maxX: 305, maxY: 304 });

const box = (minX: number, minY: number, w: number, h: number): Box => ({ minX, minY, maxX: minX + w, maxY: minY + h });
/**
 * Aufdruck, an den Matten STRONG-GRIP und LIGHT-GRIP auf rund 0,3 mm ausgemessen. Jede Seite außer der vorderen trägt ein
 * Schriftfeld: gestreift, Kasten mit Schriftzug, gestreift. Bei STRONG-GRIP ist der Kasten hell gefüllt, bei LIGHT-GRIP nur umrandet.
 */
export const LABELS: readonly { name: Box; stripes: readonly [Box, Box] }[] = [
  { name: box(127.5, -12, 45, 7), stripes: [box(90, -12, 36, 7), box(174, -12, 36, 7)] },
  { name: box(-12, 127.5, 7, 45), stripes: [box(-12, 90, 7, 36), box(-12, 174, 7, 36)] },
  { name: box(305, 127.5, 7, 45), stripes: [box(305, 90, 7, 36), box(305, 174, 7, 36)] },
];
/** Die Streifen steigen nach rechts an; Abstand quer gemessen entlang x + y. */
export const STRIPE = 6.2;
/** Runde Passmarken, je zwei Viertel hell. Das Muster geht bei einer Vierteldrehung in sich über und verrät nur die Zählung. */
export const TARGETS: readonly Point[] = [[45, 45], [255, 45], [45, 255], [255, 255]];
export const TARGET_RADIUS = 7.3;
/** Schachbrett hinten rechts, Felder von 1,5 mm; es kommt nur einmal vor. */
export const CHECKER = Object.freeze({ ...box(285, -14.5, 15, 10.5), cell: 1.5 });
/** Pfeile vorn, die nach hinten zeigen. */
export const ARROWS: readonly Box[] = [box(-11.5, 292, 5.5, 9), box(304.5, 292, 5.5, 9)];
/** Reihen, durch die eine gestrichelte Linie läuft: Rand, „Blade“ und „Pen“. */
export const DASHED: readonly number[] = [0, 1, 3];
/** Aufkleber auf der Griffleiste. */
export const STICKERS: readonly Box[] = [box(28, 311.5, 68, 9), box(205, 311.5, 65, 9)];
