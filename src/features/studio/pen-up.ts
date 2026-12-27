import { useEffect, useMemo, useState } from 'react';
import { useDrawings } from '../../app/drawings.ts';
import { report } from '../../app/notify.ts';
import { inverseTransformer } from '../../engine/geometry.ts';
import type { Drawing, Point } from '../../engine/types.ts';
import { useEditor } from '../../store/editor.ts';
import type { Overlay } from '../../ui/canvas/index.ts';
import { tasks } from '../../workers/client.ts';

/** Wege mit gehobenem Stift, wie der Export sie plant. Folgt, sobald die Hand ruht. */
export function usePenUp(on: boolean): readonly Overlay[] | undefined {
  const doc = useEditor((s) => s.doc);
  const drawn = useDrawings((s) => s.byLayer);
  const [moves, setMoves] = useState<readonly [Point, Point][]>([]);
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        const { placeLayers } = await import('../../engine/plot/document.ts');
        const drawings = new Map<string, Drawing>([...drawn].flatMap(([id, d]) => (d.drawing ? [[id, d.drawing] as const] : [])));
        const route = await tasks.run('route', { groups: placeLayers(doc, drawings) }, { key: 'pen-up', signal: stop.signal });
        const { matX: x, matY: y, rotation } = doc.paper;
        const back = inverseTransformer({ x, y, scale: 1, rotation });
        const strokes = route.flatMap((g) => g.strokes);
        setMoves(strokes.slice(1).map((s, i) => [back(strokes[i]!.at(-1)!), back(s[0]!)]));
      })().catch(report);
    }, 400);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [on, doc, drawn]);
  return useMemo(
    () =>
      on
        ? [
            ({ ctx, px, color }) => {
              ctx.strokeStyle = color('fehler');
              ctx.globalAlpha = 0.55;
              ctx.lineWidth = 1;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              for (const [a, b] of moves) {
                ctx.moveTo(...px(a));
                ctx.lineTo(...px(b));
              }
              ctx.stroke();
            },
          ]
        : undefined,
    [on, moves],
  );
}
