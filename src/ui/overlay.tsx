import { Dialog as Di, Popover as P } from 'radix-ui';
import { type ReactElement, type ReactNode, useRef } from 'react';
import { useDensity } from './context.tsx';

/** Fläche neben einem Knopf, etwa die Stiftwahl. Alles darin gilt sofort. */
export function Popover({ label, trigger, open, onOpenChange, side = 'bottom', align = 'start', width, flush, children }: { label: string; trigger: ReactElement; open?: boolean; onOpenChange?: (open: boolean) => void; side?: 'top' | 'right' | 'bottom' | 'left'; align?: 'start' | 'center' | 'end'; width?: number; /** Inhalt bis an den Rand. */ flush?: boolean; children: ReactNode }) {
  const density = useDensity();
  return (
    <P.Root {...(open !== undefined && { open })} {...(onOpenChange && { onOpenChange })}>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal>
        <P.Content className="ui-popover" aria-label={label} side={side} align={align} sideOffset={6} collisionPadding={8} data-density={density} data-flush={flush || undefined} style={{ width }}>
          {children}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

// Safari gibt Knöpfen beim Klick keinen Fokus. Wer den Dialog geöffnet hat, steht dann hier.
let pressed: HTMLElement | null = null;
addEventListener('pointerdown', (e) => void (pressed = (e.target as Element).closest('button')), true);

/** Nur für Fragen, die nicht am Ort gehen: Verlust, Übernahme, Fehler der ganzen Anwendung. */
export function Dialog({ title, open, onClose, children, actions, width }: { title: string; open: boolean; onClose: () => void; children: ReactNode; actions?: ReactNode; width?: number }) {
  const density = useDensity();
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Di.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Di.Portal>
        <Di.Overlay className="ui-shade" />
        <Di.Content className="ui-dialog" style={width ? { width: `min(${width}px, 100vw - 32px)` } : undefined} data-density={density} aria-describedby={undefined} onOpenAutoFocus={() => void (opener.current = document.activeElement === document.body ? pressed : (document.activeElement as HTMLElement))} onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}>
          <Di.Title>{title}</Di.Title>
          <div className="mt-2">{children}</div>
          {actions && <div className="ui-actions">{actions}</div>}
        </Di.Content>
      </Di.Portal>
    </Di.Root>
  );
}
