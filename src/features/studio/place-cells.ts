import type { Cell } from '../../engine/place.ts';
import type { Place } from '../../ui/texts.ts';

/** Die neun Felder als Ausrichtung in beiden Richtungen. */
export const PLACE_CELLS: Record<Place, Cell> = {
  topLeft: { h: 'start', v: 'start' },
  topCenter: { h: 'center', v: 'start' },
  topRight: { h: 'end', v: 'start' },
  middleLeft: { h: 'start', v: 'center' },
  middleCenter: { h: 'center', v: 'center' },
  middleRight: { h: 'end', v: 'center' },
  bottomLeft: { h: 'start', v: 'end' },
  bottomCenter: { h: 'center', v: 'end' },
  bottomRight: { h: 'end', v: 'end' },
};
export const MACHINE_ROTATIONS = [0, 90, 180, 270] as const;
