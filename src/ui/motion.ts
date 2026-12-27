import { useSyncExternalStore } from 'react';

export type Duration = 'druck' | 'kurz' | 'mittel' | 'lang' | 'feder' | 'buchstabe' | 'bild';
export type Ease = 'ruhig' | 'hin' | 'weg' | 'feder' | 'feder-fest';

const read = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const memo = new Map<string, string>();
const token = (name: string): string => {
  let v = memo.get(name);
  if (!v) memo.set(name, (v = read(name)));
  return v;
};
/** Millisekunden aus `--dauer-*`; theme.css bleibt die einzige Quelle. Der Build kürzt 80ms zu .08s. */
export const ms = (d: Duration): number => {
  const v = token(`--dauer-${d}`);
  return Number.parseFloat(v) * (v.endsWith('ms') ? 1 : 1000);
};
export const ease = (e: Ease): string => token(`--ease-${e}`);

const query = (): MediaQueryList => matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = (): boolean => query().matches;
export const useReducedMotion = (): boolean =>
  useSyncExternalStore((f) => {
    const q = query();
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, reducedMotion);

type Frame = { transform?: string; opacity?: number; strokeDashoffset?: number };
interface Options {
  duration: Duration;
  ease: Ease;
  /** Ausgangslage. Ohne Angabe die, in der das Element gerade steht, auch mitten in einer Bewegung. */
  from?: Frame;
}

const running = new WeakMap<Element, Animation>();

/**
 * Bewegt ein Element an seinen Zielzustand. Läuft schon etwas, startet die neue Bewegung genau dort, wo die alte steht.
 * Mit weniger Bewegung wird aus dem Weg eine Überblendung am Ziel.
 */
export function animate(el: Element, to: Frame, { duration, ease: curve, from }: Options): Animation {
  const now = getComputedStyle(el);
  const start: Frame = from ?? Object.fromEntries(Object.keys(to).map((k) => [k, k === 'transform' ? (now.transform === 'none' ? 'translate(0)' : now.transform) : Number.parseFloat(now[k as 'opacity'])]));
  running.get(el)?.cancel();
  const reduced = reducedMotion();
  const moves = 'transform' in to || 'strokeDashoffset' in to;
  const frames: Keyframe[] = reduced && moves ? [{ ...to, opacity: from?.opacity ?? 0 }, { ...to, opacity: to.opacity ?? 1 }] : [start as Keyframe, to as Keyframe];
  const a = el.animate(frames, { duration: reduced ? ms('kurz') : ms(duration), easing: reduced ? 'linear' : ease(curve) });
  running.set(el, a);
  const done = (): void => void (running.get(el) === a && running.delete(el));
  a.finished.then(done, done);
  return a;
}

/** FLIP: Das Element liegt schon am neuen Platz und kommt sichtbar von `from` dorthin. */
export function glide(el: HTMLElement, from: DOMRect, options: { duration: Duration; ease: Ease; resize?: boolean }): Animation | null {
  running.get(el)?.cancel();
  const to = el.getBoundingClientRect();
  const [dx, dy] = [from.left - to.left, from.top - to.top];
  const [sx, sy] = options.resize && to.width && to.height ? [from.width / to.width, from.height / to.height] : [1, 1];
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return null;
  el.style.transformOrigin = '0 0';
  return animate(el, { transform: 'translate(0, 0) scale(1, 1)' }, { ...options, from: { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` } });
}

/** Zeichnet Pfade mit `pathLength="1"` von Anfang bis Ende. */
export function drawPath(path: SVGPathElement, duration: Duration = 'lang', curve: Ease = 'ruhig'): Animation {
  if (reducedMotion()) return animate(path, { opacity: 1 }, { duration: 'kurz', ease: 'ruhig', from: { opacity: 0 } });
  return animate(path, { strokeDashoffset: 0 }, { duration, ease: curve, from: { strokeDashoffset: 1.02 } });
}

/** Dieselben Federn wie `--ease-feder*`, aber mit Anfangsgeschwindigkeit: für Werte auf der Zeichenfläche. */
const SPRINGS = { feder: 0.66, 'feder-fest': 0.92 } as const;
const OMEGA = 21;
export class Spring {
  private x0 = 0;
  private v0 = 0;
  private start = 0;
  target: number;
  constructor(value: number) {
    this.target = value;
  }
  /** Neues Ziel; Lage und Geschwindigkeit gehen ohne Sprung weiter. */
  to(target: number, now: number, kind: keyof typeof SPRINGS = 'feder-fest', velocity?: number): void {
    const [x, v] = this.at(now);
    this.zeta = SPRINGS[kind];
    this.x0 = x - target;
    this.v0 = velocity ?? v;
    this.target = target;
    this.start = now;
  }
  set(value: number): void {
    this.target = value;
    this.x0 = this.v0 = 0;
  }
  private zeta: number = SPRINGS['feder-fest'];
  /** Wert und Geschwindigkeit (je Sekunde) zum Zeitpunkt in ms. */
  at(now: number): [value: number, velocity: number] {
    if (!this.x0 && !this.v0) return [this.target, 0];
    const t = Math.max(0, now - this.start) / 1000;
    const wd = OMEGA * Math.sqrt(1 - this.zeta ** 2);
    const decay = Math.exp(-this.zeta * OMEGA * t);
    const b = (this.v0 + this.zeta * OMEGA * this.x0) / wd;
    const [c, s] = [Math.cos(wd * t), Math.sin(wd * t)];
    const x = decay * (this.x0 * c + b * s);
    const v = decay * (wd * (b * c - this.x0 * s)) - this.zeta * OMEGA * x;
    if (t > 0.3 && Math.abs(x) < 1e-4 * Math.max(1, Math.abs(this.target)) && Math.abs(v) < 1e-2) this.set(this.target);
    return [this.target + x, v];
  }
  get resting(): boolean {
    return !this.x0 && !this.v0;
  }
}

/** Kurve als Funktion, für Bewegungen, die auf der Zeichenfläche gerechnet werden. Nur `ruhig`, `hin` und `weg`. */
export function easing(name: 'ruhig' | 'hin' | 'weg'): (t: number) => number {
  const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = (ease(name).match(/-?[\d.]+/g) ?? []).map(Number);
  const at = (a: number, b: number, u: number): number => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  return (t) => {
    if (t <= 0 || t >= 1) return Math.min(1, Math.max(0, t));
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < t) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
