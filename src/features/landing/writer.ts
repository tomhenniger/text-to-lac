import { strokeLength } from '../../engine/geometry.ts';
import type { FontFace } from '../../engine/font/face.ts';
import { chaikin } from '../../engine/generators/common.ts';
import { newTextLayer } from '../../engine/text/defaults.ts';
import { layoutText } from '../../engine/text/layout.ts';
import type { Point, Stroke } from '../../engine/types.ts';
import { pathData } from '../../ui/ink.tsx';
import { easing, ms, reducedMotion } from '../../ui/motion.ts';

/** Blatt der Bühne in mm; auf dem Telefon hochkanter. `sizes`: größte Versalhöhe ohne und mit Umbruch. */
export interface Format {
  w: number;
  h: number;
  pad: number;
  sizes: readonly [whole: number, wrapped: number];
  least: number;
  /** Ruheplatz des Stifts, so weit am Rand, wie das Fenster Platz lässt. */
  park: () => Point;
}
export const WIDE: Format = { w: 320, h: 124, pad: 24, sizes: [26, 19], least: 12, park: () => (innerWidth >= 1400 ? [316, 94] : [298, 84]) };
export const TALL: Format = { w: 150, h: 138, pad: 11, sizes: [15, 15], least: 10, park: () => [143, 104] };

/** Setzt den Text so groß, wie er aufs Blatt passt. Eigene Zeilen bleiben ganz, solange das gut lesbar ist. */
export function compose(text: string, face: FontFace, f: Format): { strokes: Stroke[]; missing: string[] } {
  const set = (size: number, width: number | null) => layoutText(newTextLayer(text, face, { size, width, lineHeight: 1.98, seed: 11 }), face);
  const room = f.w - 2 * f.pad;
  const fits = (l: ReturnType<typeof set>): boolean => l.h <= f.h - 34 && l.lines.every((r) => r.width <= room + 2);
  let size = f.sizes[0];
  let layout = set(size, null);
  while (!fits(layout) && size >= f.least) layout = set((size -= 0.5), null);
  if (!fits(layout)) {
    size = f.sizes[1];
    layout = set(size, room);
    while (!fits(layout) && size > 5) layout = set((size -= 0.5), room);
  }
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const s of layout.strokes) for (const [x, y] of s) [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
  // Die Schriften sind für Zeilenhöhe gezeichnet; so groß wie hier sähe man ihre Ecken.
  const [dx, dy] = [(f.w - left - right) / 2, (f.h - top - bottom) / 2 - 3];
  return { strokes: layout.strokes.map((s) => chaikin(s.map(([x, y]): Point => [x + dx, y + dy]), 2, false)), missing: layout.missing };
}

interface Line {
  d: string;
  el: SVGPathElement;
  points: Stroke;
  length: number;
}
/** Tempo in mm je Sekunde; lange Texte sind trotzdem nach etwa vier Sekunden fertig. */
const SPEED = 170;
const LIFTED = 3;

/** Der Stift auf der Bühne: schreibt, was neu ist, und lässt stehen, was schon richtig dasteht. */
export class Writer {
  private lines: Line[] = [];
  /** Strich in Arbeit und wie weit er ist. */
  private at = 0;
  private done = 0;
  private pen: Point;
  private frame = 0;
  private last = 0;
  private speed = SPEED;
  private readonly ink: SVGGElement;
  private readonly carriage: SVGSVGElement;
  private readonly rail: SVGSVGElement;
  private readonly format: Format;
  constructor(ink: SVGGElement, carriage: SVGSVGElement, rail: SVGSVGElement, format: Format) {
    [this.ink, this.carriage, this.rail, this.format] = [ink, carriage, rail, format];
    this.pen = format.park();
    this.move(this.pen);
  }

  write(strokes: readonly Stroke[], fresh = false): void {
    const next = strokes.filter((s) => s.length > 1).map((points) => ({ points, d: pathData([points]) }));
    let keep = 0;
    while (!fresh && keep < this.at && keep < next.length && this.lines[keep]!.d === next[keep]!.d) keep++;
    for (const l of this.lines.splice(keep)) l.el.remove();
    for (const { points, d } of next.slice(keep)) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const length = strokeLength(points);
      el.setAttribute('d', d);
      el.style.strokeDasharray = `${length + 1}`;
      this.ink.append(el);
      this.lines.push({ d, el, points, length });
      this.show(this.lines.at(-1)!, 0);
    }
    this.at = keep;
    this.done = 0;
    cancelAnimationFrame(this.frame);
    if (reducedMotion()) {
      for (const l of this.lines) this.show(l, l.length);
      this.at = this.lines.length;
      this.move(this.format.park());
      return;
    }
    this.speed = Math.max(SPEED, this.lines.slice(this.at).reduce((sum, l) => sum + l.length, 0) / 4);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }
  stop(): void {
    cancelAnimationFrame(this.frame);
    this.ink.replaceChildren();
    this.lines = [];
  }

  private show(l: Line, length: number): void {
    l.el.style.visibility = length > 0 ? 'visible' : 'hidden';
    l.el.style.strokeDashoffset = `${Math.max(0, l.length + (length < l.length ? 1 : 0) - length)}`;
  }
  private move(p: Point): void {
    this.pen = p;
    // Beide liegen als eigene Ebenen über der Tinte, so groß wie das Blatt: Anteile davon sind Stellen darauf.
    const [x, y] = [`${((p[0] / this.format.w) * 100).toFixed(3)}%`, `${((p[1] / this.format.h) * 100).toFixed(3)}%`];
    this.carriage.style.transform = `translate(${x}, ${y})`;
    this.rail.style.transform = `translate(0, ${y})`;
  }
  private readonly step = (now: number): void => {
    const time = Math.min(100, now - this.last) / 1000;
    this.last = now;
    let way = this.speed * time;
    while (way > 0 && this.at < this.lines.length) {
      const l = this.lines[this.at]!;
      if (!this.done) {
        const [dx, dy] = [l.points[0]![0] - this.pen[0], l.points[0]![1] - this.pen[1]];
        const distance = Math.hypot(dx, dy);
        const reach = way * LIFTED;
        if (distance > reach) {
          this.move([this.pen[0] + (dx / distance) * reach, this.pen[1] + (dy / distance) * reach]);
          break;
        }
        way -= distance / LIFTED;
      }
      const step = Math.min(way + 1e-6, l.length - this.done);
      this.done += step;
      way -= step;
      this.show(l, this.done);
      this.move(along(l.points, this.done));
      if (this.done >= l.length - 1e-6) {
        this.show(l, l.length);
        this.at++;
        this.done = 0;
      }
    }
    if (this.at < this.lines.length) this.frame = requestAnimationFrame(this.step);
    else this.home(now);
  };
  /** Fertig: Der Stift fährt an den Rand und gibt das Blatt frei. */
  private home(start: number): void {
    const [from, to, curve, duration] = [this.pen, this.format.park(), easing('ruhig'), ms('lang')];
    const step = (now: number): void => {
      const t = Math.max(0, now - start) / duration;
      const k = curve(t);
      this.move([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]);
      if (t < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}

function along(points: Stroke, length: number): Point {
  let rest = length;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d > 0 && rest <= d) return [a[0] + ((b[0] - a[0]) * rest) / d, a[1] + ((b[1] - a[1]) * rest) / d];
    rest -= d;
  }
  return points.at(-1)!;
}
