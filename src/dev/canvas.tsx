import { useMemo, useState } from 'react';
import type { Stroke, Transform } from '../engine/types.ts';
import { newPaper } from '../engine/papers.ts';
import { createSelectTool, type Guides, SheetCanvas, type SceneItem, SheetView } from '../ui/canvas/index.ts';

const wave = (n: number, w: number, h: number, seed: number): Stroke => Array.from({ length: n }, (_, i) => [(i / (n - 1)) * w, h / 2 + (h / 2) * Math.sin(i / 6 + seed) * Math.cos(i / 41)]);
const item = (id: string, x: number, y: number, w: number, h: number, points: number, color: string, more: Partial<SceneItem> = {}): SceneItem => {
  const rows = Math.max(1, Math.round(points / 200));
  return { id, color, width: 0.5, transform: { x, y, scale: 1, rotation: 0 }, groups: [{ name: '', color: null, strokes: Array.from({ length: rows }, (_, r) => wave(Math.round(points / rows), w, h / rows, r).map(([a, b]) => [a, b + (r * h) / rows])) }], ...more };
};

/** Zeichenfläche ohne Dokument: für Messungen und Browser-Tests. */
export function CanvasPage({ points, pro }: { points: number; pro: boolean }) {
  const [view] = useState(() => new SheetView());
  const [tool] = useState(createSelectTool);
  const [items, setItems] = useState<SceneItem[]>(() => [
    item('feld', 20, 100, 250, 90, points, '#24272b'),
    item('welle', 30, 20, 80, 24, 400, '#23408f'),
    item('gedreht', 180, 30, 60, 30, 400, '#a63a26', { transform: { x: 180, y: 30, scale: 1.2, rotation: 15 } }),
    item('fest', 250, 180, 30, 12, 200, '#2c6a4a', { locked: true }),
  ]);
  const [selection, setSelection] = useState<string[]>([]);
  const [guides, setGuides] = useState<Guides>({ x: [22], y: [] });
  const [log, setLog] = useState('');
  Object.assign(window, { canvas: { view, items, selection, guides } });
  const paper = useMemo(() => ({ ...newPaper('A4L'), ruling: 'none' as const }), []);
  return (
    <SheetCanvas
      className="h-full"
      view={view}
      label="Blatt"
      paper={paper}
      items={items}
      selection={selection}
      tool={tool}
      insets={{ left: 0, top: 0, right: 0, bottom: 0 }}
      rulers={pro}
      showGuides={pro}
      snap
      guides={guides}
      onGuides={setGuides}
      onSelect={setSelection}
      onActivate={(id) => setLog(id)}
      onTransform={(next: ReadonlyMap<string, Transform>) => setItems((all) => all.map((i) => (next.has(i.id) ? { ...i, transform: next.get(i.id)! } : i)))}
    >
      <output className="absolute right-2 bottom-2">{log}</output>
    </SheetCanvas>
  );
}
