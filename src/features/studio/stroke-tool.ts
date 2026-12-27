import { hitStroke, itemStroke, joinStrokes, smoothStroke, strokesIn } from '../../engine/edit.ts';
import { inverseTransformer, transformer } from '../../engine/geometry.ts';
import type { Layer, PathItem, Point } from '../../engine/types.ts';
import { layerBox } from '../../app/scene.ts';
import { select } from '../../store/editor.ts';
import { type CanvasTool, createSelectTool, inside, itemAt, type Paint, sheetBox, type SheetView, type ToolEvent } from '../../ui/canvas/index.ts';
import { dragStep, inLayer, isPath, type LayerPath, layerOf, onlySelected, shiftItem } from './edit.ts';
import { useStrokes, useStudio } from './state.ts';

export const pickStrokes = (layer: string | null, picked: readonly number[]): void => useStrokes.setState({ layer, picked });
export const pickedOf = (l: LayerPath): readonly number[] => {
  const s = useStrokes.getState();
  return s.layer === l.id ? s.picked.filter((i) => i < l.paths.length) : [];
};

const lines = new WeakMap<PathItem, Point[]>();
/** Linienzug eines Pfads; bleibt stehen, solange der Pfad derselbe ist. */
export const lineOf = (p: PathItem): Point[] => {
  let s = lines.get(p);
  if (!s) lines.set(p, (s = itemStroke(p)));
  return s;
};
/** Strich unter dem Zeiger in dieser Ebene. */
export const strokeAt = (l: LayerPath, p: Point, reach: number): number | null => hitStroke(l.paths.map(lineOf), inverseTransformer(l.transform)(p), reach / l.transform.scale);
export const reachOf = (view: SheetView, touch: boolean): number => (touch ? 14 : 6) / view.camera.scale;

const change = (de: string, en: string, by: (l: LayerPath, picked: readonly number[]) => { paths: PathItem[]; picked: readonly number[] }): void => {
  const l = onlySelected();
  if (!isPath(l) || l.locked) return;
  const picked = pickedOf(l);
  if (!picked.length) return;
  const next = by(l, picked);
  dragStep({ de, en }, 'end', inLayer(l.id, (x) => ({ ...x, paths: next.paths }) as LayerPath));
  pickStrokes(l.id, next.picked);
};
export const deleteStrokes = (): void => change('Striche gelöscht', 'Deleted strokes', (l, picked) => ({ paths: l.paths.filter((_, i) => !picked.includes(i)), picked: [] }));
export const smoothStrokes = (): void =>
  change('Striche geglättet', 'Smoothed strokes', (l, picked) => ({ paths: l.paths.map((p, i) => (picked.includes(i) ? { kind: 'line', points: smoothStroke(lineOf(p), useStudio.getState().smooth / l.transform.scale), color: p.color } : p)), picked }));
/** Verbindet die gewählten Striche dort, wo ihre Enden höchstens 3 mm auseinander liegen. */
export const joinPicked = (): void =>
  change('Striche verbunden', 'Joined strokes', (l, picked) => {
    const rest = l.paths.filter((_, i) => !picked.includes(i));
    const color = l.paths[picked[0]!]!.color;
    const joined = joinStrokes(picked.map((i) => lineOf(l.paths[i]!)), 3 / l.transform.scale).map((points): PathItem => ({ kind: 'line', points, color }));
    return { paths: [...rest, ...joined], picked: joined.map((_, i) => rest.length + i) };
  });

type Gesture = { kind: 'move'; from: Point; items: PathItem[]; moved: boolean; id: string; picked: readonly number[] } | { kind: 'box'; from: Point; to: Point; keep: readonly number[]; id: string } | { kind: 'layer' };
let g: Gesture | null = null;

const shift = (l: { transform: LayerPath['transform'] }, [dx, dy]: Point): Point => {
  const back = inverseTransformer({ ...l.transform, x: 0, y: 0 });
  return back([dx, dy]);
};
const moved = (items: readonly PathItem[], picked: readonly number[], [dx, dy]: Point): PathItem[] => items.map((p, i) => (picked.includes(i) ? shiftItem(p, dx, dy) : p));

/** Ebenen ohne einzelne Striche greift „Strich“ wie „Ebene“, samt Griffen und Pfeiltasten. */
const whole = createSelectTool({ isBlank: (id) => isPath(layerOf(id)), isQuiet: () => isPath(onlySelected()) });
const wholeCursor = (e: ToolEvent | null, view: SheetView): string => (typeof whole.cursor === 'function' ? whole.cursor(e, view) : 'default');
/** Neben den Strichen der gewählten Pfad-Ebene beginnt ein Aufziehen, außer dort liegt eine andere Ebene. */
const boxes = (l: Layer | undefined, e: ToolEvent, view: SheetView): l is LayerPath => {
  if (!isPath(l) || l.locked || e.pointer === 'touch') return false;
  const b = layerBox(l);
  return (b !== null && inside(b, e.point)) || !itemAt(view.props!.items.filter((i) => !isPath(layerOf(i.id))), e.point, reachOf(view, false));
};

/** Das Auswahlwerkzeug im Modus „Strich“. */
export const strokeTool: CanvasTool = {
  id: 'stroke',
  cursor(e, view) {
    const l = onlySelected();
    if (g?.kind === 'layer' || !e || !isPath(l)) return wholeCursor(e, view);
    return strokeAt(l, e.point, reachOf(view, false)) !== null ? 'move' : boxes(l, e, view) ? 'default' : wholeCursor(e, view);
  },
  down(e, view) {
    const reach = reachOf(view, e.pointer === 'touch');
    const now = onlySelected();
    // Trifft der Klick keinen Strich der gewählten Ebene, gilt er der obersten Pfad-Ebene darunter.
    const candidates = [now, ...[...view.props!.items].reverse().map((i) => layerOf(i.id))].filter((l) => isPath(l) && !l.locked) as LayerPath[];
    const l = candidates.find((c) => strokeAt(c, e.point, reach) !== null);
    if (!l) {
      if (boxes(now, e, view)) {
        g = { kind: 'box', from: e.point, to: e.point, keep: e.shift ? pickedOf(now) : [], id: now.id };
        return true;
      }
      pickStrokes(null, []);
      // Neben die Striche einer anderen Pfad-Ebene geklickt: Erst einmal ist sie ausgewählt.
      const frame = itemAt(view.props!.items, e.point, reach);
      if (frame && isPath(layerOf(frame.id))) {
        select([frame.id]);
        return true;
      }
      g = { kind: 'layer' };
      if (whole.down!(e, view) !== false) return true;
      g = null;
      return false;
    }
    if (l.id !== now?.id) select([l.id]);
    const hit = strokeAt(l, e.point, reach)!;
    const old = pickedOf(l);
    const picked = e.shift || e.mod ? (old.includes(hit) ? old.filter((i) => i !== hit) : [...old, hit]) : old.includes(hit) ? old : [hit];
    pickStrokes(l.id, picked);
    if (picked.includes(hit)) g = { kind: 'move', from: e.point, items: l.paths, moved: false, id: l.id, picked };
    return true;
  },
  move(e, view) {
    if (g?.kind === 'layer') whole.move!(e, view);
    else if (g?.kind === 'box') {
      g.to = e.point;
      const l = layerOf(g.id);
      if (!isPath(l)) return;
      const back = inverseTransformer(l.transform);
      const pts = [g.from, [g.to[0], g.from[1]] as Point, g.to, [g.from[0], g.to[1]] as Point].map(back);
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
      const hit = strokesIn(l.paths.map(lineOf), { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) });
      pickStrokes(l.id, [...new Set([...g.keep, ...hit])]);
      view.schedule();
    } else if (g) {
      const by: Point = [e.point[0] - g.from[0], e.point[1] - g.from[1]];
      if (!g.moved && Math.hypot(...by) * view.camera.scale < 3) return;
      g.moved = true;
      const { items, picked, id } = g;
      dragStep({ de: 'Striche verschoben', en: 'Moved strokes' }, 'move', inLayer(id, (l) => ({ ...l, paths: moved(items, picked, shift(l, by)) }) as LayerPath));
    }
  },
  up(e, view) {
    if (g?.kind === 'layer') whole.up!(e, view);
    else if (g?.kind === 'move' && g.moved) {
      const { items, picked, id, from } = g;
      dragStep({ de: 'Striche verschoben', en: 'Moved strokes' }, 'end', inLayer(id, (l) => ({ ...l, paths: moved(items, picked, shift(l, [e.point[0] - from[0], e.point[1] - from[1]])) }) as LayerPath));
    } else if (g?.kind === 'box' && Math.hypot(g.to[0] - g.from[0], g.to[1] - g.from[1]) < 0.5 && !g.keep.length) pickStrokes(null, []);
    g = null;
  },
  cancel(view) {
    if (g?.kind === 'layer') whole.cancel!(view);
    else if (g?.kind === 'move' && g.moved) dragStep({ de: '', en: '' }, 'cancel', (d) => d);
    g = null;
  },
  tap: (e, view) => whole.tap!(e, view),
  key(e, view) {
    const l = onlySelected();
    if (!isPath(l)) return whole.key!(e, view);
    const picked = pickedOf(l);
    if (e.key === 'Escape') {
      if (picked.length) pickStrokes(null, []);
      else select([]);
      return true;
    }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d && picked.length && !l.locked && !e.metaKey && !e.ctrlKey) {
      const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      dragStep({ de: 'Striche verschoben', en: 'Moved strokes' }, 'end', inLayer(l.id, (x) => ({ ...x, paths: moved(l.paths, picked, shift(l, [d[0]! * step, d[1]! * step])) }) as LayerPath));
      return true;
    }
    if (e.key === 'Tab' && l.paths.length) {
      const last = picked.at(-1);
      const next = last === undefined ? (e.shiftKey ? l.paths.length - 1 : 0) : last + (e.shiftKey ? -1 : 1);
      if (next < 0 || next >= l.paths.length) return false;
      pickStrokes(l.id, [next]);
      return true;
    }
    return false;
  },
  draw(p) {
    const l = onlySelected();
    if (isPath(l)) drawStrokes(p, l, pickedOf(l));
    whole.draw!(p);
    if (g?.kind === 'box') {
      const [[ax, ay], [bx, by]] = [p.px(g.from), p.px(g.to)];
      p.ctx.strokeStyle = p.ctx.fillStyle = p.color('akzent');
      p.ctx.lineWidth = 1;
      p.ctx.strokeRect(ax, ay, bx - ax, by - ay);
      p.ctx.globalAlpha = 0.1;
      p.ctx.fillRect(ax, ay, bx - ax, by - ay);
    }
  },
};

/** Gewählte Striche in Grün, die Ebene darum blass gerahmt. */
export function drawStrokes(p: Paint, l: LayerPath, picked: readonly number[]): void {
  const place = transformer(l.transform);
  const { ctx } = p;
  ctx.save();
  ctx.strokeStyle = p.color('akzent');
  ctx.lineWidth = Math.max(2.5, l.pen.width * p.view.camera.scale + 1.5);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  for (const i of picked) lineOf(l.paths[i]!).forEach((q, k) => ctx[k ? 'lineTo' : 'moveTo'](...p.px(place(q))));
  ctx.stroke();
  const item = p.view.props!.items.find((i) => i.id === l.id);
  const b = item && sheetBox(item);
  if (b) {
    const [[x0, y0], [x1, y1]] = [p.px([b.minX, b.minY]), p.px([b.maxX, b.maxY])];
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }
  ctx.restore();
}
