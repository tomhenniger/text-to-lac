import { useLayoutEffect, useRef } from 'react';
import { animate, glide, reducedMotion } from './motion.ts';

/**
 * Die Marke hinter dem gewählten Element. Sie fährt von dort los, wo sie gerade steht, auch mitten in der Bewegung.
 * Steht als erstes Kind in einer Gruppe, deren gewähltes Kind `aria-checked="true"` trägt.
 */
export function Marker({ value }: { value: unknown }) {
  const ref = useRef<HTMLElement>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const mark = ref.current!;
    const group = mark.parentElement!;
    const place = (): boolean => {
      const el = group.querySelector<HTMLElement>(':scope > [aria-checked="true"]');
      mark.hidden = !el;
      if (!el) return false;
      Object.assign(mark.style, { left: `${el.offsetLeft}px`, top: `${el.offsetTop}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px` });
      return true;
    };
    const from = mark.getBoundingClientRect();
    const was = placed.current;
    placed.current = place();
    if (was && placed.current) {
      if (reducedMotion()) animate(mark, { opacity: 1 }, { duration: 'kurz', ease: 'ruhig', from: { opacity: 0 } });
      else glide(mark, from, { duration: 'mittel', ease: 'hin', resize: true });
    }
    // Schrift geladen, Sprache gewechselt, Breite geändert: ohne Bewegung nachrücken.
    const observer = new ResizeObserver(() => void place());
    for (const child of group.children) if (child !== mark) observer.observe(child);
    return () => observer.disconnect();
  }, [value]);
  return <i ref={ref} className="ui-mark" aria-hidden="true" />;
}
