import { EngineError } from './errors.ts';
import { bbox, dist, isClosed, simplify, strokeLength, subdivide } from './geometry.ts';
import { contours } from './imaging/contours.ts';
import { drawLine, type Field, field } from './imaging/raster.ts';
import type { Point, Stroke } from './types.ts';

/** Abstand benachbarter Züge in Stiftbreiten: etwas Überdeckung, damit nichts durchscheint, aber kein Aufweichen. */
const PITCH = 0.75;
/** Punkte, die Mehrfachzüge höchstens ergeben. Eine volle A4-Seite kommt auf unter eine Million. */
const MAX_POINTS = 4e6;

/** Züge nebeneinander, bis die Strichstärke erreicht ist. */
export const passes = (width: number, pen: number): number => (width <= pen * 1.05 ? 1 : Math.ceil((width - pen) / (pen * PITCH) - 1e-6) + 1);

/** Zieht jeden Strich so oft versetzt, dass er `width` breit wird. Jeder bleibt ein Zug ohne Absetzen, mit runden Enden. */
export function thickenStrokes(strokes: readonly Stroke[], width: number, pen: number): Stroke[] {
  const n = passes(width, pen);
  if (n === 1) return [...strokes];
  // Länge, Ecken und die runden Enden zählen je Zug.
  if (n * strokes.reduce((sum, s) => sum + strokeLength(s) / (pen * 0.6) + s.length + 20, 0) > MAX_POINTS)
    throw new EngineError('too-many-passes', {
      de: 'Für diese Strichstärke bräuchte der Stift zu viele Züge. Nimm einen breiteren Stift oder eine kleinere Strichstärke.',
      en: 'This stroke weight would take the pen too many passes. Use a wider pen or a lower stroke weight.',
    });
  const reach = (width - pen) / 2;
  const step = (2 * reach) / (n - 1);
  /** Abstände der Züge von der Mitte; bei ungerader Zahl liegt einer darauf. */
  const radii = Array.from({ length: Math.ceil(n / 2) }, (_, i) => (n % 2 ? i : i + 0.5) * step);
  return strokes.map((raw) => {
    const s = subdivide(simplify(raw, pen * 0.03), pen * 0.6);
    return simplify(isClosed(s) && strokeLength(s) > width * 2 ? ring(s, radii) : band(s, radii), pen * 0.03);
  });
}

/** Punkt einer Parallelen und der Punkt des Strichs, zu dem er gehört. */
type Off = [x: number, y: number, of: number];

/** Offener Strich: Mitte rückwärts, dann Bahnen um ihn herum von innen nach außen. */
function band(s: Stroke, radii: readonly number[]): Stroke {
  const back = s.toReversed();
  const end = s.length - 1;
  return radii.flatMap((d): Stroke => {
    if (d === 0) return back;
    const home = side(back, d, 1).map(([x, y, of]): Off => [x, y, end - of]);
    const loop = trim([...side(s, d, 1), ...cap(s, d, end), ...home, ...cap(back, d, 0)], s, d, false);
    return loop.length ? [...loop, loop[0]!] : [];
  });
}

/** Geschlossener Strich: Ringe von innen nach außen, an derselben Stelle begonnen. */
function ring(s: Stroke, radii: readonly number[]): Stroke {
  const offsets = [...radii.filter((d) => d > 0).map((d) => -d).reverse(), ...radii];
  // Bei positiver Fläche liegt das Innere auf der Seite, zu der die Richtung um 90° weitergedreht zeigt.
  const area = s.reduce((sum, p, i) => sum + (i ? s[i - 1]![0] * p[1] - p[0] * s[i - 1]![1] : 0), 0);
  return offsets.flatMap((d): Stroke => {
    if (d === 0) return s;
    const around = side([...s, s[1]!], Math.abs(d), d * area > 0 ? -1 : 1).map(([x, y, of]): Off => [x, y, of % (s.length - 1)]);
    const loop = trim(around, s, Math.abs(d), true);
    return loop.length > 2 ? [...loop, loop[0]!] : [];
  });
}

const TURN = Math.PI / 9;
const arc = (at: Point, d: number, from: number, sweep: number, of: number): Off[] => {
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / TURN));
  return Array.from({ length: n - 1 }, (_, i): Off => [at[0] + d * Math.cos(from + (sweep * (i + 1)) / n), at[1] + d * Math.sin(from + (sweep * (i + 1)) / n), of]);
};

/** Parallele im Abstand `d`, außen an Ecken rund. `hand` 1 = Seite der um 90° weitergedrehten Richtung. */
function side(s: Stroke, d: number, hand: 1 | -1): Off[] {
  const out: Off[] = [];
  let last: number | null = null;
  for (let i = 1; i < s.length; i++) {
    const [a, b] = [s[i - 1]!, s[i]!];
    if (dist(a, b) < 1e-9) continue;
    const normal = Math.atan2(b[1] - a[1], b[0] - a[0]) + (hand * Math.PI) / 2;
    if (last !== null) {
      let turn = Math.atan2(Math.sin(normal - last), Math.cos(normal - last));
      // Kehrt der Strich auf sich selbst um, läuft jede Seite außen um die Spitze.
      if (Math.abs(turn) > Math.PI - 1e-3) turn = -hand * Math.PI;
      if (turn * hand < 0) out.push(...arc(a, d, last, turn, i - 1));
    }
    const [nx, ny] = [d * Math.cos(normal), d * Math.sin(normal)];
    out.push([a[0] + nx, a[1] + ny, i - 1], [b[0] + nx, b[1] + ny, i]);
    last = normal;
  }
  return out;
}

/** Halbkreis um das Ende eines Strichs. */
function cap(s: Stroke, d: number, of: number): Off[] {
  const end = s[s.length - 1]!;
  const before = s.findLast((p) => dist(p, end) > 1e-9) ?? [end[0] - 1, end[1]];
  return arc(end, d, Math.atan2(end[1] - before[1], end[0] - before[0]) + Math.PI / 2, -Math.PI, of);
}

/** Nimmt Schleifen weg, die eine Parallele innen an engen Bögen macht. Sonst läge dort Tinte mehrfach. */
function trim(line: readonly Off[], middle: Stroke, d: number, closed: boolean): Stroke {
  const least = (d * 0.95) ** 2;
  // Nur Nachbarn entlang des Strichs zählen: Kreuzt er sich weiter hinten selbst, läuft der Zug durch.
  const reach = d * 5;
  const last = middle.length - 1;
  const free = ([x, y, of]: Off, way: 1 | -1): boolean => {
    for (let i = of, gone = 0, n = 0; gone < reach && n <= last; n++) {
      const m = middle[i]!;
      if ((x - m[0]) ** 2 + (y - m[1]) ** 2 < least) return false;
      let j = i + way;
      if (j < 0 || j > last) {
        if (!closed) return true;
        j = j < 0 ? last - 1 : 1;
      }
      gone += dist(m, middle[j]!);
      i = j;
    }
    return true;
  };
  return line.filter((p) => free(p, 1) && free(p, -1)).map(([x, y]) => [x, y]);
}

interface Area {
  field: Field;
  x: number;
  y: number;
  /** Bildpunkte je mm. */
  res: number;
}
/** Fläche, die Striche der Breite `width` bedecken. */
function inkArea(strokes: readonly Stroke[], width: number): Area | null {
  const b = bbox(strokes);
  if (!b) return null;
  const pad = width / 2 + 0.5;
  const [w, h] = [b.maxX - b.minX + 2 * pad, b.maxY - b.minY + 2 * pad];
  const res = Math.min(12, Math.sqrt(6e6 / (w * h)));
  const f = field(Math.ceil(w * res), Math.ceil(h * res));
  const [x, y] = [b.minX - pad, b.minY - pad];
  for (const s of strokes) drawLine(f, s.map(([px, py]): Point => [(px - x) * res, (py - y) * res]), width * res);
  return { field: f, x, y, res };
}

/** Umriss um alles, was die Striche mit der Breite `width` bedecken. Winzige Löcher fallen weg. */
export function outlineOf(strokes: readonly Stroke[], width: number, least: number): Stroke[] {
  const a = inkArea(strokes, width);
  if (!a) return [];
  return contours(a.field, 0.5)
    .map((s) => simplify(s.map(([x, y]): Point => [x / a.res + a.x, y / a.res + a.y]), 0.3 / a.res))
    .filter((s) => strokeLength(s) > least);
}

/** Teile der Striche, die nicht unter der Tinte von `cover` (Breite `width`) liegen. */
export function outsideOf(strokes: readonly Stroke[], cover: readonly Stroke[], width: number, least: number): Stroke[] {
  const a = inkArea(cover, width);
  if (!a) return [...strokes];
  const hidden = ([x, y]: Point): boolean => {
    const px = Math.floor((x - a.x) * a.res);
    const py = Math.floor((y - a.y) * a.res);
    return px >= 0 && py >= 0 && px < a.field.w && py < a.field.h && a.field.data[py * a.field.w + px]! > 0.5;
  };
  return strokes.flatMap((s) => {
    const out: Stroke[] = [];
    let run: Stroke = [];
    for (const p of [...subdivide(s, 1 / a.res), null]) {
      if (p && !hidden(p)) run.push(p);
      else {
        if (strokeLength(run) >= least) out.push(simplify(run, 0.2 / a.res));
        run = [];
      }
    }
    return out;
  });
}
