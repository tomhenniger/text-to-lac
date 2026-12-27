import type { Box } from '../geometry.ts';
import type { ProcessKind } from '../types.ts';
import raw from './a2l.json' with { type: 'json' };

function freeze<T>(o: T): T {
  if (o !== null && typeof o === 'object') {
    Object.values(o).forEach(freeze);
    Object.freeze(o);
  }
  return o;
}

/**
 * Maschinen-, Material- und Prozess-Presets der Bambu Suite. Sie enthalten Start-G-Code:
 * fest eingebaut, eingefroren und im Test per SHA-256 gesichert, nie aus einer Datei überschreibbar.
 */
export const A2L_CONFIG = freeze(raw);

/** Arbeitsfläche in mm. Alle `.lac`-Koordinaten zählen ab ihrer oberen linken Ecke. */
export const MAT = Object.freeze({ w: 300, h: 300 });

/** Beide Bereiche sind unten links verankert, wie in v1. */
export const AREA: Readonly<Record<ProcessKind, Box>> = Object.freeze({
  draw: Object.freeze({ minX: 0, minY: 45, maxX: 300, maxY: 300 }),
  fill: Object.freeze({ minX: 0, minY: 45, maxX: 300, maxY: 300 }),
  cut: Object.freeze({ minX: 0, minY: 15, maxX: 300, maxY: 300 }),
});

export const PROCESS_TYPE: Readonly<Record<ProcessKind, string>> = Object.freeze({
  draw: 'KCPenDraw',
  fill: 'KCPenDrawFill',
  cut: 'KCBasicCut',
});

const process = A2L_CONFIG.files['Generic 80g Printer Paper Process @BBL A2L.config'];
const machine = A2L_CONFIG.files['Bambu Lab A2L.config'];

/** Geschwindigkeiten aus den Presets (mm/s, mm/s²), Grundlage der Dauerschätzung. */
export const MOTION = Object.freeze({
  speed: Object.freeze({ draw: process.KCPenDraw.speed, fill: process.KCPenDrawFill.speed, cut: process.KCBasicCut.speed }),
  travelSpeed: machine.drawing_travel_speed,
  travelZ: machine.drawing_travel_z,
  speedZ: machine.machine_max_speed_z,
  acceleration: machine.machine_max_acceleration_x,
  accelerationZ: machine.machine_max_acceleration_z,
  jerk: machine.machine_max_jerk_x,
});
