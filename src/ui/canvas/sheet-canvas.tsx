import { createContext, type ReactNode, use, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { formatOf } from '../../i18n/format.ts';
import { useLang } from '../../i18n/index.ts';
import type { Point } from '../../engine/types.ts';
import { ACTUAL } from './camera.ts';
import type { SheetView, ViewProps } from './view.ts';

const ViewContext = createContext<SheetView | null>(null);
export const useView = (): SheetView => use(ViewContext)!;

/** Zoom als Zahl (1 = 100 %), auf ganze Prozent: Sonst zeichnete React bei jedem Bild neu. */
export const useZoom = (view: SheetView): number => useSyncExternalStore(view.subscribe, () => Math.round((view.camera.scale / ACTUAL) * 100) / 100);
/** Zeiger auf dem Blatt in Zehntelmillimetern, als Text „x|y“ verglichen. */
export function usePointer(view: SheetView): Point | null {
  const key = useSyncExternalStore(view.subscribe, () => (view.pointer ? view.pointer.map((v) => Math.round(v * 10) / 10).join('|') : ''));
  return key ? (key.split('|').map(Number) as Point) : null;
}

const isField = (el: Element | null): boolean => el !== null && (el.matches('input, textarea, select') || (el as HTMLElement).isContentEditable);

/**
 * Blatt auf dem Tisch. `view` gehört dem Aufrufer, damit Befehle wie „Einpassen“ es erreichen; Einfach und Pro
 * geben dieselbe herein. `children` liegen über der Tinte, meist als `Anchored`; `under` liegt auf dem Papier darunter.
 */
export function SheetCanvas({ view, label, under, children, className = '', ...props }: ViewProps & { view: SheetView; label: string; under?: ReactNode; children?: ReactNode; className?: string }) {
  const slot = useRef<HTMLDivElement>(null);
  const lang = useLang();
  useLayoutEffect(() => {
    view.setFormat((v, u = 'mm') => formatOf(lang).unit(formatOf(lang).number(v, 1), u));
    view.update(props);
  });
  useLayoutEffect(() => {
    slot.current!.prepend(view.host);
    const detach = view.attach();
    return () => {
      detach();
      view.host.remove();
    };
  }, [view]);
  useEffect(() => {
    const { host } = view;
    Object.assign(host, { ariaLabel: label });
    host.setAttribute('role', 'application');
  }, [view, label]);
  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    const over = (): boolean => view.host.matches(':hover') || document.activeElement === view.host;
    const key = (e: KeyboardEvent): void => {
      if (e.type === 'keydown') view.endClick();
      if (e.key === ' ' && over() && !isField(document.activeElement)) {
        e.preventDefault();
        if (e.type === 'keydown') view.setHand(true);
      }
      if (e.type === 'keyup' && e.key === ' ') view.setHand(false);
      const free = document.activeElement === document.body || document.activeElement === view.host;
      if (e.type === 'keydown' && e.key !== ' ' && !e.defaultPrevented && (free || e.key === 'Escape') && !isField(document.activeElement) && view.key(e)) e.preventDefault();
    };
    addEventListener('keydown', key, { signal });
    addEventListener('keyup', key, { signal });
    addEventListener('blur', () => view.setHand(false), { signal });
    const gesture = (e: Event): void => {
      e.preventDefault();
      if (e.type !== 'gestureend') view.pinchTrackpad(e.type === 'gesturestart' ? 'start' : 'change', (e as Event & { scale: number }).scale, e as MouseEvent);
    };
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) view.host.addEventListener(type, gesture, { signal, passive: false });
    return () => stop.abort();
  }, [view]);
  return (
    <ViewContext value={view}>
      <div ref={slot} className={`ui-canvas-slot ${className}`}>
        {under && createPortal(under, view.sheet)}
        {children}
      </div>
    </ViewContext>
  );
}

/** Bedienelement, das an einer Stelle des Blatts hängt (mm) und seine Größe behält. */
export function Anchored({ at, shift = [0, 0], children, className = '' }: { at: Point; /** Versatz in Anteilen der eigenen Größe, −0.5 = mittig. */ shift?: Point; children: ReactNode; className?: string }) {
  const view = useView();
  const ref = useRef<HTMLDivElement>(null);
  const [x, y] = at;
  const [sx, sy] = shift;
  useLayoutEffect(() => {
    const place = (): void => {
      const [px, py] = view.toScreen([x, y]);
      ref.current!.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px) translate(${sx * 100}%, ${sy * 100}%)`;
    };
    place();
    return view.subscribe(place);
  }, [view, x, y, sx, sy]);
  return (
    <div ref={ref} className={`ui-anchored ${className}`}>
      {children}
    </div>
  );
}
