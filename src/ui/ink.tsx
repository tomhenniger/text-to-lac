import { type CSSProperties, useEffect, useMemo, useRef } from 'react';
import { type Box, bbox, strokeLength } from '../engine/geometry.ts';
import type { Stroke } from '../engine/types.ts';
import { drawPath, ms, reducedMotion } from './motion.ts';
import { BRAND, WORDMARK } from './wordmark.ts';

const n = (v: number): string => String(Math.round(v * 100) / 100);
/** Striche als Pfad für kleine Zeichnungen. Viele Striche gehören auf die Zeichenfläche oder in `InkReveal`. */
export const pathData = (strokes: readonly Stroke[]): string => strokes.map((s) => `M${s.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`).join('');

export interface InkGroup {
  strokes: readonly Stroke[];
  color?: string;
  /** Stiftbreite in mm. */
  width: number;
}

const frame = (groups: readonly InkGroup[], pad: number, box?: Box): string => {
  const b = box ?? bbox(groups.flatMap((g) => g.strokes as Stroke[])) ?? { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  return [b.minX - pad, b.minY - pad, b.maxX - b.minX + 2 * pad, b.maxY - b.minY + 2 * pad].map(n).join(' ');
};

/** Echte Striche als SVG: Schriftproben, Vorschaubilder, Buchstaben. Ohne `label` nur Schmuck. */
export function Ink({ groups, box, pad = 1, label, className, style }: { groups: readonly InkGroup[]; box?: Box; pad?: number; label?: string; className?: string; style?: CSSProperties }) {
  const view = useMemo(() => frame(groups, pad, box), [groups, pad, box]);
  return (
    <svg viewBox={view} className={className} style={style} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {groups.map((g, i) => (
        <path key={i} className="ui-line" d={pathData(g.strokes)} stroke={g.color ?? 'currentColor'} strokeWidth={g.width} />
      ))}
    </svg>
  );
}

export const Wordmark = ({ height = 22, width = 1.5 }: { height?: number; width?: number }) => (
  <svg height={height} viewBox={WORDMARK.viewBox} role="img" aria-label={BRAND}>
    <path className="ui-line" stroke="currentColor" strokeWidth={width} d={WORDMARK.d} />
  </svg>
);

/** Haken, der sich beim Erscheinen zeichnet. */
export function DrawnCheck({ size = 16, className = '' }: { size?: number; className?: string }) {
  const path = useRef<SVGPathElement>(null);
  useEffect(() => void drawPath(path.current!), []);
  return (
    <svg className={`ui-icon ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path ref={path} className="ui-draw" pathLength={1} d="M4 12.5c2 1.600 3.600 3.300 5 5.500C12 12.500 15.500 8.500 20.500 5.500" strokeWidth={36 / size} />
    </svg>
  );
}

/** Striche, die sich nachschreiben, wenn sich `play` ändert: erfasster Buchstabe, Unterschrift. */
export function WrittenInk({ strokes, width, color = 'currentColor', play, className }: { strokes: readonly Stroke[]; width: number; color?: string; play?: unknown; className?: string }) {
  const g = useRef<SVGGElement>(null);
  useEffect(() => {
    const paths = [...g.current!.querySelectorAll('path')];
    if (reducedMotion()) {
      for (const p of paths) drawPath(p);
      return;
    }
    const total = strokes.reduce((sum, s) => sum + strokeLength(s), 0) || 1;
    let at = 0;
    const running = paths.map((p, i) => {
      const duration = (ms('buchstabe') * strokeLength(strokes[i]!)) / total;
      const a = p.animate([{ strokeDashoffset: 1.02 }, { strokeDashoffset: 0 }], { duration, delay: at, fill: 'backwards' });
      at += duration;
      return a;
    });
    return () => running.forEach((a) => a.cancel());
  }, [strokes, play]);
  return (
    <g ref={g} className={className}>
      {strokes.map((s, i) => (
        <path key={i} className="ui-line ui-draw" pathLength={1} d={pathData([s])} stroke={color} strokeWidth={width} />
      ))}
    </g>
  );
}

/**
 * Zeichnung, die sich Strich für Strich aufbaut: lange Linien zuerst, dann kleine, mit `inOrder` in Schreibrichtung. Nach 1,6 s steht alles, egal wie
 * viele Striche es sind. Neue Striche fangen von vorn an, ein Abbruch zeigt sofort das fertige Bild. Mit `still` steht es
 * ohne Aufbau da, etwa während jemand am Regler zieht.
 */
export function InkReveal({ groups, box, inOrder = false, still = false, onDone, label, className = '' }: { groups: readonly InkGroup[]; box: Box; inOrder?: boolean; still?: boolean; onDone?: () => void; label?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  useEffect(() => void (done.current = onDone));
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const all = groups.flatMap((g) => g.strokes.map((s) => ({ s, g, length: strokeLength(s as Stroke), at: 0 })));
    if (!inOrder) all.sort((a, b) => b.length - a.length);
    // Der Reihe nach heißt: gleiches Tempo, einer nach dem anderen.
    const total = all.reduce((sum, i) => sum + i.length, 0) || 1;
    let sum = 0;
    const before = all.map((i) => (sum += i.length) - i.length);
    const limit = ms('bild');
    const shape = (): void => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      const dpr = devicePixelRatio;
      Object.assign(el, { width: Math.round(w * dpr), height: Math.round(h * dpr) });
      const scale = Math.min(w / (box.maxX - box.minX), h / (box.maxY - box.minY)) * dpr;
      ctx.setTransform(scale, 0, 0, scale, -box.minX * scale, -box.minY * scale);
      ctx.lineCap = ctx.lineJoin = 'round';
    };
    const draw = (item: (typeof all)[number], share: number): void => {
      const to = Math.min(item.s.length - 1, Math.ceil(share * (item.s.length - 1)));
      if (to <= item.at) return;
      ctx.strokeStyle = item.g.color ?? getComputedStyle(el).color;
      ctx.lineWidth = item.g.width;
      ctx.beginPath();
      ctx.moveTo(...item.s[item.at]!);
      for (let i = item.at + 1; i <= to; i++) ctx.lineTo(...item.s[i]!);
      ctx.stroke();
      item.at = to;
    };
    const finish = (): void => {
      for (const i of all) i.at = 0;
      for (const i of all) draw(i, 1);
    };
    shape();
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      shape();
      cancelAnimationFrame(frameId);
      finish();
    });
    if (still || reducedMotion() || !all.length) {
      finish();
      if (!still) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms('mittel') });
      done.current?.();
      observer.observe(el);
      return () => observer.disconnect();
    }
    const size = Math.max(box.maxX - box.minX, box.maxY - box.minY);
    const start = performance.now();
    const step = (now: number): void => {
      const t = now - start;
      all.forEach((item, i) => {
        if (item.at === item.s.length - 1) return;
        const duration = inOrder ? (item.length / total) * limit : ms('kurz') + Math.min(420, (item.length / size) * 900);
        const from = inOrder ? (before[i]! / total) * limit : (limit - duration) * (i / all.length) ** 0.85;
        if (t > from) draw(item, Math.min(1, (t - from) / duration));
      });
      if (t < limit) frameId = requestAnimationFrame(step);
      else {
        for (const i of all) draw(i, 1);
        done.current?.();
        observer.observe(el);
      }
    };
    frameId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [groups, box, inOrder, still]);
  return <canvas ref={canvas} className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

/** Stiftfarbe als kleines Quadrat mit Papierrand. */
export const InkChip = ({ color }: { color: string }) => <span className="ui-chip" style={{ '--ink': color } as CSSProperties} aria-hidden="true" />;
/** Ein Strich in echter Farbe und spürbarer Breite. */
export const StrokeChip = ({ color, width }: { color: string; width: number }) => <span className="ui-stroke-chip" style={{ '--ink': color, '--w': `${Math.max(1.5, width * 3.2)}px` } as CSSProperties} aria-hidden="true" />;
