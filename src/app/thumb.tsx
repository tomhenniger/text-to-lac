import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { transformer } from '../engine/geometry.ts';
import type { Doc } from '../engine/types.ts';
import { loadDoc } from '../store/library.ts';
import { printerOffset } from '../store/printers.ts';
import { type Box, type SceneItem, sheetBox, union } from '../ui/canvas/index.ts';
import { tasks } from '../workers/client.ts';
import { sceneItem } from './scene.ts';

/** Kleines Bild aus echten Strichen. `box` in mm; ohne Angabe zählt die Tinte. */
export function Thumb({ items, box, width, height, className = '' }: { items: readonly SceneItem[]; box?: Box; width: number; height: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const dpr = devicePixelRatio || 1;
    Object.assign(el, { width: Math.round(width * dpr), height: Math.round(height * dpr) });
    const ctx = el.getContext('2d')!;
    const frame = box ?? union(items.flatMap((i) => sheetBox(i) ?? []));
    if (!frame) return;
    const pad = box ? 0 : 3;
    const s = Math.min((width - 2 * pad) / Math.max(frame.maxX - frame.minX, 0.1), (height - 2 * pad) / Math.max(frame.maxY - frame.minY, 0.1));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate((width - (frame.maxX - frame.minX) * s) / 2, (height - (frame.maxY - frame.minY) * s) / 2);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const item of items) {
      const place = transformer(item.transform);
      for (const g of item.groups) {
        ctx.lineWidth = Math.max(0.55, (g.pen?.width ?? item.width) * s);
        ctx.strokeStyle = g.pen?.color ?? g.color ?? item.color;
        ctx.beginPath();
        for (const stroke of g.strokes) {
          // Punkte, die auf dasselbe Pixel fallen, kosten nur Zeit.
          let [px, py] = [Infinity, Infinity];
          stroke.forEach((p, i) => {
            const [x, y] = place(p);
            const [a, b] = [(x - frame.minX) * s, (y - frame.minY) * s];
            if (i === 0) ctx.moveTo(a, b);
            else if (i === stroke.length - 1 || Math.abs(a - px) + Math.abs(b - py) > 0.4) ctx.lineTo(a, b);
            else return;
            [px, py] = [a, b];
          });
        }
        ctx.stroke();
      }
    }
  }, [items, box, width, height]);
  return <canvas ref={ref} className={className} style={{ width, height }} aria-hidden="true" />;
}

const memo = new Map<string, Promise<{ doc: Doc; items: SceneItem[] } | null>>();
/** Zeichnet ein gespeichertes Projekt, ohne es zu öffnen. */
async function drawDoc(id: string): Promise<{ doc: Doc; items: SceneItem[] } | null> {
  const doc = await loadDoc(id);
  if (!doc) return null;
  const items: SceneItem[] = [];
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    const drawing = await tasks.run('draw', { layer, paper: doc.paper, preview: true, offset: printerOffset() }).catch(() => null);
    if (drawing) items.push(sceneItem({ ...layer }, { drawing, state: 'ready', progress: null, error: null }));
  }
  return { doc, items };
}
/** Vorschau eines gespeicherten Projekts als Blatt, höchstens `max` hoch und breit. */
export function DocThumb({ id, version, landscape, portrait }: { id: string; version: string; landscape: number; portrait: number }) {
  const [shown, setShown] = useState<{ doc: Doc; items: SceneItem[] } | null>(null);
  useEffect(() => {
    let live = true;
    const key = id + version;
    const job = memo.get(key) ?? drawDoc(id);
    memo.set(key, job);
    void job.then((d) => live && setShown(d), () => undefined);
    return () => void (live = false);
  }, [id, version]);
  const { w, h } = shown?.doc.paper ?? { w: 210, h: 297 };
  const height = w > h ? landscape : portrait;
  return (
    <span className="ui-doc-thumb" style={{ width: (height * w) / h, height }}>
      {shown && <Thumb items={shown.items} box={{ minX: 0, minY: 0, maxX: w, maxY: h }} width={(height * w) / h} height={height} />}
    </span>
  );
}
