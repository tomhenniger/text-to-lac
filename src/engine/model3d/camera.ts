import type { Mesh } from './mesh.ts';

export type Vec3 = readonly [number, number, number];

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Blick auf das Modell: Bildachsen in Modellkoordinaten. `toward` zeigt vom Modell zum Betrachter. */
export interface Camera {
  right: Vec3;
  up: Vec3;
  toward: Vec3;
  /** Abstand des Auges als Vielfaches der Raumdiagonale; null = Parallelprojektion. */
  distance: number | null;
}

/**
 * yaw 0 blickt von vorn (aus -Y), positive Werte gehen nach rechts um das Modell herum. pitch hebt den
 * Betrachter an (90 = von oben), roll dreht das Bild. Grad.
 */
export function cameraAt(yaw: number, pitch: number, roll = 0, distance: number | null = null): Camera {
  const a = (yaw * Math.PI) / 180;
  const e = (pitch * Math.PI) / 180;
  const r = (roll * Math.PI) / 180;
  const [ca, sa, ce, se] = [Math.cos(a), Math.sin(a), Math.cos(e), Math.sin(e)];
  const right: Vec3 = [ca, sa, 0];
  const up: Vec3 = [-se * sa, se * ca, ce];
  const [c, s] = [Math.cos(r), Math.sin(r)];
  const mix = (p: Vec3, q: Vec3, x: number, y: number): Vec3 => [p[0] * x + q[0] * y, p[1] * x + q[1] * y, p[2] * x + q[2] * y];
  return { right: mix(right, up, c, s), up: mix(up, right, c, -s), toward: [ce * sa, -ce * ca, se], distance };
}

/** Winkel einer Ansicht in Grad, so wie `cameraAt` sie nimmt. */
export interface ViewAngles {
  yaw: number;
  pitch: number;
  roll: number;
}

const round = (radians: number): number => Math.round((radians * 18000) / Math.PI) / 100;
function anglesOf(right: Vec3, toward: Vec3): ViewAngles {
  // Genau von oben oder unten fallen Drehung und Rollen zusammen; dann zählt nur die Drehung.
  if (Math.abs(toward[2]) > 0.99999) return { yaw: round(Math.atan2(right[1], right[0])), pitch: toward[2] > 0 ? 90 : -90, roll: 0 };
  const yaw = Math.atan2(toward[0], -toward[1]);
  const pitch = Math.asin(toward[2]);
  const flat = cameraAt((yaw * 180) / Math.PI, (pitch * 180) / Math.PI);
  return { yaw: round(yaw), pitch: round(pitch), roll: round(Math.atan2(dot(right, flat.up), dot(right, flat.right))) };
}

/** Freies Drehen mit der Maus: `dx` und `dy` in Grad um die Achsen des Bildschirms. */
export function orbit(v: ViewAngles, dx: number, dy: number): ViewAngles {
  const c = cameraAt(v.yaw, v.pitch, v.roll);
  const mix = (p: Vec3, q: Vec3, x: number, y: number): Vec3 => [p[0] * x + q[0] * y, p[1] * x + q[1] * y, p[2] * x + q[2] * y];
  const [a, b] = [(dx * Math.PI) / 180, (dy * Math.PI) / 180];
  const tilted = mix(c.up, c.toward, Math.sin(b), Math.cos(b));
  return anglesOf(mix(c.right, tilted, Math.cos(a), Math.sin(a)), mix(c.right, tilted, -Math.sin(a), Math.cos(a)));
}

/** Übernimmt die Drehung aus v1 (Winkel um x, y, z nacheinander, Modell dort mit y nach oben). */
export function viewFromEuler(x: number, y: number, z: number): ViewAngles {
  const [a, b, c, d, e, f] = [x, y, z].flatMap((w) => [Math.cos((w * Math.PI) / 180), Math.sin((w * Math.PI) / 180)]) as [number, number, number, number, number, number];
  return anglesOf([c * e, -d, -c * f], [b * f - a * e * d, -a * c, b * e + a * f * d]);
}

export const VIEWS = {
  front: [0, 0],
  back: [180, 0],
  left: [-90, 0],
  right: [90, 0],
  top: [0, 90],
  bottom: [0, -90],
  iso: [45, 35.26438968],
} as const satisfies Record<string, readonly [yaw: number, pitch: number]>;

export const center = (m: Mesh): Vec3 => [(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2, (m.min[2] + m.max[2]) / 2];

/**
 * Bildpunkte je Ecke: x nach rechts, y nach unten, d zum Betrachter hin, alles in mm auf dem Papier, Mitte des
 * Modells im Ursprung. Auch in der Perspektive bleiben Geraden gerade und Ebenen eben, weil d als Kehrwert
 * des Abstands geführt wird; damit rechnet die Verdeckung in beiden Fällen gleich.
 */
export function projectPoints(pos: Float64Array, c: Vec3, cam: Camera, size: number, scale: number): Float64Array {
  const out = new Float64Array(pos.length);
  const eye = cam.distance === null ? 0 : cam.distance * size;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]! - c[0];
    const y = pos[i + 1]! - c[1];
    const z = pos[i + 2]! - c[2];
    const px = x * cam.right[0] + y * cam.right[1] + z * cam.right[2];
    const py = x * cam.up[0] + y * cam.up[1] + z * cam.up[2];
    const pz = x * cam.toward[0] + y * cam.toward[1] + z * cam.toward[2];
    const f = eye ? eye / (eye - pz) : 1;
    out[i] = px * f * scale;
    out[i + 1] = -py * f * scale;
    out[i + 2] = (eye ? eye * f - eye : pz) * scale;
  }
  return out;
}

/** Rahmen der Projektion ohne Umweg über Striche. */
export function extent(p: Float64Array): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    minX = Math.min(minX, p[i]!);
    maxX = Math.max(maxX, p[i]!);
    minY = Math.min(minY, p[i + 1]!);
    maxY = Math.max(maxY, p[i + 1]!);
  }
  return { minX, minY, maxX, maxY };
}
