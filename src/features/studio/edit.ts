import { type Drawn, gesture, useDrawings } from '../../app/drawings.ts';
import { historyLabel, movable, namedLabel } from '../../app/layers.ts';
import { layerBox } from '../../app/scene.ts';
import type { Box } from '../../engine/geometry.ts';
import type { Doc, Label, Layer, PathItem, PathLayer, Pen, Point, StrokeGroup, Transform } from '../../engine/types.ts';
import { dropStep, edit, select, useEditor } from '../../store/editor.ts';
import { newId } from '../../store/ids.ts';
import { compose, type Phase } from '../../ui/canvas/index.ts';

/** Änderungen, die nur der Pro-Modus kennt. Jede Funktion ist ein Schritt im Verlauf. */

let open: { edited: boolean; key: string } | null = null;
let count = 0;
/** Geste auf dem Blatt: ein Schritt, egal wie lange sie dauert. Abbruch lässt keine Spur. */
export function dragStep(label: Label, phase: Phase, change: (d: Doc) => Doc): void {
  if (phase === 'cancel') {
    if (open?.edited) dropStep();
    if (open) gesture(false);
    open = null;
    return;
  }
  if (!open) {
    open = { edited: false, key: `studio/${++count}` };
    gesture(true);
  }
  const before = useEditor.getState().doc;
  edit(label, change, open.key);
  open.edited ||= useEditor.getState().doc !== before;
  if (phase === 'end') {
    open = null;
    gesture(false);
  }
}
/** Ändert eine freie Ebene im Dokument. */
export const inLayer = (id: string, change: (l: Layer) => Layer) => (d: Doc): Doc => {
  const layers = d.layers.map((l) => (l.id === id && !l.locked ? change(l) : l));
  return layers.some((l, i) => l !== d.layers[i]) ? { ...d, layers } : d;
};

export type LayerPath = Layer & PathLayer;
export const isPath = (l: Layer | undefined): l is LayerPath => l?.type === 'path';
export const layerOf = (id: string | null | undefined): Layer | undefined => useEditor.getState().doc.layers.find((l) => l.id === id);
export const onlySelected = (): Layer | undefined => {
  const { selection, doc } = useEditor.getState();
  return selection.length === 1 ? doc.layers.find((l) => l.id === selection[0]) : undefined;
};

/** `turn` dreht und streckt nur; Griffe hängen am Anker und verschieben sich nicht. */
export function mapItem(item: PathItem, move: (p: Point) => Point, turn: (p: Point) => Point): PathItem {
  if (item.kind === 'line') return { ...item, points: item.points.map(move) };
  return {
    ...item,
    anchors: item.anchors.map((a) => {
      const [x, y] = move([a.x, a.y]);
      return { x, y, in: a.in && turn(a.in), out: a.out && turn(a.out) };
    }),
  };
}
export const shiftItem = (item: PathItem, dx: number, dy: number): PathItem => mapItem(item, ([x, y]) => [x + dx, y + dy], (p) => p);
export const stretchPath = (l: LayerPath, kx: number, ky: number): LayerPath => ({ ...l, paths: l.paths.map((p) => mapItem(p, ([x, y]) => [x * kx, y * ky], ([x, y]) => [x * kx, y * ky])) });

/** Ein Spiegel und zwei Drehungen: `Transform` kennt keine Spiegelung, darum liegt sie in der Ebene. */
export function flipLayer(l: Layer, box: Box, width: number, axis: 'x' | 'y'): Layer {
  const { x, y, scale, rotation } = l.transform;
  const turned = axis === 'x' ? -rotation : 180 - rotation;
  const at: Transform = { x: axis === 'x' ? box.minX + box.maxX - x : x, y: axis === 'y' ? box.minY + box.maxY - y : y, scale, rotation: ((turned % 360) + 360) % 360 };
  if (l.type === 'path') return { ...stretchPath(l, -1, 1), transform: at };
  return { ...l, mirrored: !l.mirrored || undefined, transform: compose(at, { x: -width, y: 0, scale: 1, rotation: 0 }) };
}
export function flip(ids: readonly string[], axis: 'x' | 'y'): void {
  const drawn = useDrawings.getState().byLayer;
  const boxes = useEditor.getState().doc.layers.filter((l) => ids.includes(l.id) && movable(l)).flatMap((l) => layerBox(l) ?? []);
  if (!boxes.length) return;
  const all: Box = { minX: Math.min(...boxes.map((b) => b.minX)), minY: Math.min(...boxes.map((b) => b.minY)), maxX: Math.max(...boxes.map((b) => b.maxX)), maxY: Math.max(...boxes.map((b) => b.maxY)) };
  edit(historyLabel(ids, 'gespiegelt', 'Flipped'), (d) => ({ ...d, layers: d.layers.map((l) => (ids.includes(l.id) && movable(l) ? flipLayer(l, all, drawn.get(l.id)?.drawing?.w ?? 0, axis) : l)) }));
}

/** Fertig gezeichnete Ebene, sonst null: Halbes darf nicht umgewandelt werden. */
export const finished = (l: Layer): Drawn | null => {
  const d = useDrawings.getState().byLayer.get(l.id);
  return d?.state === 'ready' && d.drawing?.groups.length ? d : null;
};
/** Wartet, bis die Ebenen fertig gezeichnet sind oder nicht mehr daran gerechnet wird. */
export const drawnOut = (ids: readonly string[]): Promise<void> =>
  new Promise((done) => {
    const quiet = (): boolean => !ids.some((id) => useDrawings.getState().byLayer.get(id)?.state === 'busy');
    if (quiet()) {
      done();
      return;
    }
    const stop = useDrawings.subscribe(() => {
      if (!quiet()) return;
      stop();
      done();
    });
  });
const bare = { lineWidth: undefined, second: undefined, mirrored: undefined } as const;
const asPath = (l: Layer, groups: readonly StrokeGroup[], pen: Pen, extra: Partial<Layer>, at?: Transform): Layer => {
  const { id, name, visible, locked, transform, process } = l;
  const paths = groups.flatMap((g) => g.strokes.map((points): PathItem => ({ kind: 'line', points, color: g.color === pen.color ? null : g.color })));
  return { id, name, visible, locked, transform: at ?? transform, process, ...bare, type: 'path', paths, pen, ...extra } as Layer;
};
/** Gehören diese Striche zu Maßen, die einen eigenen Stift haben oder ausgeblendet sind? Dann werden sie eine eigene Ebene. */
const apart = (l: Layer, g: StrokeGroup): boolean => Boolean(g.dims && l.type === 'generator' && (l.dimPen || l.dimsHidden));
const penOf = (l: Layer, g: StrokeGroup): Pen => g.pen ?? (g.dims && l.type === 'generator' ? l.dimPen : undefined) ?? (g.color === null ? l.pen : { ...l.pen, color: g.color, name: undefined });

/** Macht aus dem Gezeichneten freie Striche. Stehen mehrere Stifte darin, wird es je Stift eine Ebene. */
export function toStrokes(ids: readonly string[], everyColor = false): void {
  const { doc } = useEditor.getState();
  const made = new Map<string, Layer[]>();
  for (const l of doc.layers) {
    const d = ids.includes(l.id) && !l.locked && (everyColor || l.type !== 'path') ? finished(l) : null;
    if (!d) continue;
    const byPen = new Map<string, { pen: Pen; groups: StrokeGroup[]; dims: boolean }>();
    for (const g of d.drawing!.groups) {
      const pen = penOf(l, g);
      const dims = apart(l, g);
      const key = everyColor || g.pen || dims ? JSON.stringify([pen, dims]) : '';
      const known = byPen.get(key);
      if (known) known.groups.push(g);
      else byPen.set(key, { pen: key ? pen : l.pen, groups: [g], dims });
    }
    if (everyColor && byPen.size < 2) continue;
    made.set(l.id, [...byPen.values()].map(({ pen, groups, dims }, i) => asPath(l, everyColor || pen !== l.pen ? groups.map((g) => ({ ...g, color: null })) : groups, pen, { ...(i && { id: newId(), name: `${l.name} ${i + 1}` }), ...(dims && { name: `${l.name} · ${groups[0]!.name}`, visible: l.visible && !(l.type === 'generator' && l.dimsHidden) }) }, d.drawing!.place)));
  }
  if (!made.size) return;
  const from = doc.layers.filter((l) => made.has(l.id));
  edit(everyColor ? namedLabel(from, 'nach Farben aufgeteilt', 'Split into pens') : namedLabel(from, 'in Striche umgewandelt', 'Converted to strokes'), (d) => ({ ...d, layers: d.layers.flatMap((l) => made.get(l.id) ?? [l]) }));
  select([...made.values()].flat().map((l) => l.id));
}
