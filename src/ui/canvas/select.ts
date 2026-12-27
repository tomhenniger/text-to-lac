import { inverseTransformer, transformer } from '../../engine/geometry.ts';
import type { Point, Transform } from '../../engine/types.ts';
import { easing, ms, reducedMotion } from '../motion.ts';
import { drawLabel, shownBox } from './chrome.ts';
import { around, type Box, boxOf, center, compose, contains, corners, grow, IDENTITY, inside, overlaps } from './geometry.ts';
import { itemAt, localBox, type SceneItem, sheetBox } from './scene.ts';
import { snapBox, type SnapLine, snapLines, type SnapLines, type Snapped, snapValue } from './snap.ts';
import type { CanvasTool, Paint, SheetView, ToolEvent, TransformKind } from './view.ts';

/** Griff: -1 links/oben, 0 Mitte, 1 rechts/unten. */
type Handle = readonly [-1 | 0 | 1, -1 | 0 | 1];
const HANDLES: readonly Handle[] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
const HANDLE = 8;
const SNAP_PX = 6;

/** Rahmen der Auswahl: eine Ebene behält ihre Drehung, mehrere bekommen einen geraden Rahmen. */
interface Frame {
  box: Box;
  /** Rahmen → Blatt */
  transform: Transform;
}
type Gesture =
  | { kind: 'move'; from: Point; start: Map<string, Transform>; box: Box; lines: SnapLines; moved: boolean; clicked: string; double: boolean; last: Snapped }
  | { kind: 'scale'; handle: Handle; start: Map<string, Transform>; frame: Frame; grab: Point; lines: SnapLines; item: SceneItem | null }
  | { kind: 'rotate'; start: Map<string, Transform>; frame: Frame; from: number; by: number }
  /** Druck auf etwas, das fest liegt. */
  | { kind: 'press'; from: Point; clicked: string; double: boolean }
  | { kind: 'marquee'; from: Point; to: Point; keep: readonly string[] };

const between = (b: Box, [hx, hy]: Handle): Point => [((b.minX + b.maxX) + hx * (b.maxX - b.minX)) / 2, ((b.minY + b.maxY) + hy * (b.maxY - b.minY)) / 2];
const cursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
const ROTATE = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g id="a"><path d="M20 12a8 8 0 1 1-2.500-5.800L20 8.500M20 4v4.500h-4.500" stroke="#fff" stroke-width="4"/><path d="M20 12a8 8 0 1 1-2.500-5.800L20 8.500M20 4v4.500h-4.500" stroke="#000" stroke-width="1.700"/></g></svg>')}") 12 12, grab`;

export const selectedItems = (view: SheetView): SceneItem[] => view.props!.items.filter((i) => view.props!.selection.includes(i.id));

/** Was eine Ansicht statt des Auswählens tun will. */
export interface SelectHooks {
  /** Klick auf eine Ebene, ohne sie zu ziehen. */
  onClick?: (id: string, point: Point) => void;
  /** Klick auf freie Stelle (`box` ist null) oder dort aufgezogener Rahmen. */
  onBlank?: (box: Box | null, point: Point) => void;
  /** Zählt diese Stelle im Rahmen einer Ebene als frei? */
  isBlank?: (id: string, point: Point) => boolean;
  /** Rahmen und Griffe erst zeigen, wenn etwas gezogen wird. */
  isQuiet?: () => boolean;
  /** Der Druck gilt dieser Ebene, wo er auch trifft und welche Taste gehalten ist: keine Griffe, kein Umschalten der Auswahl. */
  grab?: () => string | null;
}

/** Auswählen, Verschieben, Skalieren, Drehen, Aufziehen. */
export function createSelectTool({ onClick, onBlank, isBlank, isQuiet, grab }: SelectHooks = {}): CanvasTool {
  let g: Gesture | null = null;
  /** Auswahl vor der Geste: Kommt ein zweiter Finger dazu, war es keine. */
  let before: readonly string[] = [];
  let shown: { x: SnapLine | null; y: SnapLine | null; since: { x: number; y: number }; gone: number } = { x: null, y: null, since: { x: 0, y: 0 }, gone: 0 };

  const pick = (view: SheetView, point: Point, reach: number): SceneItem | undefined => {
    const { items } = view.props!;
    return itemAt(isBlank ? items.filter((i) => !isBlank(i.id, point)) : items, point, reach) ?? undefined;
  };
  const frameOf = (view: SheetView, live = false): Frame | null => {
    if (isQuiet?.() && (grab?.() || !(g?.kind === 'move' && g.moved))) return null;
    const items = selectedItems(view);
    const now = performance.now();
    if (items.length === 1) {
      const box = localBox(items[0]!);
      return box && { box, transform: live ? compose(view.shown(items[0]!.id, now), items[0]!.transform) : items[0]!.transform };
    }
    const box = shownBox(view, items, now);
    return box && { box, transform: IDENTITY };
  };
  const fixed = (view: SheetView): boolean => view.props!.readOnly === true || !view.props!.onTransform || selectedItems(view).some((i) => i.locked || i.pinned);

  /** Griff oder Drehbereich unter dem Zeiger. Finger treffen großzügiger. */
  const handleAt = (view: SheetView, e: ToolEvent): { handle: Handle; rotate: boolean } | null => {
    const f = frameOf(view);
    if (!f || fixed(view)) return null;
    const touch = e.pointer === 'touch';
    const reach = touch ? 22 : 8;
    const place = transformer(f.transform);
    const at = (h: Handle): Point => view.toScreen(place(between(f.box, h)));
    const [a, b] = [at([-1, -1]), at([1, 1])];
    const small = Math.hypot(a[0] - b[0], a[1] - b[1]) < (touch ? 90 : 36);
    let best: Handle | null = null;
    let least = reach;
    for (const h of HANDLES) {
      if (small && !(h[0] && h[1])) continue;
      const q = at(h);
      const d = Math.hypot(q[0] - e.screen[0], q[1] - e.screen[1]);
      if (d <= least) [best, least] = [h, d];
    }
    const within = inside(f.box, inverseTransformer(f.transform)(e.point));
    // Kleine Rahmen: Innen gehört dem Verschieben.
    if (best && !(small && within)) return { handle: best, rotate: false };
    if (within) return null;
    for (const h of HANDLES) {
      if (!h[0] || !h[1]) continue;
      const q = at(h);
      if (Math.hypot(q[0] - e.screen[0], q[1] - e.screen[1]) <= (touch ? 46 : 24)) return { handle: h, rotate: true };
    }
    return null;
  };

  const lines = (view: SheetView): SnapLines => {
    const p = view.props!;
    const others = p.items.filter((i) => !p.selection.includes(i.id)).flatMap((i) => sheetBox(i) ?? []);
    return snapLines(p.paper, others, p.showGuides && p.guides ? p.guides : { x: [], y: [] });
  };
  const starts = (view: SheetView): Map<string, Transform> => new Map(selectedItems(view).map((i) => [i.id, i.transform]));
  const send = (view: SheetView, start: ReadonlyMap<string, Transform>, by: Transform, kind: TransformKind, phase: 'move' | 'end' | 'cancel'): void =>
    view.props!.onTransform?.(new Map([...start].map(([id, t]) => [id, phase === 'cancel' ? t : compose(by, t)])), kind, phase);

  const showLines = (x: SnapLine | null, y: SnapLine | null): void => {
    const now = performance.now();
    if (!x && !y && (shown.x || shown.y) && !shown.gone) shown = { ...shown, gone: now };
    else if (x || y) shown = { x, y, since: { x: x?.at === shown.x?.at && !shown.gone ? shown.since.x : now, y: y?.at === shown.y?.at && !shown.gone ? shown.since.y : now }, gone: 0 };
  };

  const move = (e: ToolEvent, view: SheetView, phase: 'move' | 'end'): void => {
    const { scale } = view.camera;
    // Was fest liegt, folgt der Hand nicht; mit der Maus zieht man darauf wie auf freiem Blatt einen Rahmen auf.
    if (g?.kind === 'press' && phase === 'move' && !onBlank && e.pointer !== 'touch' && Math.hypot(e.point[0] - g.from[0], e.point[1] - g.from[1]) * scale >= 3) g = { kind: 'marquee', from: g.from, to: e.point, keep: [] };
    if (g?.kind === 'move') {
      let [dx, dy] = [e.point[0] - g.from[0], e.point[1] - g.from[1]];
      if (!g.moved && Math.hypot(dx, dy) * scale < (e.pointer === 'touch' ? 8 : 3)) return;
      g.moved = true;
      if (e.shift) [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy];
      const box = { minX: g.box.minX + dx, minY: g.box.minY + dy, maxX: g.box.maxX + dx, maxY: g.box.maxY + dy };
      const s: Snapped = view.props!.snap && !e.mod ? snapBox(box, g.lines, SNAP_PX / scale) : { dx: 0, dy: 0, x: null, y: null };
      // Springt der Rahmen auf eine Linie oder von ihr weg, holt die Anzeige den Weg mit einer Feder nach.
      const jumped = [s.x?.at !== g.last.x?.at, s.y?.at !== g.last.y?.at];
      if (phase === 'move' && (jumped[0] || jumped[1])) view.spring(jumped[0] ? g.last.dx - s.dx : 0, jumped[1] ? g.last.dy - s.dy : 0);
      g.last = s;
      showLines(phase === 'end' ? null : s.x, phase === 'end' ? null : s.y);
      send(view, g.start, { x: dx + s.dx, y: dy + s.dy, scale: 1, rotation: 0 }, 'move', phase);
    } else if (g?.kind === 'scale') {
      const { frame, handle } = g;
      const back = inverseTransformer(frame.transform);
      const raw = back(e.point);
      const p: Point = [raw[0] - g.grab[0], raw[1] - g.grab[1]];
      const b = frame.box;
      if (g.item?.resizable && (!handle[0] || !handle[1]) && view.props!.onResize) {
        const next = { ...b };
        const least = 4 / frame.transform.scale;
        if (handle[0] < 0) next.minX = Math.min(b.maxX - least, p[0]);
        if (handle[0] > 0) next.maxX = Math.max(b.minX + least, p[0]);
        if (handle[1] < 0) next.minY = Math.min(b.maxY - least, p[1]);
        if (handle[1] > 0) next.maxY = Math.max(b.minY + least, p[1]);
        view.props!.onResize(g.item.id, next, phase);
        return;
      }
      const anchor = e.alt ? center(b) : between(b, [-handle[0], -handle[1]] as unknown as Handle);
      const h = between(b, handle);
      const d: Point = [h[0] - anchor[0], h[1] - anchor[1]];
      const size = d[0] ** 2 + d[1] ** 2 || 1;
      let s = Math.max(1 / Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-6) / frame.transform.scale, ((p[0] - anchor[0]) * d[0] + (p[1] - anchor[1]) * d[1]) / size);
      const place = transformer(frame.transform);
      const fix = place(anchor);
      if (view.props!.snap && !e.mod && Math.abs(frame.transform.rotation % 90) < 1e-6) {
        const end = place([anchor[0] + d[0] * s, anchor[1] + d[1] * s]);
        const far = place(h);
        const x = Math.abs(far[0] - fix[0]) > 1e-6 ? snapValue(end[0], g.lines.x, SNAP_PX / scale) : null;
        const y = Math.abs(far[1] - fix[1]) > 1e-6 ? snapValue(end[1], g.lines.y, SNAP_PX / scale) : null;
        const useX = x && (!y || Math.abs(x.by) <= Math.abs(y.by));
        if (useX) s = (x.line.at - fix[0]) / (far[0] - fix[0]);
        else if (y) s = (y.line.at - fix[1]) / (far[1] - fix[1]);
        showLines(phase === 'move' && useX ? x.line : null, phase === 'move' && y && !useX ? y.line : null);
      }
      send(view, g.start, around(fix, s, 0), 'scale', phase);
    } else if (g?.kind === 'rotate') {
      const c = transformer(g.frame.transform)(center(g.frame.box));
      const own = g.frame.transform.rotation;
      let by = ((Math.atan2(e.point[1] - c[1], e.point[0] - c[0]) - g.from) * 180) / Math.PI;
      if (e.shift) by = Math.round((own + by) / 15) * 15 - own;
      else if (view.props!.snap && !e.mod) {
        const right = Math.round((own + by) / 90) * 90 - own;
        if (Math.abs(right - by) < 2) by = right;
      }
      by = ((((by + 180) % 360) + 360) % 360) - 180;
      g.by = by;
      send(view, g.start, around(c, 1, by), 'rotate', phase);
    } else if (g?.kind === 'marquee') {
      g.to = e.point;
      if (onBlank) return;
      const box = boxOf([g.from, g.to]);
      const hit = view.props!.items.filter((i) => !i.locked && sheetBox(i) && (i.pinned ? contains(box, sheetBox(i)!) : overlaps(sheetBox(i)!, box))).map((i) => i.id);
      const { keep } = g;
      const next = e.shift || e.mod ? [...keep.filter((id) => !hit.includes(id)), ...hit.filter((id) => !keep.includes(id))] : hit;
      const now = view.props!.selection;
      if (next.length !== now.length || next.some((id) => !now.includes(id))) view.props!.onSelect?.(next);
    }
  };

  return {
    id: 'auswahl',
    cursor(e, view) {
      if (g?.kind === 'rotate') return ROTATE;
      const blank = onBlank ? 'text' : 'default';
      if (g?.kind === 'marquee' || !e || !view.props) return blank;
      const f = frameOf(view);
      const h = g?.kind === 'scale' ? { handle: g.handle, rotate: false } : handleAt(view, e);
      if (h?.rotate) return ROTATE;
      if (h && f) {
        const angle = (Math.atan2(h.handle[1], h.handle[0]) * 180) / Math.PI + f.transform.rotation;
        return cursors[((Math.round(angle / 45) % 4) + 4) % 4]!;
      }
      const under = view.props.readOnly ? undefined : pick(view, e.point, 4 / view.camera.scale);
      return !under ? blank : under.pinned ? 'default' : 'move';
    },
    down(e, view) {
      const p = view.props!;
      if (p.readOnly) return false;
      before = p.selection;
      const own = grab?.();
      const h = own ? null : handleAt(view, e);
      const frame = frameOf(view);
      if (h && frame) {
        const start = starts(view);
        view.hold([...start.keys()]);
        if (h.rotate) {
          const c = transformer(frame.transform)(center(frame.box));
          g = { kind: 'rotate', start, frame, from: Math.atan2(e.point[1] - c[1], e.point[0] - c[0]), by: 0 };
        } else {
          const [q, at] = [inverseTransformer(frame.transform)(e.point), between(frame.box, h.handle)];
          const items = selectedItems(view);
          g = { kind: 'scale', handle: h.handle, start, frame, grab: [q[0] - at[0], q[1] - at[1]], lines: lines(view), item: items.length === 1 ? items[0]! : null };
        }
        return true;
      }
      const hit = own ? p.items.find((i) => i.id === own) : pick(view, e.point, (e.pointer === 'touch' ? 12 : 4) / view.camera.scale);
      if (hit) {
        const was = p.selection;
        if (!own && (e.shift || e.mod)) {
          p.onSelect?.(was.includes(hit.id) ? was.filter((id) => id !== hit.id) : [...was, hit.id]);
          return true;
        }
        if (!was.includes(hit.id)) p.onSelect?.([hit.id]);
        // `onSelect` läuft über den Speicher; hier zählt, was gleich ausgewählt ist.
        const ids = was.includes(hit.id) ? was : [hit.id];
        const items = p.items.filter((i) => ids.includes(i.id) && !i.locked && !i.pinned);
        const box = shownBox(view, items, performance.now());
        if (!p.onTransform) return true;
        if (!box) {
          g = { kind: 'press', from: e.point, clicked: hit.id, double: e.double };
          return true;
        }
        view.hold(items.map((i) => i.id));
        const others = p.items.filter((i) => !ids.includes(i.id)).flatMap((i) => sheetBox(i) ?? []);
        g = { kind: 'move', from: e.point, start: new Map(items.map((i) => [i.id, i.transform])), box, moved: false, clicked: hit.id, double: e.double, last: { dx: 0, dy: 0, x: null, y: null }, lines: snapLines(p.paper, others, p.showGuides && p.guides ? p.guides : { x: [], y: [] }) };
        return true;
      }
      if (e.pointer === 'touch') return false;
      const keep = e.shift || e.mod ? p.selection : [];
      if (!onBlank && !keep.length && p.selection.length) p.onSelect?.([]);
      g = { kind: 'marquee', from: e.point, to: e.point, keep };
      return true;
    },
    move: (e, view) => move(e, view, 'move'),
    up(e, view) {
      if (g?.kind === 'press' || (g?.kind === 'move' && !g.moved)) {
        // Erst beim Loslassen, denn auch auf den zweiten Druck darf ein Ziehen folgen.
        if (onClick) onClick(g.clicked, e.point);
        else if (g.double) view.props!.onActivate?.(g.clicked);
        // Klick auf eine von mehreren ausgewählten Ebenen wählt nur sie.
        else if (view.props!.selection.length > 1) view.props!.onSelect?.([g.clicked]);
      } else if (g?.kind === 'marquee' && onBlank) {
        const box = boxOf([g.from, e.point]);
        const large = Math.min(box.maxX - box.minX, box.maxY - box.minY) * view.camera.scale > 12;
        g = null;
        onBlank(large ? box : null, e.point);
      } else move(e, view, 'end');
      showLines(null, null);
      g = null;
      view.hold([]);
    },
    cancel(view) {
      if (g && g.kind !== 'marquee' && g.kind !== 'press' && !(g.kind === 'move' && !g.moved)) send(view, g.start, IDENTITY, g.kind, 'cancel');
      // Ohne Vergleich: Die Eigenschaften können noch den Stand vor dem Griff haben.
      view.props!.onSelect?.([...before]);
      showLines(null, null);
      g = null;
      view.hold([]);
    },
    tap: (e, view) => (onBlank ? onBlank(null, e.point) : view.props!.onSelect?.([])),
    key(e, view) {
      const p = view.props!;
      if (e.key === 'Escape' && p.selection.length) {
        p.onSelect?.([]);
        return true;
      }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || e.metaKey || e.ctrlKey || !p.selection.length || fixed(view)) return false;
      const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      send(view, starts(view), { x: d[0]! * step, y: d[1]! * step, scale: 1, rotation: 0 }, 'move', 'end');
      return true;
    },
    draw(p) {
      const { ctx, view } = p;
      const now = performance.now();
      drawSnapLines(p, shown, now, () => view.schedule());
      const f = frameOf(view, true);
      if (f) {
        const place = transformer(f.transform);
        const pts = corners(f.box).map((c) => p.px(place(c)));
        ctx.strokeStyle = p.color('akzent');
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.stroke();
        if (!fixed(view)) {
          const angle = (f.transform.rotation * Math.PI) / 180;
          const small = Math.hypot(pts[0]![0] - pts[2]![0], pts[0]![1] - pts[2]![1]) < 36;
          for (const h of HANDLES) {
            if (small && !(h[0] && h[1])) continue;
            const [x, y] = p.px(place(between(f.box, h)));
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            ctx.fillStyle = p.color('papier');
            ctx.fillRect(-HANDLE / 2, -HANDLE / 2, HANDLE, HANDLE);
            ctx.strokeRect(-HANDLE / 2, -HANDLE / 2, HANDLE, HANDLE);
            ctx.restore();
          }
          const [cx, cy] = p.px(place(center(f.box)));
          if (!small) {
            ctx.beginPath();
            ctx.moveTo(cx - 5, cy);
            ctx.lineTo(cx + 5, cy);
            ctx.moveTo(cx, cy - 5);
            ctx.lineTo(cx, cy + 5);
            ctx.stroke();
          }
        }
        if (g?.kind === 'rotate') drawLabel(p, view.format(((((f.transform.rotation || g.by) % 360) + 360) % 360), '°'), [pts[2]![0] + 12, pts[2]![1] + 12]);
        if (g?.kind === 'scale') {
          const k = f.transform.scale;
          drawLabel(p, `${view.format((f.box.maxX - f.box.minX) * k)} × ${view.format((f.box.maxY - f.box.minY) * k)}`, [pts[2]![0] + 12, pts[2]![1] + 12]);
        }
      }
      if (g?.kind === 'marquee') {
        const b = grow(boxOf([p.px(g.from), p.px(g.to)]), 0);
        ctx.strokeStyle = ctx.fillStyle = p.color('akzent');
        ctx.lineWidth = 1;
        ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
        ctx.globalAlpha = 0.1;
        ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      }
    },
  };
}

/** Hilfslinien vom Einrasten: wachsen aus dem Rahmen und blenden beim Loslassen aus. */
function drawSnapLines(p: Paint, s: { x: SnapLine | null; y: SnapLine | null; since: { x: number; y: number }; gone: number }, now: number, again: () => void): void {
  const { ctx, view } = p;
  if (!s.x && !s.y) return;
  const left = s.gone ? 1 - (now - s.gone) / ms('mittel') : 1;
  if (left <= 0) {
    s.x = s.y = null;
    return;
  }
  const selected = shownBox(view, selectedItems(view), now);
  if (!selected) return;
  const grown = easing('ruhig');
  ctx.save();
  ctx.fillStyle = p.color('akzent');
  for (const axis of ['x', 'y'] as const) {
    const line = s[axis];
    if (!line) continue;
    const t = (now - s.since[axis]) / ms('mittel');
    if (t < 1) again();
    const u = reducedMotion() ? 1 : grown(t);
    ctx.globalAlpha = left * (reducedMotion() ? Math.min(1, t) : 1);
    const [from, to] = axis === 'x' ? [selected.minY, selected.maxY] : [selected.minX, selected.maxX];
    const [lo, hi] = [from + (Math.min(line.from, from) - from) * u, to + (Math.max(line.to, to) - to) * u];
    if (axis === 'x') {
      const [x, y0] = p.px([line.at, lo]);
      ctx.fillRect(Math.round(x), y0, 1, p.px([0, hi])[1] - y0);
    } else {
      const [x0, y] = p.px([lo, line.at]);
      ctx.fillRect(x0, Math.round(y), p.px([hi, 0])[0] - x0, 1);
    }
  }
  ctx.restore();
  if (s.gone) again();
}

/** Schiebt das Blatt. */
export const handTool: CanvasTool = { id: 'hand', cursor: 'grab' };
/** Klick vergrößert, mit ⌥ verkleinert er; ein aufgezogener Rahmen füllt das Fenster. */
export function createZoomTool(): CanvasTool {
  let from: Point | null = null;
  let to: Point | null = null;
  return {
    id: 'zoom',
    cursor: (e) => (e?.alt ? 'zoom-out' : 'zoom-in'),
    down(e) {
      from = to = e.point;
      return true;
    },
    move: (e) => void (to = e.point),
    up(e, view) {
      const box = boxOf([from!, e.point]);
      from = to = null;
      if ((box.maxX - box.minX) * view.camera.scale > 8 && (box.maxY - box.minY) * view.camera.scale > 8) view.fit(box);
      else view.zoomStep(!e.alt, e.screen);
    },
    cancel: () => void (from = to = null),
    draw(p) {
      if (!from || !to) return;
      const b = boxOf([p.px(from), p.px(to)]);
      p.ctx.strokeStyle = p.color('akzent');
      p.ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    },
  };
}
