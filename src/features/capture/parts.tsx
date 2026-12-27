import { useCallback, useRef, useState } from 'react';
import { useTexts } from '../../i18n/index.ts';
import { Icon } from '../../ui/icon.tsx';
import { usePen } from './pen.ts';
import { texts } from './write-texts.ts';

export function PenState() {
  const t = useTexts(texts);
  const seen = usePen((s) => s.seen);
  return (
    <span className="ui-quiet cap-pen" role="status">
      <Icon name="stift" size={18} />
      {seen ? t.penSeen : t.anyPen}
    </span>
  );
}

/** Innenmaß eines Elements in px, folgt jeder Größenänderung. */
export function useSize(): [{ w: number; h: number }, (el: HTMLElement | null) => void] {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const watch = useRef<ResizeObserver>(null);
  const ref = useCallback((el: HTMLElement | null) => {
    watch.current?.disconnect();
    if (!el) return;
    const measure = (): void => {
      const s = getComputedStyle(el);
      const next = { w: el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), h: el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) };
      setSize((old) => (old.w === next.w && old.h === next.h ? old : next));
    };
    watch.current = new ResizeObserver(measure);
    watch.current.observe(el);
    measure();
  }, []);
  return [size, ref];
}
