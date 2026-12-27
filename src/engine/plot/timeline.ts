import { dist } from '../geometry.ts';
import { MOTION } from '../machine/a2l.ts';
import { type PlotGroup, toolOf } from '../output/guard.ts';
import type { Point, Stroke } from '../types.ts';

export interface PlotState {
  x: number;
  y: number;
  /** Stift auf dem Papier. */
  down: boolean;
  /** Aktueller Strich (beim Anfahren der nächste) und wie viele seiner Punkte erreicht sind. */
  group: number;
  stroke: number;
  point: number;
}

export interface Timeline {
  /** Reine Fahrzeit in Sekunden, ohne Aufwärmen und Stiftwechsel. */
  duration: number;
  drawLength: number;
  travelLength: number;
  lifts: number;
  /** Wie oft ein anderer Stift gebraucht wird, der erste nicht gezählt. */
  penChanges: number;
  /** Ende jeder Gruppe in Sekunden. */
  groupEnds: number[];
  at(seconds: number): PlotState;
}

/** Zeit für eine Strecke, auf der von `v0` über höchstens `vmax` auf `v1` gefahren wird. */
function moveTime(length: number, v0: number, v1: number, vmax: number, acc: number): number {
  if (length <= 0) return 0;
  const peak = Math.min(vmax, Math.sqrt((2 * acc * length + v0 * v0 + v1 * v1) / 2));
  const ramps = (2 * peak * peak - v0 * v0 - v1 * v1) / (2 * acc);
  return (2 * peak - v0 - v1) / acc + Math.max(0, length - ramps) / peak;
}

/** Tempo an jedem Punkt: vor Knicken gebremst (Ruck), dazwischen durch die Beschleunigung begrenzt. */
function speeds(s: Stroke, vmax: number): Float64Array {
  const { acceleration, jerk } = MOTION;
  const n = s.length;
  const v = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const a = dist(s[i - 1]!, s[i]!);
    const b = dist(s[i]!, s[i + 1]!);
    if (a === 0 || b === 0) continue;
    const turn = Math.hypot((s[i + 1]![0] - s[i]![0]) / b - (s[i]![0] - s[i - 1]![0]) / a, (s[i + 1]![1] - s[i]![1]) / b - (s[i]![1] - s[i - 1]![1]) / a);
    v[i] = turn > 0 ? Math.min(vmax, jerk / turn) : vmax;
  }
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i]!, Math.sqrt(v[i - 1]! ** 2 + 2 * acceleration * dist(s[i - 1]!, s[i]!)));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * acceleration * dist(s[i]!, s[i + 1]!)));
  return v;
}

/** Rechnet den Plot durch: Dauer und Wege, dazu für jede Zeit die Lage des Stifts. */
export function timeline(groups: readonly PlotGroup[], home: Point = [0, 0]): Timeline {
  const total = groups.reduce((s, g) => s + g.strokes.reduce((k, x) => k + x.length + 2, 0), 1);
  const time = new Float64Array(total);
  const xs = new Float64Array(total);
  const ys = new Float64Array(total);
  const ref = new Int32Array(total * 3);
  const down = new Uint8Array(total);
  let n = 0;
  let clock = 0;
  const push = (dt: number, p: Point, pen: boolean, g: number, s: number, i: number): void => {
    clock += dt;
    time[n] = clock;
    xs[n] = p[0];
    ys[n] = p[1];
    down[n] = pen ? 1 : 0;
    ref.set([g, s, i], n * 3);
    n++;
  };
  push(0, home, false, 0, 0, 0);
  const { travelSpeed, travelZ, speedZ, acceleration, accelerationZ } = MOTION;
  const lift = moveTime(travelZ, 0, 0, speedZ, accelerationZ);
  let at = home;
  let drawLength = 0;
  let travelLength = 0;
  let lifts = 0;
  let penChanges = 0;
  let pen: string | null = null;
  const groupEnds: number[] = [];
  groups.forEach((g, gi) => {
    const key = toolOf(g);
    if (pen !== null && pen !== key) penChanges++;
    pen = key;
    const vmax = (g.process !== 'cut' && g.pen?.speed) || MOTION.speed[g.process];
    g.strokes.forEach((s, si) => {
      const first = s[0]!;
      const way = dist(at, first);
      travelLength += way;
      push(moveTime(way, 0, 0, travelSpeed, acceleration), first, false, gi, si, 0);
      push(lift, first, false, gi, si, 0);
      const v = speeds(s, vmax);
      for (let i = 1; i < s.length; i++) {
        const l = dist(s[i - 1]!, s[i]!);
        drawLength += l;
        push(moveTime(l, v[i - 1]!, v[i]!, vmax, acceleration), s[i]!, true, gi, si, i);
      }
      // Das Anheben steckt in der Zeit bis zum nächsten Strich.
      clock += lift;
      lifts++;
      at = s[s.length - 1]!;
    });
    groupEnds.push(clock);
  });
  return {
    duration: clock,
    drawLength,
    travelLength,
    lifts,
    penChanges,
    groupEnds,
    at(seconds) {
      let lo = 0;
      let hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (time[mid]! < seconds) lo = mid + 1;
        else hi = mid;
      }
      const prev = Math.max(0, lo - 1);
      const span = time[lo]! - time[prev]!;
      const t = span > 0 ? Math.max(0, Math.min(1, (seconds - time[prev]!) / span)) : 1;
      return {
        x: xs[prev]! + (xs[lo]! - xs[prev]!) * t,
        y: ys[prev]! + (ys[lo]! - ys[prev]!) * t,
        down: down[lo] === 1 && seconds <= clock,
        group: ref[lo * 3]!,
        stroke: ref[lo * 3 + 1]!,
        point: down[lo] ? (t < 1 ? ref[lo * 3 + 2]! - 1 : ref[lo * 3 + 2]!) : 0,
      };
    },
  };
}
