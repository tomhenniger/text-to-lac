import { Tooltip as T } from 'radix-ui';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { useLang } from '../i18n/index.ts';
import { useDensity } from './context.tsx';
import { Icon, type IconName } from './icon.tsx';
import { formatShortcut } from './shortcut.ts';

export type Size = 'sm' | 'md' | 'lg';
/** Zeigt auf der Bausteinseite einen Zustand, den sonst der Zeiger auslöst. */
export interface Forced {
  force?: 'hover' | 'active' | 'focus' | undefined;
}

export function Kbd({ keys }: { keys: string }) {
  const lang = useLang();
  return <kbd className="ui-kbd">{formatShortcut(keys, lang)}</kbd>;
}

/** Hinweistext nach 500 ms, im Pro-Modus an jedem Symbol. */
export function Tip({ text, shortcut, side = 'bottom', children }: { text: string; shortcut?: string | undefined; side?: 'top' | 'right' | 'bottom' | 'left'; children: ReactElement }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content className="ui-tip" side={side} sideOffset={6} collisionPadding={8}>
          {text}
          {shortcut && <Kbd keys={shortcut} />}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
export const TipProvider = ({ children }: { children: ReactNode }) => (
  <T.Provider delayDuration={500} skipDelayDuration={300}>
    {children}
  </T.Provider>
);

interface ButtonProps extends Omit<ComponentProps<'button'>, 'size'>, Forced {
  variant?: 'primary' | 'outline' | 'ghost';
  tone?: 'danger' | undefined;
  size?: Size;
  icon?: IconName | undefined;
  /** Symbol hinter dem Text, etwa der Pfeil einer Auswahl. */
  iconEnd?: IconName;
  full?: boolean;
}

/** Hauptknopf (`primary`, einer je Bildschirm), Nebenknopf (`outline`), Knopf ohne Rand (`ghost`). */
export function Button({ variant = 'outline', tone, size, icon, iconEnd, full, force, className = '', children, ...rest }: ButtonProps) {
  const density = useDensity();
  const s = size ?? (density === 'pro' ? 'sm' : 'md');
  const px = s === 'sm' ? 16 : 18;
  return (
    <button type="button" className={`ui-btn ${className}`} data-variant={variant} data-tone={tone} data-size={s} data-full={full || undefined} data-force={force} {...rest}>
      {icon && <Icon name={icon} size={px} />}
      {children}
      {iconEnd && <Icon name={iconEnd} size={s === 'sm' ? 14 : 16} />}
    </button>
  );
}

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'children'>, Forced {
  icon: IconName;
  /** Name für Hinweistext und Screenreader. */
  label: string;
  shortcut?: string | undefined;
  size?: Size;
  variant?: 'ghost' | 'outline';
  /** Eingerastet, etwa „Seitenverhältnis halten“. */
  pressed?: boolean;
  tipSide?: 'top' | 'right' | 'bottom' | 'left';
}

export function IconButton({ icon, label, shortcut, size, variant = 'ghost', pressed, force, tipSide, className = '', ...rest }: IconButtonProps) {
  const density = useDensity();
  const s = size ?? (density === 'pro' ? 'sm' : 'md');
  return (
    <Tip text={label} shortcut={shortcut} side={tipSide ?? 'bottom'}>
      <button type="button" className={`ui-btn ${className}`} data-variant={variant} data-size={s} data-icon-only aria-label={label} aria-pressed={pressed} data-force={force} {...rest}>
        <Icon name={icon} size={s === 'sm' ? 16 : 18} />
      </button>
    </Tip>
  );
}
