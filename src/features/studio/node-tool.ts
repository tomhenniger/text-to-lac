import { toBezier } from '../../engine/edit.ts';
import { inverseTransformer, transformer } from '../../engine/geometry.ts';
import type { PathItem, Point } from '../../engine/types.ts';
import { select } from '../../store/editor.ts';
import { type CanvasTool, type SheetView, type ToolEvent } from '../../ui/canvas/index.ts';
import { drawAnchors } from './bezier-tool.ts';
import { dragStep, inLayer, isPath, type LayerPath, layerOf, onlySelected } from './edit.ts';
import { type Bezier, curveOf, insertAnchor, moveAnchors, nearest, removeAnchors, setHandle, toggleSmooth } from './nodes.ts';
import { reachOf, strokeAt } from './stroke-tool.ts';
import { useNodes } from './state.ts';

const curves = new WeakMap<PathItem, Bezier>();
/** Gezeichnete Linien zeigen sofort Anker; im Dokument werden sie erst beim ersten Griff zur Kurve. */
const bezierOf = (item: PathItem): Bezier | null => {
  if (item.kind === 'bezier') return item;
  let b = curves.get(item);
  if (!b) {
    const made = toBezier(item.points, item.color);
    // Zu kurz für Kurven: Anfang und Ende werden Ecken.
    b = made.kind === 'bezier' ? made : { kind: 'bezier', closed: false, color: item.color, anchors: item.points.map(([x, y]) => ({ x, y, in: null, out: null })) };
    curves.set(item, b);
  }
  return b.anchors.length > 1 ? b : null;
};

interface Work {
  layer: LayerPath;
  index: number;
  item: Bezier;
  anchors: readonly number[];
}
/** Der Pfad, an dem gerade gearbeitet wird. */
export function current(): Work | null {
  const { layer: id, item: index, anchors } = useNodes.getState();
  const layer = onlySelected();
  if (!isPath(layer) || layer.locked || layer.id !== id || index === null || !layer.paths[index]) return null;
  const item = bezierOf(layer.paths[index]!);
  return item && { layer, index, item, anchors: anchors.filter((i) => i < item.anchors.length) };
}
const put = ({ layer, index }: Work, next: Bezier | null, de: string, en: string, phase: 'move' | 'end' = 'end'): void =>
  dragStep({ de, en }, phase, inLayer(layer.id, (l) => (isPath(l) ? { ...l, paths: next ? l.paths.with(index, next) : l.paths.toSpliced(index, 1) } : l)));

export function deleteAnchors(): void {
  const w = current();
  if (!w?.anchors.length) return;
  const next = removeAnchors(w.item, w.anchors);
  put(w, next, 'Knoten gelöscht', 'Deleted nodes');
  useNodes.setState(next ? { anchors: [] } : { item: null, anchors: [] });
}
export function setSmooth(smooth: boolean): void {
  const w = current();
  if (w?.anchors.length) put(w, toggleSmooth(w.item, w.anchors, smooth), smooth ? 'Knoten geglättet' : 'Knoten zur Ecke', smooth ? 'Smoothed nodes' : 'Made corner nodes');
}
export function toggleClosed(): void {
  const w = current();
  if (w && w.item.anchors.length > 2) put(w, { ...w.item, closed: !w.item.closed }, w.item.closed ? 'Pfad geöffnet' : 'Pfad geschlossen', w.item.closed ? 'Opened path' : 'Closed path');
}
/** Setzt mitten in das längste Stück neben den gewählten Knoten einen weiteren. */
export function addNode(): void {
  const w = current();
  if (!w) return;
  const last = w.item.anchors.length - (w.item.closed ? 1 : 2);
  const i = Math.min(w.anchors[0] ?? 0, last);
  put(w, insertAnchor(w.item, i, 0.5), 'Knoten eingefügt', 'Added node');
  useNodes.setState({ anchors: [i + 1] });
}

type Grab = { from: Point; work: Work; moved: boolean } & ({ kind: 'anchors'; twice: boolean } | { kind: 'handle'; at: number; side: 'in' | 'out' });
let g: Grab | null = null;

function apply(e: ToolEvent, view: SheetView, phase: 'move' | 'end'): void {
  if (!g) return;
  if (!g.moved && Math.hypot(e.point[0] - g.from[0], e.point[1] - g.from[1]) * view.camera.scale < 3) return;
  g.moved = true;
  const { work } = g;
  const back = inverseTransformer(work.layer.transform);
  const [a, b] = [back(g.from), back(e.point)];
  if (g.kind === 'anchors') {
    let by: Point = [b[0] - a[0], b[1] - a[1]];
    if (e.shift) by = Math.abs(by[0]) > Math.abs(by[1]) ? [by[0], 0] : [0, by[1]];
    put(work, moveAnchors(work.item, work.anchors, by), 'Knoten verschoben', 'Moved nodes', phase);
  } else {
    const anchor = work.item.anchors[g.at]!;
    put(work, setHandle(work.item, g.at, g.side, [b[0] - anchor.x, b[1] - anchor.y], e.alt), 'Kurve gebogen', 'Bent curve', phase);
  }
}

export const nodeTool: CanvasTool = {
  id: 'nodes',
  cursor: 'default',
  down(e, view) {
    const touch = e.pointer === 'touch';
    const reach = (touch ? 20 : 8) / view.camera.scale;
    const w = current();
    if (w) {
      const place = transformer(w.layer.transform);
      const hits = (p: Point): boolean => ((q) => Math.hypot(q[0] - e.point[0], q[1] - e.point[1]) <= reach)(place(p));
      for (const at of w.anchors)
        for (const side of ['out', 'in'] as const) {
          const a = w.item.anchors[at]!;
          const h = a[side];
          if (h && hits([a.x + h[0], a.y + h[1]])) {
            g = { kind: 'handle', from: e.point, work: w, at, side, moved: false };
            return true;
          }
        }
      const at = w.item.anchors.findIndex((a) => hits([a.x, a.y]));
      if (at >= 0) {
        const anchors = e.shift ? (w.anchors.includes(at) ? w.anchors.filter((i) => i !== at) : [...w.anchors, at]) : w.anchors.includes(at) ? w.anchors : [at];
        useNodes.setState({ anchors });
        if (anchors.includes(at)) g = { kind: 'anchors', from: e.point, work: { ...w, anchors }, moved: false, twice: e.double && w.anchors.includes(at) };
        return true;
      }
      const n = nearest(w.item, inverseTransformer(w.layer.transform)(e.point));
      if (n.distance * w.layer.transform.scale <= reach && (e.double || e.alt)) {
        put(w, insertAnchor(w.item, n.segment, n.t), 'Knoten eingefügt', 'Added node');
        useNodes.setState({ anchors: [n.segment + 1] });
        return true;
      }
    }
    const now = onlySelected();
    const layers = [now, ...[...view.props!.items].reverse().map((i) => layerOf(i.id))].filter((l) => isPath(l) && !l.locked) as LayerPath[];
    const hit = layers.find((l) => strokeAt(l, e.point, reachOf(view, touch)) !== null);
    if (!hit) {
      if (touch) return false;
      useNodes.setState({ item: null, anchors: [] });
      return true;
    }
    if (hit.id !== now?.id) select([hit.id]);
    useNodes.setState({ layer: hit.id, item: strokeAt(hit, e.point, reachOf(view, touch)), anchors: [] });
    return true;
  },
  move: (e, view) => apply(e, view, 'move'),
  up(e, view) {
    apply(e, view, 'end');
    // Doppelklick wechselt zwischen Ecke und glatt, aber nur, wenn daraus kein Ziehen wurde.
    if (g?.kind === 'anchors' && g.twice && !g.moved) put(g.work, toggleSmooth(g.work.item, g.work.anchors), 'Knoten geändert', 'Changed node');
    g = null;
  },
  cancel() {
    if (g?.moved) dragStep({ de: '', en: '' }, 'cancel', (d) => d);
    g = null;
  },
  key(e) {
    const w = current();
    const layer = onlySelected();
    if (e.key === 'Escape') {
      if (!w) return false;
      useNodes.setState(w.anchors.length ? { anchors: [] } : { item: null });
      return true;
    }
    if (e.key === 'Tab') {
      if (!w) {
        if (!isPath(layer) || layer.locked || !layer.paths.length) return false;
        useNodes.setState({ layer: layer.id, item: 0, anchors: [0] });
        return true;
      }
      const next = (w.anchors.at(-1) ?? (e.shiftKey ? w.item.anchors.length : -1)) + (e.shiftKey ? -1 : 1);
      // Hinter dem letzten Knoten geht es mit dem nächsten Pfad weiter, danach verlässt Tab die Fläche.
      if (next >= 0 && next < w.item.anchors.length) useNodes.setState({ anchors: [next] });
      else {
        const item = w.index + (e.shiftKey ? -1 : 1);
        if (!w.layer.paths[item]) return false;
        useNodes.setState({ item, anchors: [0] });
      }
      return true;
    }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || !w?.anchors.length || e.metaKey || e.ctrlKey) return false;
    const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const by = inverseTransformer({ ...w.layer.transform, x: 0, y: 0 })([d[0]! * step, d[1]! * step]);
    put(w, moveAnchors(w.item, w.anchors, by), 'Knoten verschoben', 'Moved nodes');
    return true;
  },
  draw(p) {
    const w = current();
    if (!w) return;
    const place = transformer(w.layer.transform);
    p.ctx.strokeStyle = p.color('akzent');
    p.ctx.lineWidth = 1.5;
    p.ctx.beginPath();
    curveOf(w.item).forEach((q, i) => p.ctx[i ? 'lineTo' : 'moveTo'](...p.px(place(q))));
    p.ctx.stroke();
    drawAnchors(p, w.item.anchors, w.anchors, place);
  },
};
