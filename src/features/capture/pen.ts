import { create } from 'zustand';

/** Sobald ein Stift da war, zählt nur noch er: Finger und Handballen liegen dann bloß auf. */
export const usePen = create<{ seen: boolean }>(() => ({ seen: false }));

export interface Sample {
  x: number;
  y: number;
  /** Millisekunden, wie der Browser sie misst. */
  t: number;
  pressure: number;
}
export interface PenHandlers {
  /** Stelle in px ab der Ecke des Elements. `false`: Hier wird nicht geschrieben. */
  down(p: Sample): boolean;
  /** Alle Punkte seit dem letzten Aufruf, auch die zwischen zwei Bildern. */
  move(points: readonly Sample[]): void;
  up(): void;
  /** Der begonnene Strich war keiner: Handballen oder zweiter Finger. */
  cancel(): void;
}

/** Ab dieser Auflagefläche in px ist es keine Fingerspitze mehr. */
const PALM = 48;
const isPalm = (e: PointerEvent): boolean => e.pointerType === 'touch' && Math.max(e.width, e.height) > PALM;

/**
 * Schreiben mit Stift, Finger oder Maus. Ohne Umweg über React: Die Aufrufer zeichnen im selben Ereignis, damit die
 * Linie mit dem nächsten Bild da ist.
 */
export function listenPen(el: HTMLElement, on: PenHandlers): () => void {
  let active: { id: number; type: string; left: number; top: number } | null = null;
  const off = new AbortController();
  const at = (e: PointerEvent): Sample => ({ x: e.clientX - active!.left, y: e.clientY - active!.top, t: e.timeStamp, pressure: e.pressure });
  const stop = (keep: boolean): void => {
    if (!active) return;
    active = null;
    if (keep) on.up();
    else on.cancel();
  };
  const listen = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void): void => el.addEventListener(type, f, { signal: off.signal, passive: false });

  listen('pointerdown', (e) => {
    if ((e.target as Element).closest('button') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.pointerType === 'pen' && !usePen.getState().seen) usePen.setState({ seen: true });
    if (e.pointerType === 'touch' && (usePen.getState().seen || isPalm(e))) return;
    if (active) {
      // Der Stift verdrängt den Finger; ein zweiter Finger beendet den Strich, denn mit zweien schreibt niemand.
      const pen = e.pointerType === 'pen' && active.type !== 'pen';
      if (active.type === 'touch') stop(false);
      if (!pen) return;
    }
    const { left, top } = el.getBoundingClientRect();
    active = { id: e.pointerId, type: e.pointerType, left, top };
    if (!on.down(at(e))) {
      active = null;
      return;
    }
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Der Zeiger ist schon wieder weg; der Strich endet dann mit dem nächsten Ereignis.
    }
  });
  listen('pointermove', (e) => {
    if (e.pointerId !== active?.id) return;
    if (isPalm(e)) {
      stop(false);
      return;
    }
    const all = e.getCoalescedEvents?.() ?? [];
    on.move((all.length ? all : [e]).map(at));
  });
  listen('pointerup', (e) => e.pointerId === active?.id && stop(true));
  listen('pointercancel', (e) => e.pointerId === active?.id && stop(active.type !== 'touch'));
  // Safari zeigt sonst nach langem Aufliegen Lupe und Auswahl.
  listen('touchstart', (e) => !(e.target as Element).closest('button') && e.preventDefault());
  return () => off.abort();
}

/** Passt die Zeichenfläche an ihre Größe und die Pixeldichte an. */
export function inkContext(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  const dpr = devicePixelRatio || 1;
  const [pw, ph] = [Math.round(w * dpr), Math.round(h * dpr)];
  if (canvas.width !== pw || canvas.height !== ph) Object.assign(canvas, { width: pw, height: ph });
  // Ohne Warten auf den Bildaufbau der Seite, wo der Browser das kann.
  const ctx = canvas.getContext('2d', { desynchronized: true })!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = ctx.lineJoin = 'round';
  return ctx;
}
