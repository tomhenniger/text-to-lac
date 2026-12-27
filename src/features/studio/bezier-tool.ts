import type { BezierAnchor, Point } from '../../engine/types.ts';
import { select, useEditor } from '../../store/editor.ts';
import type { CanvasTool, Paint } from '../../ui/canvas/index.ts';
import { type Bezier, curveOf } from './nodes.ts';
import { addPath, ink, nextPen } from './pen-tool.ts';
import { useDraft } from './state.ts';

/** Pfad aus Ankern: Klick setzt eine Ecke, Ziehen eine Kurve. Alles in Blatt-mm, bis er fertig ist. */
let draft: BezierAnchor[] = [];
let pulling = false;
let closing = false;
let at: Point | null = null;

const setDraft = (next: BezierAnchor[]): void => {
  draft = next;
  useDraft.setState({ count: next.length });
};
const path = (anchors: BezierAnchor[], closed = false): Bezier => ({ kind: 'bezier', anchors, closed, color: null });

export function finishDraft(closed = false): void {
  const anchors = draft;
  setDraft([]);
  pulling = closing = false;
  if (anchors.length > 1) addPath(path(anchors, closed));
}
export const stepBack = (): void => setDraft(draft.slice(0, -1));

const near = (p: Paint['view'], a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) * p.camera.scale < 9;
/** Umschalt hält die Richtung auf 45 Grad. */
const straight = (from: Point, to: Point): Point => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const angle = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI) / 4;
  const l = Math.hypot(dx, dy);
  return [from[0] + Math.cos(angle) * l, from[1] + Math.sin(angle) * l];
};

export const bezierTool: CanvasTool = {
  id: 'bezier',
  cursor: 'crosshair',
  draws: true,
  down(e, view) {
    const [first, last] = [draft[0], draft.at(-1)];
    if (first && draft.length > 1 && near(view, [first.x, first.y], e.point)) {
      closing = pulling = true;
      return true;
    }
    if (last && e.double && near(view, [last.x, last.y], e.point)) {
      finishDraft();
      return true;
    }
    const [x, y] = e.shift && last ? straight([last.x, last.y], e.point) : e.point;
    setDraft([...draft, { x, y, in: null, out: null }]);
    pulling = true;
    return true;
  },
  move(e, view) {
    at = e.point;
    const i = closing ? 0 : draft.length - 1;
    const a = draft[i];
    if (!pulling || !a || near(view, [a.x, a.y], e.point)) return;
    const to = e.shift ? straight([a.x, a.y], e.point) : e.point;
    const out: Point = [to[0] - a.x, to[1] - a.y];
    draft = draft.map((x, k) => (k === i ? { ...x, in: [-out[0], -out[1]], ...(closing && x.out ? {} : { out }) } : x));
  },
  up() {
    pulling = false;
    if (closing) finishDraft(true);
  },
  cancel() {
    if (pulling && !closing) stepBack();
    pulling = closing = false;
  },
  hover: (e) => void (at = e.point),
  key(e) {
    if (e.key === 'Enter' && draft.length) {
      finishDraft();
      return true;
    }
    if (e.key !== 'Escape') return false;
    if (draft.length) finishDraft();
    else if (useEditor.getState().selection.length) select([]);
    else return false;
    return true;
  },
  draw(p) {
    if (!draft.length) return;
    const pen = nextPen();
    if (draft.length > 1) ink(p, [curveOf(path(draft, closing))], pen.color, pen.width);
    if (at && !pulling && p.view.pointer) {
      const closes = draft.length > 1 && near(p.view, [draft[0]!.x, draft[0]!.y], at);
      const to = closes ? draft[0]! : { x: at[0], y: at[1], in: null, out: null };
      p.ctx.save();
      p.ctx.globalAlpha = 0.4;
      ink(p, [curveOf(path([draft.at(-1)!, to]))], pen.color, pen.width);
      p.ctx.restore();
    }
    drawAnchors(p, draft, [draft.length - 1], (q) => q);
  },
};

/** Anker als Quadrate, glatte als Kreise; bei gewählten auch die Griffe. */
export function drawAnchors(p: Paint, anchors: readonly BezierAnchor[], picked: readonly number[], place: (q: Point) => Point): void {
  const { ctx, px, color } = p;
  ctx.save();
  ctx.strokeStyle = color('akzent');
  ctx.lineWidth = 1.5;
  for (const i of picked) {
    const a = anchors[i];
    if (!a) continue;
    for (const h of [a.in, a.out]) {
      if (!h) continue;
      const [from, to] = [px(place([a.x, a.y])), px(place([a.x + h[0], a.y + h[1]]))];
      ctx.beginPath();
      ctx.moveTo(...from);
      ctx.lineTo(...to);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(...to, 3.5, 0, 7);
      ctx.fillStyle = color('papier');
      ctx.fill();
      ctx.stroke();
    }
  }
  anchors.forEach((a, i) => {
    const [x, y] = px(place([a.x, a.y]));
    ctx.fillStyle = color(picked.includes(i) ? 'akzent' : 'papier');
    ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
    ctx.strokeRect(x - 3.5, y - 3.5, 7, 7);
  });
  ctx.restore();
}
