import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { erase } from '../../engine/edit.ts';
import { mapStrokes } from '../../engine/geometry.ts';
import type { Point, Stroke } from '../../engine/types.ts';
import { useTexts } from '../../i18n/index.ts';
import { Button, IconButton } from '../../ui/button.tsx';
import { Segmented } from '../../ui/choice.tsx';
import { inkContext, listenPen } from './pen.ts';
import { texts } from './review-texts.ts';

const [W, H, BASE, CAP] = [376, 288, 186, 116];
const RUB = 0.09;

/**
 * Ein großes Kästchen zum Neuschreiben oder Ausbessern eines Zeichens. Striche in Versalhöhen ab der Grundlinie, y nach
 * unten, wie im Übungsblatt.
 */
export function Pad({ char, start, onDone, onCancel }: { char: string; start: readonly Stroke[]; onDone: (strokes: Stroke[]) => void; onCancel: () => void }) {
  const t = useTexts(texts);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [past, setPast] = useState<readonly (readonly Stroke[])[]>([start]);
  const [tool, setTool] = useState<'pen' | 'rubber'>('pen');
  const strokes = past.at(-1)!;
  const live = useRef({ strokes, tool });
  const current = useRef<Point[]>([]);

  const paint = (shown: readonly Stroke[]): void => {
    const ctx = inkContext(canvas.current!, W, H);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = getComputedStyle(canvas.current!).color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (const s of shown)
      s.forEach(([x, y], i) => {
        if (i) ctx.lineTo(x * CAP, BASE + y * CAP);
        else ctx.moveTo(x * CAP, BASE + y * CAP);
        if (s.length === 1) ctx.lineTo(x * CAP, BASE + y * CAP);
      });
    ctx.stroke();
  };
  useLayoutEffect(() => {
    live.current = { strokes, tool };
    paint(current.current.length && tool === 'pen' ? [...strokes, current.current] : strokes);
  });
  useEffect(() => {
    const el = canvas.current!;
    const at = (p: { x: number; y: number }): Point => {
      const k = W / el.clientWidth;
      return [(p.x * k) / CAP, (p.y * k - BASE) / CAP];
    };
    const shown = (): readonly Stroke[] => {
      const { strokes: s, tool: now } = live.current;
      return now === 'pen' ? [...s, current.current] : erase(s, current.current, RUB);
    };
    return listenPen(el, {
      down(p) {
        current.current = [at(p)];
        paint(shown());
        return true;
      },
      move(points) {
        current.current.push(...points.map(at));
        paint(shown());
      },
      up() {
        const next = shown();
        current.current = [];
        setPast((all) => [...all, next]);
      },
      cancel() {
        current.current = [];
        paint(live.current.strokes);
      },
    });
  }, []);

  return (
    <div className="cap-pad">
      <div className="cap-pad-sheet">
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <path className="cap-base" d={`M14 ${BASE}H${W - 14}`} />
          <path className="cap-guide" d={`M14 ${BASE - CAP * 0.686}H${W - 14}M14 ${BASE - CAP}H${W - 14}`} />
        </svg>
        <canvas ref={canvas} role="img" aria-label={t.padLabel(char)} data-tool={tool} />
      </div>
      <div className="flex items-center gap-2">
        <Segmented label={t.tool} size="md" value={tool} onChange={setTool} options={[{ value: 'pen', label: t.pen, icon: 'stift' }, { value: 'rubber', label: t.rubber, icon: 'radierer', disabled: !strokes.length }]} />
        <IconButton icon="zurueck" label={t.undo} size="md" disabled={past.length < 2} onClick={() => setPast(past.slice(0, -1))} />
      </div>
      <div className="cap-pair">
        <Button variant="primary" size="md" disabled={!strokes.length || past.length < 2} onClick={() => onDone(mapStrokes(strokes, (p) => p))}>
          {t.accept}
        </Button>
        <Button variant="ghost" size="md" onClick={onCancel}>
          {t.back}
        </Button>
      </div>
    </div>
  );
}
export const padOffset = W / CAP;
