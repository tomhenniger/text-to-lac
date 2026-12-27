import { type ComponentProps, type ReactNode, useId } from 'react';
import type { Forced, Size } from './button.tsx';
import { Tip } from './button.tsx';
import { moveFocus, useDensity } from './context.tsx';
import { Icon, type IconName } from './icon.tsx';
import { Marker } from './marker.tsx';

export interface Option<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
  /** Nur das Symbol zeigen, `label` wird Hinweistext. */
  iconOnly?: boolean;
  disabled?: boolean;
  force?: Forced['force'];
}
interface ChoiceProps<V extends string> {
  /** Name der Gruppe für Screenreader. */
  label: string;
  value: V;
  onChange: (value: V) => void;
}

const radioKeys = (e: React.KeyboardEvent<HTMLElement>): void => moveFocus(e)?.click();

/** Umschalter zwischen wenigen Möglichkeiten. Die Marke fährt zur Wahl. */
export function Segmented<V extends string>({ label, value, onChange, options, size, full }: ChoiceProps<V> & { options: readonly Option<V>[]; size?: Size; full?: boolean }) {
  const density = useDensity();
  return (
    <div className="ui-seg" role="radiogroup" aria-label={label} data-size={size ?? (density === 'pro' ? 'sm' : 'lg')} data-full={full || undefined} onKeyDown={radioKeys}>
      <Marker value={value} />
      {options.map((o) => {
        const on = o.value === value;
        const button = (
          <button key={o.value} type="button" role="radio" aria-checked={on} aria-label={o.iconOnly ? o.label : undefined} tabIndex={on ? 0 : -1} disabled={o.disabled} data-icon-only={o.iconOnly || undefined} data-force={o.force} onClick={() => on || onChange(o.value)}>
            {o.icon && <Icon name={o.icon} size={density === 'pro' ? 16 : 18} />}
            {!o.iconOnly && o.label}
          </button>
        );
        return o.iconOnly ? (
          <Tip key={o.value} text={o.label}>
            {button}
          </Tip>
        ) : (
          button
        );
      })}
    </div>
  );
}

interface CheckedProps extends Omit<ComponentProps<'button'>, 'onChange'>, Forced {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** Schalter für etwas, das sofort gilt. `inline` stellt ihn vor die Beschriftung (Optionsleiste). */
export function Switch({ checked, onChange, inline, hint, force, children, ...rest }: CheckedProps & { inline?: boolean; hint?: string }) {
  return (
    <button type="button" className="ui-switch" role="switch" aria-checked={checked} data-inline={inline || undefined} data-force={force} onClick={() => onChange(!checked)} {...rest}>
      <span>
        {children}
        {hint && <span className="ui-hint">{hint}</span>}
      </span>
      <i />
    </button>
  );
}

export function Checkbox({ checked, onChange, force, children, ...rest }: CheckedProps) {
  return (
    <button type="button" className="ui-check" role="checkbox" aria-checked={checked} data-force={force} onClick={() => onChange(!checked)} {...rest}>
      <span className="ui-box">
        <Icon name="haken" size={12} />
      </span>
      {children}
    </button>
  );
}

/** Auswahlpunkte untereinander. */
export function RadioGroup<V extends string>({ label, value, onChange, options }: ChoiceProps<V> & { options: readonly Option<V>[] }) {
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={radioKeys}>
      {options.map((o) => (
        <button key={o.value} type="button" className="ui-check" data-row role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} disabled={o.disabled} data-force={o.force} onClick={() => onChange(o.value)}>
          <span className="ui-dot" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Auswahl im einfachen Modus: Zeilen mit eigenem Inhalt (Schriftprobe, Vorschau), die gewählte bekommt einen Ring.
 * `children` baut den Inhalt; der Name für Screenreader kommt aus `label` der Möglichkeit.
 */
export function OptionList<V extends string, O extends Option<V>>({ label, value, onChange, options, className = '', children }: ChoiceProps<V> & { options: readonly O[]; className?: string; children?: (option: O) => ReactNode }) {
  const has = options.some((o) => o.value === value);
  return (
    <div className={`ui-options ${className}`} role="radiogroup" aria-label={label} onKeyDown={radioKeys}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} aria-label={children ? o.label : undefined} tabIndex={o.value === value || (!has && i === 0) ? 0 : -1} disabled={o.disabled} data-force={o.force} onClick={() => onChange(o.value)}>
          {children ? children(o) : <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

export interface ToolItem extends Option<string> {
  icon: IconName;
  shortcut?: string;
  /** Hat Unterwerkzeuge; zeigt die kleine Ecke. */
  more?: boolean;
}

/** Werkzeugleiste. `null` ist ein Trennstrich. */
export function Tools({ label, value, onChange, items, children }: ChoiceProps<string> & { items: readonly (ToolItem | null)[]; children?: ReactNode }) {
  const id = useId();
  return (
    <div className="ui-tools" role="radiogroup" aria-orientation="vertical" aria-label={label} onKeyDown={(e) => moveFocus(e, '.ui-tool:not(:disabled)')}>
      <Marker value={value} />
      {items.map((t, i) =>
        t ? (
          <Tip key={t.value} text={t.label} shortcut={t.shortcut} side="right">
            <button type="button" className="ui-tool" role="radio" aria-checked={t.value === value} aria-label={t.label} aria-keyshortcuts={t.shortcut} tabIndex={t.value === value ? 0 : -1} disabled={t.disabled} data-more={t.more || undefined} onClick={() => onChange(t.value)}>
              <Icon name={t.icon} size={18} />
            </button>
          </Tip>
        ) : (
          <hr key={`${id}${i}`} />
        ),
      )}
      {children}
    </div>
  );
}
