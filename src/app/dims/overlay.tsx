import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from 'react';
import type { Paper, Point } from '../../engine/types.ts';
import { defineTexts, useLang, useTexts } from '../../i18n/index.ts';
import { useGesture } from '../../ui/context.tsx';
import { dimAt, dimKey, drag, drop, grab, holding, type Host, marksOf, pickTarget, targetAt } from './controller.ts';
import { useDims } from './state.ts';
import './dims.css';

const texts = defineTexts({ stage: { de: 'Maße auf dem Blatt', en: 'Dimensions on the sheet' } });

/** Liegt im einfachen Modus über dem Blatt: Maße hervorheben, setzen und verschieben. */
export default function DimsOverlay({ host, paper }: { host: Host; paper: Paper }) {
  const t = useTexts(texts);
  const lang = useLang();
  const state = useDims();
  const gesture = useGesture();
  const ref = useRef<SVGSVGElement>(null);
  const active = state.adding === host.key;
  useEffect(() => {
    if (active) ref.current?.focus({ preventScroll: true });
  }, [active]);
  const at = (e: PointerEvent): { p: Point; mm: number } => {
    const b = ref.current!.getBoundingClientRect();
    const mm = paper.w / b.width;
    return { p: [(e.clientX - b.left) * mm, (e.clientY - b.top) * mm], mm };
  };
  const reach = (e: PointerEvent): number => (e.pointerType === 'mouse' ? 8 : 16);
  const aim = (e: PointerEvent): void => {
    const { p, mm } = at(e);
    if (active) useDims.setState({ hover: targetAt(host, p, reach(e) * mm) });
    else useDims.setState({ lit: dimAt(host, p, reach(e) * mm)?.id ?? null });
  };
  const end = (e: PointerEvent, cancelled: boolean): void => {
    if (holding()) {
      drop();
      gesture(false);
    } else if (active && !cancelled) {
      aim(e);
      pickTarget(host);
    }
  };
  const { marks, label } = marksOf(host, lang);
  return (
    <>
      <svg
        ref={ref}
        className="dims-over"
        role="application"
        tabIndex={0}
        aria-label={t.stage}
        data-adding={active || undefined}
        viewBox={`0 0 ${paper.w} ${paper.h}`}
        style={!active && state.lit ? { cursor: 'grab', touchAction: 'none' } : undefined}
        onPointerMove={(e) => {
          const { p, mm } = at(e);
          if (holding()) drag(host, p, 3 * mm);
          else aim(e);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const { p, mm } = at(e);
          if (active) aim(e);
          else if (grab(host, p, reach(e) * mm)) {
            e.currentTarget.setPointerCapture(e.pointerId);
            gesture(true);
          } else useDims.setState({ picked: null });
        }}
        onPointerUp={(e) => end(e, false)}
        onPointerCancel={(e) => end(e, true)}
        onPointerLeave={() => holding() || useDims.setState({ lit: null, hover: null })}
        onKeyDown={(e: KeyboardEvent) => dimKey(host, e) && (e.preventDefault(), e.stopPropagation())}
      >
        {marks.map((m, i) => (
          <g key={i} data-tone={m.tone}>
            {m.dot ? <circle cx={m.dot[0]} cy={m.dot[1]} r={1.2} /> : m.strokes.map((s, k) => <polyline key={k} points={s.map((p) => p.join()).join(' ')} />)}
          </g>
        ))}
      </svg>
      {label && <span className="dims-label" style={{ left: `${(label.at[0] / paper.w) * 100}%`, top: `${(label.at[1] / paper.h) * 100}%` }}>{label.text}</span>}
    </>
  );
}
