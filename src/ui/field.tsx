import { type ComponentProps, type ReactNode, useId, useRef, useState } from 'react';
import { useFormat } from '../i18n/format.ts';
import { useTexts } from '../i18n/index.ts';
import type { Forced, Size } from './button.tsx';
import { useDensity, useDrag, useGesture } from './context.tsx';
import { texts } from './texts.ts';

interface FieldProps extends Omit<ComponentProps<'input'>, 'size'>, Forced {
  /** Steht leise vor dem Wert im Feld. Ohne sichtbaren Namen `aria-label` setzen. */
  label?: string;
  end?: ReactNode;
  size?: Size;
  /** Satz unter dem Feld; färbt den Rand. */
  error?: string | null | undefined;
}

export function Field({ label, end, size, error, force, className = '', ...rest }: FieldProps) {
  const density = useDensity();
  const id = useId();
  return (
    <div className={className}>
      <label className="ui-field" data-size={size ?? (density === 'pro' ? 'sm' : 'lg')} data-invalid={error ? '' : undefined} data-disabled={rest.disabled || undefined} data-force={force}>
        {label && <span className="ui-name">{label}</span>}
        <input type="text" autoComplete="off" spellCheck={false} aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined} {...rest} />
        {end && <span className="ui-end ui-quiet">{end}</span>}
      </label>
      {error && (
        <p className="ui-error" id={id} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export interface NumberFieldProps extends Forced {
  label: string;
  /** Kurz im Feld, etwa „X“; `label` bleibt der volle Name. */
  short?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  digits?: number;
  unit?: string;
  disabled?: boolean;
  size?: Size;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Auf den Schritt gerundet, ohne Rechenreste wie 0,30000000000000004. */
export const snapTo = (v: number, step: number, min = 0): number => Number((min + Math.round((v - min) / step) * step).toFixed(6));

/**
 * Zahlenfeld: seitlich ziehen ändert den Wert, Klick öffnet die Eingabe. Pfeile ein Schritt, mit Umschalt zehn.
 * Beim Ziehen gilt Umschalt mal zehn, Alt ein Zehntel.
 */
export function NumberField({ label, short, value, onChange, min = -Infinity, max = Infinity, step = 1, digits = 1, unit = '', disabled, size, force }: NumberFieldProps) {
  const f = useFormat();
  const t = useTexts(texts);
  const density = useDensity();
  const gesture = useGesture();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const show = (v: number): string => f.unit(f.number(v, digits), unit);
  const bound = (v: number): string => f.unit(f.number(v, Number.isInteger(v) ? 0 : digits), unit);

  const parsed = draft === null ? value : f.parse(draft);
  const error = parsed === null ? t.notANumber : draft === null ? null : parsed < min ? t.atLeast(bound(min)) : parsed > max ? t.atMost(bound(max)) : null;

  const commit = (): void => {
    if (draft === null) return;
    if (!error && parsed !== null && show(parsed) !== show(value)) onChange(parsed);
    setDraft(null);
  };
  const nudge = (by: number): void => {
    const next = clamp(Number(((draft === null ? value : (parsed ?? value)) + by).toFixed(6)), min, max);
    onChange(next);
    if (draft !== null) setDraft(show(next));
  };

  const scrub = useDrag<{ x: number; from: number; at: number; moved: boolean }>({
    start(e) {
      if (disabled || document.activeElement === input.current) return null;
      e.preventDefault();
      return { x: e.clientX, from: value, at: value, moved: false };
    },
    move(e, s) {
      if (!s.moved && Math.abs(e.clientX - s.x) < 3) return;
      if (!s.moved) {
        s.moved = true;
        setDragging(true);
      }
      s.at += (e.clientX - s.x) * step * 0.5 * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
      s.x = e.clientX;
      onChange(clamp(snapTo(s.at, e.altKey ? step / 10 : step), min, max));
    },
    end(s, cancelled) {
      setDragging(false);
      if (cancelled) onChange(s.from);
      else if (!s.moved) input.current?.focus();
    },
  });

  return (
    <div>
      <div className="ui-field" data-align="right" data-scrub={disabled ? undefined : ''} data-size={size ?? (density === 'pro' ? 'sm' : 'lg')} data-dragging={dragging || undefined} data-invalid={error ? '' : undefined} data-disabled={disabled || undefined} data-force={force} onPointerDown={scrub} onMouseDown={(e) => document.activeElement !== input.current && e.preventDefault()}>
        <span className="ui-name" aria-hidden="true">
          {short ?? label}
        </span>
        <input
          ref={input}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          role="spinbutton"
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={Number.isFinite(min) ? min : undefined}
          aria-valuemax={Number.isFinite(max) ? max : undefined}
          aria-valuetext={show(value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          disabled={disabled}
          value={draft ?? show(value)}
          onFocus={(e) => {
            setDraft(show(value));
            const el = e.currentTarget;
            requestAnimationFrame(() => document.activeElement === el && el.select());
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyUp={(e) => e.key.startsWith('Arrow') && gesture(false)}
          onKeyDown={(e) => {
            const by = { ArrowUp: step, ArrowDown: -step }[e.key];
            if (by) {
              e.preventDefault();
              if (!e.repeat) gesture(true);
              nudge(by * (e.shiftKey ? 10 : 1));
            } else if (e.key === 'Enter') {
              // Das Verlassen übernimmt den Wert. Beides zusammen würde ihn zweimal anwenden.
              if (!error) e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              setDraft(null);
              const el = e.currentTarget;
              // Erst den alten Wert zeigen, dann verlassen: Sonst übernimmt `onBlur` den Entwurf.
              requestAnimationFrame(() => el.blur());
            }
          }}
        />
      </div>
      {error && (
        <p className="ui-error" id={id} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Mehrzeiliges Textfeld, `rows` ganze Zeilen hoch. */
export function TextArea({ rows = 6, className = '', ...rest }: ComponentProps<'textarea'> & { rows?: number }) {
  return (
    <div className={`ui-area ${className}`} data-disabled={rest.disabled || undefined} style={{ '--rows': rows } as React.CSSProperties}>
      <textarea spellCheck={false} {...rest} />
    </div>
  );
}
