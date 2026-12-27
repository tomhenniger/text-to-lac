import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Box } from '../../engine/geometry.ts';
import type { Violation } from '../../engine/output/guard.ts';
import type { Paper } from '../../engine/types.ts';
import { useFormat } from '../../i18n/format.ts';
import { useTexts } from '../../i18n/index.ts';
import { useSettings } from '../../store/settings.ts';
import { IconButton } from '../../ui/button.tsx';
import { Segmented } from '../../ui/choice.tsx';
import { InkChip } from '../../ui/ink.tsx';
import { Timeline } from '../../ui/parts.tsx';
import { SimulationCanvas } from './draw.ts';
import type { Plan, Step } from './plan.ts';
import { texts } from './texts.ts';

/** So lange bleibt der Kopf stehen, wenn ein anderer Stift kommt. Zeigt die Reihenfolge, nicht das Verhalten des Druckers. */
const HOLD = 1100;
const SPEEDS = ['1', '10', '50'] as const;

/** Blatt auf der Maschine mit Zeitleiste. Anfangs steht das fertige Bild da; abgespielt wird nur auf Wunsch. */
export function Simulation({ plan, paper, area, violations, nameOf }: { plan: Plan; paper: Paper; area: Box; violations: readonly Violation[]; nameOf: (s: Step) => string }) {
  const t = useTexts(texts);
  const f = useFormat();
  const theme = useSettings((s) => s.theme);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picture = useRef<SimulationCanvas | null>(null);
  const { duration } = plan.line;
  const [seconds, setSeconds] = useState<number | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>('10');
  const [playing, setPlaying] = useState(false);
  const [next, setNext] = useState<Step | null>(null);
  const time = Math.min(duration, seconds ?? duration);
  const clock = useRef(time);
  useLayoutEffect(() => void (clock.current = time));
  const blocked = violations.length > 0;

  const scene = useMemo(() => ({ plan, paper, area, violations, label: t.area(f.number(300), f.number(255)) }), [plan, paper, area, violations, t, f]);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const p = (picture.current ??= new SimulationCanvas(el));
    const show = (): void => {
      p.set(scene);
      p.draw(clock.current);
    };
    show();
    const watch = new ResizeObserver(show);
    watch.observe(el);
    // Farben stehen in theme.css und wechseln mit dem Thema.
    const themed = new MutationObserver(show);
    themed.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => {
      watch.disconnect();
      themed.disconnect();
    };
  }, [scene, theme]);
  useLayoutEffect(() => picture.current?.draw(time), [time, scene]);

  useEffect(() => {
    if (!playing || blocked) return;
    let last = performance.now();
    let until = 0;
    let frame = 0;
    const step = (now: number): void => {
      frame = requestAnimationFrame(step);
      const dt = Math.max(0, now - last) / 1000;
      last = now;
      if (now < until) return;
      if (until) setNext(null);
      until = 0;
      const from = clock.current;
      let to = from + dt * Number(speed);
      const change = plan.steps.findIndex((s, i) => i > 0 && from < s.from && to >= s.from);
      if (change > 0) {
        to = plan.steps[change]!.from;
        until = now + HOLD;
        setNext(plan.steps[change]!);
      }
      clock.current = Math.min(duration, to);
      setSeconds(clock.current);
      if (to >= duration) setPlaying(false);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      setNext(null);
    };
  }, [playing, speed, plan, duration, blocked]);

  const seek = (to: number): void => {
    setSeconds(to);
    setNext(null);
  };
  const gap = duration * 0.006;
  const parts = plan.steps.map((s, i) => ({ color: s.pen?.color ?? 'var(--color-linie-stark)', label: nameOf(s), from: s.from + (i ? gap : 0), to: Math.max(s.from + gap * 2, s.to) }));
  return (
    <div className="ex-stage">
      <div className="ex-view">
        <canvas ref={canvas} role="img" aria-label={t.stage} />
        {next && (
          <div className="ex-next" role="status">
            {next.pen && <InkChip color={next.pen.color} />}
            {t.next(nameOf(next))}
          </div>
        )}
      </div>
      {!blocked && (
        <div className="ex-bar ui-edge" data-side="bottom">
          <div className="ex-play">
            <IconButton icon="start" label={t.start} size="lg" onClick={() => seek(0)} />
            <IconButton
              icon={playing ? 'pause' : 'play'}
              label={playing ? t.pause : t.play}
              size="lg"
              variant="outline"
              onClick={() => {
                if (!playing && time >= duration) {
                  clock.current = 0;
                  setSeconds(0);
                }
                setPlaying(!playing);
              }}
            />
          </div>
          <span className="ui-num ex-clock">
            {f.clock(time)} <span className="ui-quiet">/ {f.clock(duration)}</span>
          </span>
          <Timeline parts={parts} duration={duration} value={time} onChange={seek} />
          <Segmented label={t.speed} value={speed} onChange={setSpeed} options={SPEEDS.map((v) => ({ value: v, label: `${v}×` }))} />
        </div>
      )}
    </div>
  );
}
