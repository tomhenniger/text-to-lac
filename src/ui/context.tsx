import { createContext, type ReactNode, use, useCallback, useLayoutEffect, useRef } from 'react';

/** Dichte der Bedienung: Pro 26 px hoch, Einfach 36 und 44. Bausteine lesen sie selbst. */
export type Density = 'pro' | 'simple';
const DensityContext = createContext<Density>('pro');
export const DensityProvider = ({ value, children }: { value: Density; children: ReactNode }) => (
  <DensityContext value={value}>
    <div data-density={value} style={{ display: 'contents' }}>
      {children}
    </div>
  </DensityContext>
);
export const useDensity = (): Density => use(DensityContext);

/** Meldet Anfang und Ende einer Geste. Die App hält damit den Schritt im Verlauf offen (`holdStep`). */
const GestureContext = createContext<(active: boolean) => void>(() => undefined);
export const GestureProvider = GestureContext;
export const useGesture = (): ((active: boolean) => void) => use(GestureContext);

/** Verfolgt einen Zeiger vom Drücken bis zum Loslassen. Escape und Abbruch melden `cancelled`. */
export function useDrag<T>(handlers: { start(e: React.PointerEvent<HTMLElement>): T | null; move(e: PointerEvent, state: T): void; end?(state: T, cancelled: boolean): void }) {
  const gesture = useGesture();
  const ref = useRef(handlers);
  useLayoutEffect(() => void (ref.current = handlers));
  return useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const el = e.currentTarget;
      const state = ref.current.start(e);
      if (state === null) return;
      const { pointerId } = e;
      try {
        el.setPointerCapture(pointerId);
      } catch {
        // Der Zeiger ist schon wieder weg.
      }
      gesture(true);
      const move = (ev: PointerEvent): void => {
        if (ev.pointerId === pointerId) ref.current.move(ev, state);
      };
      const stop = (cancelled: boolean): void => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', cancel);
        removeEventListener('keydown', key, true);
        ref.current.end?.(state, cancelled);
        gesture(false);
      };
      const up = (ev: PointerEvent): void => {
        if (ev.pointerId === pointerId) stop(false);
      };
      const cancel = (ev: PointerEvent): void => {
        if (ev.pointerId === pointerId) stop(true);
      };
      const key = (ev: KeyboardEvent): void => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        stop(true);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', cancel);
      addEventListener('keydown', key, true);
    },
    [gesture],
  );
}

let region: HTMLElement | null = null;
/** Sagt etwas über den Screenreader an, ohne den Fokus zu bewegen. */
export function announce(message: string): void {
  if (!region) {
    region = document.createElement('div');
    region.className = 'ui-sr';
    region.setAttribute('aria-live', 'assertive');
    document.body.append(region);
  }
  region.textContent = '';
  requestAnimationFrame(() => region && (region.textContent = message));
}

/** Pfeiltasten in einer Gruppe (Umschalter, Werkzeuge, Auswahl): bewegt den Fokus und meldet das neue Element. */
export function moveFocus(e: React.KeyboardEvent<HTMLElement>, selector = 'button:not(:disabled)'): HTMLElement | null {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)];
  const i = items.indexOf(e.target as HTMLElement);
  if (i < 0) return null;
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : step ? (i + step + items.length) % items.length : -1;
  if (next < 0) return null;
  e.preventDefault();
  items[next]!.focus();
  return items[next]!;
}
