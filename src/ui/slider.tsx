import { type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { useFormat } from '../i18n/format.ts';
import type { Forced } from './button.tsx';
import { useDrag, useGesture } from './context.tsx';
import { snapTo } from './field.tsx';

interface SliderBase extends Forced {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  digits?: number;
  unit?: string;
  /** Eigene Anzeige, etwa Worte statt Zahlen („wie von Hand“). */
  format?: (value: number) => string;
  disabled?: boolean;
}

function useSlider({ value, onChange, min, max, step = 1, digits, unit = '', format, disabled }: SliderBase) {
  const f = useFormat();
  const gesture = useGesture();
  const [dragging, setDragging] = useState(false);
  const shown = digits ?? Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const show = format ?? ((v: number): string => f.unit(f.number(v, shown), unit));
  const set = (v: number): void => onChange(Math.min(max, Math.max(min, snapTo(v, step, min))));
  const share = Math.min(1, Math.max(0, (value - min) / (max - min || 1)));

  const drag = useDrag<{ from: number; at: number; x: number; relative: boolean; box: DOMRect; grip: number }>({
    start(e: ReactPointerEvent<HTMLElement>) {
      if (disabled) return null;
      const box = e.currentTarget.getBoundingClientRect();
      const relative = (e.target as HTMLElement).closest('[data-relative]') !== null;
      e.currentTarget.focus({ preventScroll: true });
      setDragging(true);
      const grip = Number(e.currentTarget.dataset.grip ?? 0);
      if (!relative) set(min + ((e.clientX - box.left - grip / 2) / (box.width - grip)) * (max - min));
      return { from: value, at: value, x: e.clientX, relative, box, grip };
    },
    move(e, s) {
      if (s.relative) {
        // Auf der Zahl: feiner, unabhängig davon, wo der Griff steht.
        s.at += ((e.clientX - s.x) / s.box.width) * (max - min) * (e.shiftKey ? 2 : 0.5);
        s.x = e.clientX;
        set(s.at);
      } else set(min + ((e.clientX - s.box.left - s.grip / 2) / (s.box.width - s.grip)) * (max - min));
    },
    end(s, cancelled) {
      setDragging(false);
      if (cancelled) onChange(s.from);
    },
  });

  const onKeyDown = (e: KeyboardEvent): void => {
    if (disabled || e.metaKey || e.ctrlKey) return;
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (by) {
      if (!e.repeat) gesture(true);
      set(value + by * step * (e.shiftKey ? 10 : 1));
    } else if (e.key === 'Home') set(min);
    else if (e.key === 'End') set(max);
    else return;
    e.preventDefault();
  };
  return {
    show,
    share,
    dragging,
    set,
    props: {
      role: 'slider',
      tabIndex: disabled ? -1 : 0,
      'aria-valuemin': min,
      'aria-valuemax': max,
      'aria-valuenow': value,
      'aria-valuetext': show(value),
      'aria-disabled': disabled || undefined,
      'data-dragging': dragging || undefined,
      style: { '--p': share } as CSSProperties,
      onPointerDown: drag,
      onKeyDown,
      onKeyUp: (e: KeyboardEvent) => /^(Arrow|Page)/.test(e.key) && gesture(false),
    } as const,
  };
}

/**
 * Reglerfeld (Pro): Die ganze Zeile ist die Schiene. Klick springt, Ziehen auf der Zahl ändert relativ,
 * Doppelklick oder Enter öffnet die Eingabe.
 */
export function SliderField(p: SliderBase) {
  const { show, share, dragging, set, props } = useSlider(p);
  const f = useFormat();
  const root = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const [typing, setTyping] = useState(false);
  const [hidden, setHidden] = useState(false);
  // Steht der Griff unter der Beschriftung, stört er das Lesen.
  useLayoutEffect(() => {
    const el = root.current!;
    const label = name.current!;
    const check = (): void => {
      const at = share * (el.clientWidth - 2);
      setHidden(at < label.offsetLeft + label.offsetWidth + 4 && at > label.offsetLeft - 6);
    };
    // Auch nach dem Laden der Schrift und beim Ziehen der Leiste.
    const watch = new ResizeObserver(check);
    watch.observe(el);
    watch.observe(label);
    check();
    return () => watch.disconnect();
  }, [share, p.label]);
  const finish = (text: string | null): void => {
    const v = text === null ? null : f.parse(text);
    if (v !== null) set(v);
    setTyping(false);
    requestAnimationFrame(() => root.current?.focus({ preventScroll: true }));
  };
  return (
    <div
      {...(typing ? { style: props.style } : props)}
      ref={root}
      className="ui-slide"
      aria-label={typing ? undefined : p.label}
      data-hide-grip={hidden || undefined}
      data-disabled={p.disabled || undefined}
      data-force={p.force}
      onDoubleClick={() => !p.disabled && setTyping(true)}
      onKeyDown={(e) => {
        if (typing) return;
        if (e.key === 'Enter' && !p.disabled) {
          e.preventDefault();
          setTyping(true);
        } else props.onKeyDown(e);
      }}
    >
      <i />
      <span className="ui-name" ref={name}>
        {p.label}
      </span>
      {typing ? (
        <input
          autoFocus
          type="text"
          inputMode="decimal"
          aria-label={p.label}
          defaultValue={f.number(p.value, p.digits ?? Math.max(0, -Math.floor(Math.log10(p.step ?? 1) + 1e-9)))}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => typing && finish(e.currentTarget.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') finish(e.currentTarget.value);
            if (e.key === 'Escape') finish(null);
          }}
        />
      ) : (
        <span className="ui-value" data-relative>
          {show(p.value)}
        </span>
      )}
      {/* Bleibt zwischen den Enden des Reglers: Überstehend machte sie den Bereich breiter, auch unsichtbar. */}
      <span className="ui-bubble" style={{ transform: `translateX(${share * -100}%)`, left: `${share * 100}%` }} aria-hidden="true">
        {dragging || share > 0 ? show(p.value) : ''}
      </span>
    </div>
  );
}

/** Schieberegler (Einfach): Beschriftung oben, Worte an den Enden. */
export function Slider({ ends, ...p }: SliderBase & { ends?: readonly [string, string] }) {
  const { show, props } = useSlider(p);
  const id = useId();
  return (
    <div className="ui-slider" data-disabled={p.disabled || undefined}>
      <span className="ui-name" id={id}>
        {p.label}
      </span>
      <span className="ui-value">{show(p.value)}</span>
      <div {...props} className="ui-track" data-grip={14} aria-labelledby={id} data-force={p.force}>
        <i />
        <b />
      </div>
      {ends && (
        <div className="ui-ends" aria-hidden="true">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      )}
    </div>
  );
}
