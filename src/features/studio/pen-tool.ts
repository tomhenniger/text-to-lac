import { useDrawings } from '../../app/drawings.ts';
import { addLayers, newLayer } from '../../app/layers.ts';
import { erase, smoothStroke } from '../../engine/edit.ts';
import { inverseTransformer, transformer } from '../../engine/geometry.ts';
import type { Layer, PathItem, Point, Stroke } from '../../engine/types.ts';
import { edit, select, useEditor } from '../../store/editor.ts';
import { settings } from '../../store/settings.ts';
import type { CanvasTool, Paint, ToolEvent } from '../../ui/canvas/index.ts';
import { dragStep, inLayer, isPath, type LayerPath, layerOf, mapItem, onlySelected } from './edit.ts';
import { shownPen } from './pens.ts';
import { useStudio } from './state.ts';
import { lineOf } from './stroke-tool.ts';

/** Zeichnen und Radieren von Hand. Neues landet in der gewählten Pfad-Ebene, sonst in einer eigenen. */

export const freePath = (): LayerPath | null => {
  const l = onlySelected();
  return isPath(l) && !l.locked && l.visible ? l : null;
};
/** Stift für das, was gleich entsteht. */
export const nextPen = () => shownPen(freePath() ?? undefined, null, useStudio.getState().pen);

/** Pfad in Blatt-mm ablegen. Liefert die Ebene, in der er jetzt liegt. */
export function addPath(item: PathItem): string {
  const target = freePath();
  if (target) {
    const t = target.transform;
    const local = mapItem(item, inverseTransformer(t), inverseTransformer({ ...t, x: 0, y: 0 }));
    edit({ de: 'Strich gezeichnet', en: 'Drew a stroke' }, inLayer(target.id, (l) => ({ ...l, paths: [...(l as LayerPath).paths, local] }) as Layer));
    return target.id;
  }
  const name = { de: 'Zeichnung', en: 'Drawing' }[settings.getState().lang];
  const layer = newLayer({ type: 'path', paths: [item] }, name, { x: 0, y: 0 }, useStudio.getState().pen);
  addLayers([layer], { de: 'Strich gezeichnet', en: 'Drew a stroke' });
  return layer.id;
}

/** Fertige Striche bleiben sichtbar, bis die Ebene neu gezeichnet ist. */
let waiting: { stroke: Stroke; layer: string; count: number }[] = [];
let line: Point[] | null = null;
let start: ToolEvent | null = null;

export function ink({ ctx, px, view }: Paint, strokes: readonly Stroke[], color: string, width: number): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, width * view.camera.scale);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const s of strokes) s.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...px(p)));
  ctx.stroke();
  ctx.restore();
}

export const penTool: CanvasTool = {
  id: 'pen',
  cursor: 'crosshair',
  draws: true,
  down(e) {
    line = [e.point];
    start = e;
    return true;
  },
  move(e) {
    if (line) line = e.shift ? [start!.point, e.point] : [...line, ...e.path];
  },
  up(e) {
    if (!line) return;
    const drawn = line.length > 1 ? line : [line[0]!, [line[0]![0], line[0]![1] + 0.05] as Point];
    const points = e.shift ? drawn : smoothStroke(drawn, useStudio.getState().smooth);
    line = null;
    const layer = addPath({ kind: 'line', points, color: null });
    waiting.push({ stroke: points, layer, count: (layerOf(layer) as LayerPath).paths.length });
  },
  cancel: () => void (line = null),
  key(e) {
    if (e.key !== 'Escape' || !useEditor.getState().selection.length) return false;
    // Löst sich von der Ebene: Der nächste Strich beginnt eine neue.
    select([]);
    return true;
  },
  draw(p) {
    const pen = nextPen();
    const drawings = useDrawings.getState().byLayer;
    waiting = waiting.filter((w) => {
      const l = layerOf(w.layer);
      const d = drawings.get(w.layer)?.drawing;
      return isPath(l) && l.paths.length >= w.count && (d?.groups.reduce((n, g) => n + g.strokes.length, 0) ?? 0) < w.count;
    });
    ink(p, [...waiting.map((w) => w.stroke), ...(line ? [line] : [])], pen.color, pen.width);
  },
};

let rubber: { path: Point[]; base: Map<string, PathItem[]> } | null = null;
let at: Point | null = null;

const rub = (phase: 'move' | 'end'): void => {
  const { path, base } = rubber!;
  const radius = useStudio.getState().eraser / 2;
  dragStep({ de: 'Radiert', en: 'Erased' }, phase, (d) => {
    let changed = false;
    const layers = d.layers.map((l) => {
      const items = base.get(l.id);
      if (!items || !isPath(l)) return l;
      const local = path.map(inverseTransformer(l.transform));
      const paths = items.flatMap((item): PathItem[] => {
        const own = lineOf(item);
        const rest = erase([own], local, radius / l.transform.scale);
        if (rest.length === 1 && rest[0]!.length === own.length) return [item];
        return rest.map((points) => ({ kind: 'line', points, color: item.color }));
      });
      if (paths.length === l.paths.length && paths.every((p, i) => p === l.paths[i])) return l;
      changed = true;
      return { ...l, paths } as Layer;
    });
    return changed ? { ...d, layers } : d;
  });
};

export const eraserTool: CanvasTool = {
  id: 'eraser',
  cursor: 'none',
  draws: true,
  down(e) {
    const own = freePath();
    const { doc } = useEditor.getState();
    const targets = own ? [own] : (doc.layers.filter((l) => isPath(l) && !l.locked && l.visible) as LayerPath[]);
    at = e.point;
    rubber = { path: [e.point], base: new Map(targets.map((l) => [l.id, l.paths])) };
    rub('move');
    return true;
  },
  move(e) {
    at = e.point;
    if (!rubber) return;
    rubber.path.push(...e.path);
    rub('move');
  },
  up() {
    if (!rubber) return;
    rub('end');
    const empty = [...rubber.base.keys()].filter((id) => ((l) => isPath(l) && !l.paths.length)(layerOf(id)));
    // Eine leer radierte Ebene hätte nichts mehr, woran man sie fassen könnte.
    if (empty.length) edit({ de: 'Radiert', en: 'Erased' }, (d) => ({ ...d, layers: d.layers.filter((l) => !empty.includes(l.id)) }));
    rubber = null;
  },
  cancel() {
    if (rubber) dragStep({ de: '', en: '' }, 'cancel', (d) => d);
    rubber = null;
  },
  hover: (e) => void (at = e.point),
  draw({ ctx, px, view, color }) {
    const own = freePath();
    if (own) {
      ctx.save();
      ctx.strokeStyle = color('akzent');
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = own.pen.width * view.camera.scale + 3;
      ctx.beginPath();
      const place = transformer(own.transform);
      for (const p of own.paths) lineOf(p).forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](...px(place(q))));
      ctx.stroke();
      ctx.restore();
    }
    if (!at || !view.pointer) return;
    const [x, y] = px(at);
    const r = Math.max(3, (useStudio.getState().eraser / 2) * view.camera.scale);
    ctx.lineWidth = 3;
    ctx.strokeStyle = color('papier');
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = color('schrift');
    ctx.stroke();
  },
};
