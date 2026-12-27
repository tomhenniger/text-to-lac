import { type CSSProperties, type ReactNode, useRef, useState } from 'react';
import type { Point } from '../engine/types.ts';
import { useFormat } from '../i18n/format.ts';
import { useTexts } from '../i18n/index.ts';
import { IconButton } from './button.tsx';
import { useDrag, useGesture } from './context.tsx';
import { Icon } from './icon.tsx';
import { cornerTexts, type Place, placeTexts, texts } from './texts.ts';

/** Wo man im Ablauf ist. Erledigtes trägt einen Haken. */
/** Schritte eines Ablaufs. Mit `onGo` führt ein erledigter Schritt dorthin zurück. */
export function Steps({ steps, current, onGo }: { steps: readonly string[]; current: number; onGo?: (step: number) => void }) {
  const t = useTexts(texts);
  return (
    <ol className="ui-steps" aria-label={t.steps}>
      {steps.map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined}>
          {i < current ? <Icon name="haken" size={16} /> : <span className="ui-num">{i + 1}</span>}
          {i < current && onGo ? (
            <button type="button" onClick={() => onGo(i)}>
              {s}
            </button>
          ) : (
            s
          )}
          {i < current && <span className="ui-sr">{t.done}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Zoom im einfachen Modus. */
export function Zoomer({ zoom, onIn, onOut, onFit }: { zoom: number; onIn: () => void; onOut: () => void; onFit: () => void }) {
  const t = useTexts(texts);
  const f = useFormat();
  return (
    <div className="ui-zoomer" role="group" aria-label={t.zoom}>
      <IconButton icon="minus" label={t.zoomOut} size="md" onClick={onOut} />
      <span>{f.percent(zoom)}</span>
      <IconButton icon="plus" label={t.zoomIn} size="md" onClick={onIn} />
      <IconButton icon="einpassen" label={t.fit} size="md" onClick={onFit} />
    </div>
  );
}

const PLACES = Object.keys(placeTexts) as Place[];
const ALIGN = ['start', 'center', 'end'] as const;

/** Neun Felder auf einem Blatt im echten Seitenverhältnis. Pfeiltasten gehen in beide Richtungen. */
export function NineGrid({ value, onChange, ratio }: { value: Place | null; onChange: (place: Place) => void; ratio: number }) {
  const t = useTexts(texts);
  const names = useTexts(placeTexts);
  const at = value ? PLACES.indexOf(value) : 0;
  return (
    <div
      className="ui-nine"
      role="radiogroup"
      aria-label={t.place}
      style={{ aspectRatio: ratio }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = at + step;
        if (next < 0 || next > 8 || (Math.abs(step) === 1 && Math.floor(next / 3) !== Math.floor(at / 3))) return;
        onChange(PLACES[next]!);
        (e.currentTarget.children[next] as HTMLElement).focus();
      }}
    >
      {PLACES.map((p, i) => (
        <button key={p} type="button" role="radio" aria-checked={p === value} aria-label={names[p]} title={names[p]} tabIndex={i === at ? 0 : -1} style={{ justifyItems: ALIGN[i % 3], alignContent: ALIGN[Math.floor(i / 3)] }} onClick={() => onChange(p)}>
          <i />
          <i />
          <i />
        </button>
      ))}
    </div>
  );
}

/** Vorher und nachher mit Trennlinie. Pfeiltasten in Schritten von 2 %. */
export function Compare({ before, after, beforeLabel, afterLabel, ratio, className = '' }: { before: ReactNode; after: ReactNode; beforeLabel: string; afterLabel: string; ratio: number; className?: string }) {
  const t = useTexts(texts);
  const root = useRef<HTMLDivElement>(null);
  const [p, setP] = useState(0.46);
  const at = (x: number): void => {
    const b = root.current!.getBoundingClientRect();
    setP(Math.min(1, Math.max(0, (x - b.left) / b.width)));
  };
  const drag = useDrag<true>({
    start(e) {
      at(e.clientX);
      return true;
    },
    move: (e) => at(e.clientX),
  });
  return (
    <div ref={root} className={`ui-compare ${className}`} style={{ '--p': p, aspectRatio: ratio } as CSSProperties} onPointerDown={drag}>
      <div>{after}</div>
      <div className="ui-before">{before}</div>
      <div
        className="ui-grip"
        role="slider"
        tabIndex={0}
        aria-label={t.compare}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 100)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -0.02, ArrowRight: 0.02 }[e.key];
          if (!step) return;
          e.preventDefault();
          setP((v) => Math.min(1, Math.max(0, v + step)));
        }}
      >
        <span>
          <Icon name="tausch" size={18} className="rotate-90" />
        </span>
      </div>
      <div className="ui-tags">
        <span>{beforeLabel}</span>
        <span>{afterLabel}</span>
      </div>
    </div>
  );
}

export interface TimelinePart {
  color: string;
  label: string;
  from: number;
  to: number;
}
/** Zeitleiste der Simulation: ein Abschnitt je Stift, dazwischen die Lücke für den Wechsel. Zeiten in Sekunden. */
export function Timeline({ parts, duration, value, onChange }: { parts: readonly TimelinePart[]; duration: number; value: number; onChange: (time: number) => void }) {
  const t = useTexts(texts);
  const f = useFormat();
  const root = useRef<HTMLDivElement>(null);
  const share = duration ? value / duration : 0;
  const at = (x: number): void => {
    const b = root.current!.getBoundingClientRect();
    onChange(Math.min(duration, Math.max(0, ((x - b.left) / b.width) * duration)));
  };
  const drag = useDrag<true>({
    start(e) {
      e.currentTarget.focus({ preventScroll: true });
      at(e.clientX);
      return true;
    },
    move: (e) => at(e.clientX),
  });
  const part = parts.find((p) => value >= p.from && value <= p.to);
  return (
    <div
      ref={root}
      className="ui-timeline"
      role="slider"
      tabIndex={0}
      aria-label={t.time}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(value)}
      aria-valuetext={[f.clock(value), part?.label].filter(Boolean).join(', ')}
      style={{ '--p': share } as CSSProperties}
      onPointerDown={drag}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
        const to = e.key === 'Home' ? 0 : e.key === 'End' ? duration : step ? value + step * (e.shiftKey ? 10 : 1) : null;
        if (to === null) return;
        e.preventDefault();
        onChange(Math.min(duration, Math.max(0, to)));
      }}
    >
      {parts.map((p, i) => (
        <span key={i} className="ui-part" title={p.label} style={{ '--ink': p.color, left: `${(p.from / duration) * 100}%`, width: `${((p.to - p.from) / duration) * 100}%` } as CSSProperties} />
      ))}
      <span className="ui-rest" />
      <span className="ui-head" />
    </div>
  );
}

export type Quad = [Point, Point, Point, Point];
const CORNERS = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const;

/**
 * Vier Ecken auf einem Foto (0..1, oben links im Uhrzeigersinn). Beim Ziehen zeigt eine Lupe die Stelle fünffach.
 * Pfeiltasten verschieben um einen Bildpunkt der Anzeige, mit Umschalt um zehn.
 */
export function Corners({ src, ratio, value, onChange, uncertain, grid, label, className = '' }: { src: string; ratio: number; value: Quad; onChange: (corners: Quad) => void; uncertain?: boolean; /** Raster im Viereck, als Pfad in Hundertsteln des Bilds; die Umgebung wird dann dunkler. */ grid?: string; label: string; className?: string }) {
  const names = useTexts(cornerTexts);
  const gesture = useGesture();
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<{ i: number; w: number; h: number } | null>(null);
  const zoomInto = (i: number): void => setActive({ i, w: root.current!.clientWidth, h: root.current!.clientHeight });
  const move = (i: number, x: number, y: number): void => onChange(value.map((p, k) => (k === i ? [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))] : p)) as Quad);
  const drag = useDrag<{ i: number; dx: number; dy: number; box: DOMRect }>({
    start(e) {
      const i = Number(e.currentTarget.dataset.corner);
      const box = root.current!.getBoundingClientRect();
      zoomInto(i);
      return { i, dx: value[i]![0] - (e.clientX - box.left) / box.width, dy: value[i]![1] - (e.clientY - box.top) / box.height, box };
    },
    move: (e, s) => move(s.i, (e.clientX - s.box.left) / s.box.width + s.dx, (e.clientY - s.box.top) / s.box.height + s.dy),
    end: () => setActive(null),
  });
  const line = `M${value.map(([x, y]) => `${x * 100} ${y * 100}`).join('L')}Z`;
  const stroke = uncertain ? 'var(--color-warnung)' : 'var(--color-akzent)';
  return (
    <div ref={root} className={`ui-corners ${className}`} data-uncertain={uncertain || undefined} style={{ aspectRatio: ratio }}>
      <img src={src} alt={label} draggable={false} />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {grid !== undefined && (
          <>
            <path d={`M0 0H100V100H0Z${line}`} fill="#0c0e0d" fillOpacity={0.5} fillRule="evenodd" />
            <path d={grid} fill="none" stroke={stroke} strokeWidth={1} opacity={0.55} vectorEffect="non-scaling-stroke" />
          </>
        )}
        <path d={line} fill="none" stroke={stroke} strokeWidth={2} strokeDasharray={uncertain ? '6 5' : undefined} vectorEffect="non-scaling-stroke" />
      </svg>
      {value.map(([x, y], i) => (
        <button
          key={i}
          type="button"
          className="ui-corner"
          data-corner={i}
          aria-label={names[CORNERS[i]!]}
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          onPointerDown={drag}
          onBlur={() => setActive(null)}
          onKeyUp={(e) => e.key.startsWith('Arrow') && gesture(false)}
          onKeyDown={(e) => {
            const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
            if (!d) return;
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) gesture(true);
            zoomInto(i);
            const by = e.shiftKey ? 10 : 1;
            move(i, x + (d[0]! * by) / root.current!.clientWidth, y + (d[1]! * by) / root.current!.clientHeight);
          }}
        />
      ))}
      {active && <Loupe src={src} point={value[active.i]!} line={line} stroke={stroke} w={active.w} h={active.h} />}
    </div>
  );
}

const LOUPE = 5;
function Loupe({ src, point: [x, y], line, stroke, w, h }: { src: string; point: Point; line: string; stroke: string; w: number; h: number }) {
  const [px, py] = [x * w, y * h];
  // Immer neben der Ecke, zur Bildmitte hin.
  const at = { left: px + (px < w / 2 ? 118 : -118), top: py + (py < h / 2 ? 104 : -104) };
  const place = { width: w * LOUPE, height: h * LOUPE, transform: `translate(${76 - px * LOUPE}px, ${76 - py * LOUPE}px)`, maxWidth: 'none', position: 'absolute', transformOrigin: '0 0' } as const;
  return (
    <div className="ui-loupe" style={at} aria-hidden="true">
      <img src={src} alt="" style={place} />
      <svg style={place} viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d={line} fill="none" stroke={stroke} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <svg viewBox="-76 -76 152 152">
        <path d="M-9 0h18M0-9v18" stroke="var(--color-papier)" strokeWidth={4} strokeLinecap="round" />
        <path d="M-9 0h18M0-9v18" stroke={stroke} strokeWidth={2} strokeLinecap="round" />
      </svg>
    </div>
  );
}
