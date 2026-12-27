import { type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTexts } from '../i18n/index.ts';
import { announce, useGesture } from './context.tsx';
import { glide, ms, ease, reducedMotion } from './motion.ts';
import { texts } from './texts.ts';

interface Drag {
  /** Zeilenhöhe beim Greifen. */
  h: number;
  id: string;
  from: number;
  to: number;
  /** Über die Tastatur gegriffen: Pfeile verschieben. */
  keyboard: boolean;
}

type How = 'only' | 'add' | 'range';
const how = (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): How => (e.metaKey || e.ctrlKey ? 'add' : e.shiftKey ? 'range' : 'only');

export interface RowState {
  lifted: boolean;
  selected: boolean;
}

/**
 * Liste zum Umordnen. Ziehen: Die Zeile klebt am Zeiger, die anderen rücken nach, sobald ihre Mitte überschritten ist.
 * Tastatur: Leertaste greift, Pfeile verschieben, Escape bricht ab. `tree` zeichnet die Liste als `treegrid` aus,
 * weil Ebenenzeilen eigene Knöpfe enthalten.
 */
export function ReorderList<T extends { id: string }>({ label, items, onReorder, selected = [], onSelect, onActivate, tall, tree, render, className = '' }: {
  label: string;
  items: readonly T[];
  onReorder: (ids: string[]) => void;
  selected?: readonly string[];
  /** `add`: ⌘-Klick, `range`: Umschalt-Klick. */
  onSelect?: (id: string, how: How) => void;
  /** Eingabetaste oder Doppelklick, etwa zum Umbenennen. */
  onActivate?: (id: string) => void;
  tall?: boolean;
  tree?: boolean;
  render: (item: T, state: RowState) => ReactNode;
  className?: string;
}) {
  const t = useTexts(texts);
  const gesture = useGesture();
  const list = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const before = useRef(new Map<string, DOMRect>());
  const dropped = useRef<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [focused, setFocused] = useState<string | null>(null);

  const order = items.map((i) => i.id);
  const key = order.join('\n');

  // Neue Reihenfolge, egal ob gezogen oder widerrufen: Jede Zeile kommt von dort, wo sie eben noch zu sehen war.
  useLayoutEffect(() => {
    for (const [id, el] of rows.current) {
      const from = before.current.get(id);
      el.style.transition = 'none';
      el.style.transform = '';
      if (from) glide(el, from, { duration: 'feder', ease: id === dropped.current ? 'feder' : 'feder-fest' });
    }
    dropped.current = null;
    before.current.clear();
    const at = rows.current;
    const memory = before.current;
    return () => {
      // Lage im Moment des Wechsels, samt laufender Bewegung.
      for (const [id, el] of at) if (el.isConnected) memory.set(id, el.getBoundingClientRect());
    };
  }, [key]);

  const height = (): number => rows.current.get(order[0]!)?.offsetHeight ?? 31;
  /** Schiebt die übrigen Zeilen zur Seite, solange gezogen wird. */
  const shift = useCallback((d: Drag, h: number, ids: readonly string[]) => {
    ids.forEach((id, i) => {
      if (id === d.id) return;
      const el = rows.current.get(id);
      if (!el) return;
      const by = i > d.from && i <= d.to ? -h : i < d.from && i >= d.to ? h : 0;
      el.style.transition = reducedMotion() ? 'none' : `transform ${ms('feder')}ms ${ease('feder-fest')}`;
      el.style.transform = by ? `translateY(${by}px)` : '';
    });
  }, []);
  const clear = (): void => {
    for (const el of rows.current.values()) {
      el.style.transition = '';
      el.style.transform = '';
    }
  };

  const finish = (d: Drag, cancelled: boolean): void => {
    const next = order.filter((id) => id !== d.id);
    next.splice(d.to, 0, d.id);
    setDrag(null);
    if (cancelled || d.to === d.from) {
      const rects = [...rows.current].map(([id, el]) => [id, el, el.getBoundingClientRect()] as const);
      clear();
      for (const [id, el, from] of rects) glide(el, from, { duration: 'feder', ease: id === d.id ? 'feder' : 'feder-fest' });
      if (cancelled && d.keyboard) announce(t.dropCancelled);
      return;
    }
    dropped.current = d.id;
    if (d.keyboard) announce(t.dropped(d.to + 1, order.length));
    onReorder(next);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>, id: string, index: number): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, a, [data-no-drag]') !== null) return;
    const row = e.currentTarget;
    const scroller = row.closest<HTMLElement>('.ui-panel-body, .ui-scroll');
    const h = height();
    const { pointerId, pointerType } = e;
    const y0 = e.clientY;
    const scroll0 = scroller?.scrollTop ?? 0;
    let y = y0;
    let live: Drag | null = null;
    let frame = 0;

    const follow = (): void => {
      const d = live!;
      const by = y - y0 + (scroller?.scrollTop ?? 0) - scroll0;
      const limited = Math.max(-d.from * h - 6, Math.min((order.length - 1 - d.from) * h + 6, by));
      row.style.transform = `translateY(${limited}px) scale(1.03)`;
      const to = Math.max(0, Math.min(order.length - 1, d.from + Math.round(limited / h)));
      if (to !== d.to) {
        live = { ...d, to };
        shift(live, h, order);
        setDrag(live);
      }
    };
    const autoScroll = (): void => {
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        const over = y < box.top + 24 ? y - box.top - 24 : y > box.bottom - 24 ? y - box.bottom + 24 : 0;
        if (over) {
          scroller.scrollTop += Math.max(-12, Math.min(12, over / 2));
          follow();
        }
      }
      frame = requestAnimationFrame(autoScroll);
    };
    const lift = (): void => {
      live = { id, from: index, to: index, h, keyboard: false };
      row.setPointerCapture(pointerId);
      row.style.transition = 'none';
      gesture(true);
      setDrag(live);
      follow();
      frame = requestAnimationFrame(autoScroll);
    };
    // Finger: erst halten, sonst lässt sich die Liste nicht mehr scrollen.
    const hold = pointerType === 'touch' ? setTimeout(lift, 300) : undefined;
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== pointerId) return;
      y = ev.clientY;
      if (live) follow();
      else if (Math.abs(y - y0) > 4) {
        if (hold === undefined) lift();
        else stop(true);
      }
    };
    const stop = (cancelled: boolean): void => {
      clearTimeout(hold);
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
      removeEventListener('keydown', escape, true);
      row.removeEventListener('touchmove', still);
      if (live) {
        finish(live, cancelled);
        gesture(false);
      }
    };
    const up = (ev: PointerEvent): void => {
      if (ev.pointerId !== pointerId) return;
      // Ist die Liste seit dem Drücken weitergerückt, trifft der Klick keine Zeile mehr. Es gilt die gedrückte.
      if (!live && pointerType === 'mouse' && !row.contains(ev.target as Node)) onSelect?.(id, how(ev));
      stop(false);
    };
    const cancel = (ev: PointerEvent): void => void (ev.pointerId === pointerId && stop(true));
    const escape = (ev: globalThis.KeyboardEvent): void => {
      if (ev.key === 'Escape' && live) {
        ev.stopPropagation();
        stop(true);
      }
    };
    const still = (ev: TouchEvent): void => void (live && ev.preventDefault());
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    addEventListener('keydown', escape, true);
    row.addEventListener('touchmove', still, { passive: false });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>, id: string, index: number): void => {
    if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey) return;
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    const h = height();
    if (drag?.keyboard) {
      if (step) {
        const to = Math.max(0, Math.min(order.length - 1, drag.to + step));
        const next = { ...drag, to };
        const el = rows.current.get(drag.id)!;
        el.style.transition = reducedMotion() ? 'none' : `transform ${ms('mittel')}ms ${ease('ruhig')}`;
        el.style.transform = `translateY(${(to - drag.from) * h}px) scale(1.03)`;
        shift(next, h, order);
        setDrag(next);
        announce(t.moved(to + 1, order.length));
      } else if (e.key === ' ' || e.key === 'Enter') finish(drag, false);
      else if (e.key === 'Escape' || e.key === 'Tab') finish(drag, true);
      if (e.key !== 'Tab') e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === ' ') {
      const d = { id, from: index, to: index, h, keyboard: true };
      rows.current.get(id)!.style.transform = 'scale(1.03)';
      setDrag(d);
      announce(t.grabbed(index + 1, order.length));
    } else if (e.key === 'Enter' && onActivate) onActivate(id);
    else if (step && order[index + step]) {
      rows.current.get(order[index + step]!)?.focus();
      onSelect?.(order[index + step]!, e.shiftKey ? 'range' : 'only');
    } else if (e.key === 'ArrowRight') e.currentTarget.querySelector('button')?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const tabStop = focused && order.includes(focused) ? focused : (selected.find((id) => order.includes(id)) ?? order[0]);
  return (
    <div ref={list} className={`ui-reorder ${className}`} role={tree ? 'treegrid' : 'list'} aria-label={label} aria-multiselectable={tree || undefined}>
      {drag && drag.to !== drag.from && <i className="ui-gap" style={{ transform: `translateY(${(drag.to > drag.from ? drag.to + 1 : drag.to) * drag.h}px)` }} />}
      {items.map((item, i) => {
        const state = { lifted: drag?.id === item.id, selected: selected.includes(item.id) };
        return (
          <div
            key={item.id}
            ref={(el) => {
              if (el) rows.current.set(item.id, el);
              else rows.current.delete(item.id);
            }}
            className="ui-row"
            role={tree ? 'row' : 'listitem'}
            aria-level={tree ? 1 : undefined}
            aria-selected={tree ? state.selected : undefined}
            aria-description={t.reorderHelp}
            tabIndex={item.id === tabStop ? 0 : -1}
            data-tall={tall || undefined}
            data-lifted={state.lifted || undefined}
            style={{ '--i': i } as CSSProperties}
            onFocus={() => setFocused(item.id)}
            onPointerDown={(e) => onPointerDown(e, item.id, i)}
            onClick={(e) => (e.target as HTMLElement).closest('button, input') === null && onSelect?.(item.id, how(e))}
            onDoubleClick={(e) => (e.target as HTMLElement).closest('button, input') === null && onActivate?.(item.id)}
            onKeyDown={(e) => onKeyDown(e, item.id, i)}
          >
            {tree ? <div role="gridcell" className="contents">{render(item, state)}</div> : render(item, state)}
          </div>
        );
      })}
    </div>
  );
}
