import type { Field } from './imaging/raster.ts';
import type { Job } from './job.ts';
import { rngAt } from './rng.ts';
import type { Point, Stroke } from './types.ts';

/**
 * Dunkelheit 0..1 je Bildpunkt, kleiner als 0 = kein Papier für Tinte (Hintergrund). `pitch` ist die Größe eines
 * Bildpunkts in mm, (x0, y0) die obere linke Ecke auf dem Blatt.
 */
export interface Tone extends Field {
  pitch: number;
  x0: number;
  y0: number;
}

export const toneAt = (t: Tone, x: number, y: number): number => {
  const i = Math.floor((x - t.x0) / t.pitch);
  const j = Math.floor((y - t.y0) / t.pitch);
  return i < 0 || j < 0 || i >= t.w || j >= t.h ? -1 : t.data[j * t.w + i]!;
};

/** Größte Deckung, die eine Schraffur anstrebt; mehr wird auf Papier zur Pfütze. */
export const MAX_COVER = 0.72;

/**
 * Feinste Stufe einer verschachtelten Schraffur: Linie 0, 8, 16 … erscheinen schon bei hellem Ton, die dazwischen
 * erst bei dunklerem. So bleibt jede Linie an ihrem Platz und der Ton wird durch Dichte statt durch Dicke dunkler.
 */
export const rank = (i: number, levels: number): number => {
  let r = 0;
  while (r < levels && ((i >> r) & 1) === 0) r++;
  return r;
};

/** Kleinster Rang, der bei dieser Dunkelheit noch gezeichnet wird. */
export const neededRank = (cover: number, pen: number, spacing: number): number => (cover <= 0 ? Infinity : Math.log2(pen / (spacing * cover)) + 0.5);

export interface HatchOptions {
  pen: number;
  /** Engster Linienabstand in mm. */
  spacing: number;
  /** Grad, 0 = waagerecht. */
  angle: number;
  levels: number;
  /** Aus Dunkelheit wird Deckung; so teilen sich mehrere Lagen den Ton. */
  cover: (dark: number) => number;
}

export function* hatchTone(t: Tone, o: HatchOptions): Job<Stroke[]> {
  const a = (o.angle * Math.PI) / 180;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const cx = t.x0 + (t.w * t.pitch) / 2;
  const cy = t.y0 + (t.h * t.pitch) / 2;
  const reach = Math.hypot(t.w, t.h) * t.pitch * 0.5;
  const step = t.pitch;
  const n = Math.ceil(reach / o.spacing);
  const out: Stroke[] = [];
  // Kurze Aussetzer überbrücken, kurze Reste weglassen: Beides kostet nur Stifthübe.
  const bridge = o.pen * 1.6;
  const least = o.pen * 3;
  for (let i = -n; i <= n; i++) {
    if ((i & 15) === 0) yield (i + n) / (2 * n);
    const r = rank(i, o.levels);
    const ox = cx - dy * i * o.spacing;
    const oy = cy + dx * i * o.spacing;
    let from = NaN;
    let last = NaN;
    const close = (): void => {
      if (last - from >= least)
        out.push([
          [ox + dx * from, oy + dy * from],
          [ox + dx * last, oy + dy * last],
        ]);
      from = NaN;
    };
    for (let s = -reach; s <= reach; s += step) {
      const d = toneAt(t, ox + dx * s, oy + dy * s);
      const slack = Number.isNaN(from) ? 0 : 0.12;
      const on = d >= 0 && r + slack >= neededRank(o.cover(d), o.pen, o.spacing);
      if (on) {
        if (Number.isNaN(from)) from = s;
        last = s;
      } else if (!Number.isNaN(from) && (d < 0 || s - last > bridge)) close();
    }
    if (!Number.isNaN(from)) close();
  }
  return out;
}

/** Eine Schraffurlage für Halbtöne, weitere Richtungen für Schatten. `density` vervielfacht die Deckung. */
export function* crossHatch(t: Tone, pen: number, spacing: number, angles: readonly number[], density = 1): Job<Stroke[]> {
  const out: Stroke[] = [];
  const share = MAX_COVER / angles.length;
  for (let k = 0; k < angles.length; k++) {
    // Jede Lage übernimmt ihren Anteil am Ton erst, wenn die vorherige ausgereizt ist.
    const cover = (d: number): number => density * Math.min(share * 1.25, d * MAX_COVER - share * k * 0.95);
    const job = hatchTone(t, { pen, spacing, angle: angles[k]!, levels: 3, cover });
    for (let r = job.next(); ; r = job.next()) {
      if (r.done) {
        out.push(...r.value);
        break;
      }
      yield (k + r.value) / angles.length;
    }
  }
  return out;
}

export interface StippleOptions {
  pen: number;
  /** Obergrenze für die Zahl der Punkte. */
  max: number;
  /** Deckung bei voller Dunkelheit. */
  cover: number;
  seed: number;
  /** Runden der Entspannung; mehr = gleichmäßiger. */
  rounds?: number;
}

/** Punkte, deren Dichte dem Ton folgt und die sich gegenseitig auf Abstand halten (gewichtetes Lloyd-Verfahren). */
export function* stipplePoints(t: Tone, o: StippleOptions): Job<Point[]> {
  const f = Math.max(1, Math.ceil(Math.sqrt((t.w * t.h) / 360_000)));
  const w = Math.ceil(t.w / f);
  const h = Math.ceil(t.h / f);
  const mass = new Float32Array(w * h);
  let sum = 0;
  for (let y = 0; y < t.h; y++)
    for (let x = 0; x < t.w; x++) {
      const d = Math.max(0, t.data[y * t.w + x]!);
      // Ganz helle Stellen bleiben Papier, sonst streuen einzelne Punkte ins Licht.
      const m = d < 0.04 ? 0 : d;
      mass[((y / f) | 0) * w + ((x / f) | 0)]! += m;
      sum += m;
    }
  const wanted = (sum * t.pitch * t.pitch * o.cover) / (Math.PI * (o.pen / 2) ** 2);
  const n = Math.min(o.max, Math.round(wanted));
  if (n < 1) return [];
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const r = rngAt(o.seed, 1);
  // Startpunkte: gleichmäßig über die aufsummierte Masse verteilt.
  let acc = 0;
  let k = 0;
  for (let i = 0; i < mass.length && k < n; i++) {
    acc += mass[i]!;
    while (k < n && acc >= ((k + 0.5) / n) * sum) {
      px[k] = (i % w) + r();
      py[k] = ((i / w) | 0) + r();
      k++;
    }
  }
  const cell = Math.max(1.5, Math.sqrt((w * h) / n));
  const gw = Math.ceil(w / cell) + 1;
  const gh = Math.ceil(h / cell) + 1;
  const head = new Int32Array(gw * gh);
  const next = new Int32Array(n);
  const mx = new Float64Array(n);
  const my = new Float64Array(n);
  const mm = new Float64Array(n);
  const rounds = o.rounds ?? 14;
  for (let round = 0; round < rounds; round++) {
    head.fill(-1);
    mx.fill(0);
    my.fill(0);
    mm.fill(0);
    for (let i = 0; i < n; i++) {
      const c = Math.min(gh - 1, Math.max(0, (py[i]! / cell) | 0)) * gw + Math.min(gw - 1, Math.max(0, (px[i]! / cell) | 0));
      next[i] = head[c]!;
      head[c] = i;
    }
    for (let y = 0; y < h; y++) {
      if ((y & 31) === 0) yield (round + y / h) / rounds;
      for (let x = 0; x < w; x++) {
        const m = mass[y * w + x]!;
        if (!m) continue;
        const cx = (x / cell) | 0;
        const cy = (y / cell) | 0;
        let best = -1;
        let bd = Infinity;
        for (let ring = 0; ring < 40; ring++) {
          if (best >= 0 && bd <= ((ring - 1) * cell) ** 2) break;
          for (let v = cy - ring; v <= cy + ring; v++) {
            if (v < 0 || v >= gh) continue;
            const stride = Math.abs(v - cy) === ring || ring === 0 ? 1 : 2 * ring;
            for (let u = cx - ring; u <= cx + ring; u += stride) {
              if (u < 0 || u >= gw) continue;
              for (let i = head[v * gw + u]!; i >= 0; i = next[i]!) {
                const d = (px[i]! - x - 0.5) ** 2 + (py[i]! - y - 0.5) ** 2;
                if (d < bd) {
                  bd = d;
                  best = i;
                }
              }
            }
          }
        }
        if (best < 0) continue;
        mx[best]! += m * (x + 0.5);
        my[best]! += m * (y + 0.5);
        mm[best]! += m;
      }
    }
    for (let i = 0; i < n; i++) {
      if (!mm[i]) continue;
      px[i] = mx[i]! / mm[i]!;
      py[i] = my[i]! / mm[i]!;
    }
  }
  return Array.from({ length: n }, (_, i): Point => [t.x0 + px[i]! * f * t.pitch, t.y0 + py[i]! * f * t.pitch]);
}

/** Ein Punkt auf dem Papier: ein kaum sichtbar kurzer Strich, weil die Maschine keine Striche ohne Länge zeichnet. */
export const dots = (points: readonly Point[], pen: number): Stroke[] =>
  points.map(([x, y]) => [
    [x - pen * 0.1, y],
    [x + pen * 0.1, y],
  ]);
