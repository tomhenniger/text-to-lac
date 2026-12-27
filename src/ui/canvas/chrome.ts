import type { Point } from '../../engine/types.ts';
import { type Box, compose, transformBox, union } from './geometry.ts';
import { ms, reducedMotion } from '../motion.ts';
import { localBox, type SceneItem } from './scene.ts';
import { type Paint, RULER, type SheetView, type ToolEvent, type ViewProps } from './view.ts';

/** Rahmen einer Auswahl auf dem Blatt, wie sie gerade zu sehen ist. */
export function shownBox(view: SheetView, items: readonly SceneItem[], now: number): Box | null {
  return union(items.flatMap((i) => {
    const b = localBox(i);
    return b ? [transformBox(b, compose(view.shown(i.id, now), i.transform))] : [];
  }));
}

/** Alles über der Tinte, in jedem Bild neu. Liefert, ob sich noch etwas bewegt. */
export function drawChrome(p: Paint, props: ViewProps, now: number, hovered: ToolEvent | null): boolean {
  const { ctx, view } = p;
  const selected = props.items.filter((i) => props.selection.includes(i.id));
  if (props.area) {
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = p.color('leise');
    ctx.lineWidth = 1;
    const [[x0, y0], [x1, y1]] = [p.px([props.area.minX, props.area.minY]), p.px([props.area.maxX, props.area.maxY])];
    ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(x1 - x0), Math.round(y1 - y0));
    ctx.restore();
  }
  if (props.showGuides && props.guides) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = p.color('akzent');
    for (const x of props.guides.x) ctx.fillRect(Math.round(p.px([x, 0])[0]), 0, 1, view.h);
    for (const y of props.guides.y) ctx.fillRect(0, Math.round(p.px([0, y])[1]), view.w, 1);
    ctx.restore();
  }
  for (const o of props.overlays ?? []) {
    ctx.save();
    o(p);
    ctx.restore();
  }
  ctx.save();
  props.tool.draw?.(p);
  ctx.restore();

  let moving = false;
  const f = view.flashing;
  if (f) {
    const t = (now - f.start) / (ms('mittel') * (reducedMotion() ? 2 : 3));
    const box = shownBox(view, props.items.filter((i) => f.ids.includes(i.id)), now);
    if (t >= 1 || !box) view.flashing = null;
    else {
      moving = true;
      const [a, b] = [p.px([box.minX, box.minY]), p.px([box.maxX, box.maxY])];
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = p.color('akzent');
      ctx.lineWidth = 3;
      ctx.strokeRect(a[0] - 3, a[1] - 3, b[0] - a[0] + 6, b[1] - a[1] + 6);
      ctx.restore();
    }
  }
  if (props.rulers) drawRulers(p, props, shownBox(view, selected, now), hovered);
  if (view.guide) drawGuideLabel(p, view.guide);
  return moving;
}

/** Beschriftung alle …, mittlere und kleine Striche, je mm. */
const STEPS: readonly [number, number, number][] = [[1, 0.5, 0.1], [2, 1, 0.5], [5, 2.5, 0.5], [10, 5, 1], [20, 10, 5], [50, 25, 5], [100, 50, 10], [200, 100, 50], [500, 250, 50]];

function drawRulers(p: Paint, props: ViewProps, box: Box | null, hovered: ToolEvent | null): void {
  const { ctx, view } = p;
  const { scale } = view.camera;
  const { left, top, right, bottom } = props.insets;
  const [w, h] = [view.w - left - right, view.h - top - bottom];
  if (w < 60 || h < 60) return;
  const [label, middle, small] = STEPS.find((s) => s[0] * scale >= 50) ?? STEPS.at(-1)!;
  ctx.save();
  ctx.translate(left, top);
  ctx.font = `11px ${view.font}`;
  ctx.textBaseline = 'alphabetic';
  for (const axis of [0, 1] as const) {
    ctx.save();
    // Die senkrechte Leiste ist die waagerechte, an der Diagonalen gespiegelt; nur die Zahlen stehen anders.
    const length = axis ? h : w;
    const offset = (axis ? view.camera.y - top : view.camera.x - left);
    const at = (v: number): number => v * scale + offset;
    ctx.beginPath();
    ctx.rect(axis ? 0 : RULER, axis ? RULER : 0, axis ? RULER : length - RULER, axis ? length - RULER : RULER);
    ctx.clip();
    ctx.fillStyle = p.color('flaeche');
    ctx.fillRect(0, 0, axis ? RULER : length, axis ? length : RULER);
    if (box) {
      const [from, to] = axis ? [at(box.minY), at(box.maxY)] : [at(box.minX), at(box.maxX)];
      ctx.fillStyle = p.color('akzent-sanft');
      if (axis) ctx.fillRect(0, from, RULER, to - from);
      else ctx.fillRect(from, 0, to - from, RULER);
    }
    const first = Math.floor((RULER - offset) / scale / label) * label;
    ctx.fillStyle = p.color('linie-stark');
    const tick = (v: number, size: number): void => {
      const q = Math.round(at(v));
      if (axis) ctx.fillRect(RULER - size, q, size, 1);
      else ctx.fillRect(q, RULER - size, 1, size);
    };
    const count = Math.round(label / small);
    for (let base = first; at(base) < length; base += label)
      for (let i = 0; i < count; i++) {
        const v = base + i * small;
        tick(v, i === 0 ? RULER : Math.abs((i * small) % middle) < 1e-6 ? 7 : 4);
      }
    ctx.fillStyle = p.color('leise');
    for (let v = first; at(v) < length; v += label) {
      const text = String(v);
      if (axis) {
        ctx.save();
        ctx.translate(10, Math.round(at(v)) + 3);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'end';
        ctx.fillText(text, 0, 0);
        ctx.restore();
      } else ctx.fillText(text, Math.round(at(v)) + 3, 10);
    }
    if (hovered) {
      const q = Math.round(axis ? hovered.screen[1] - top : hovered.screen[0] - left);
      ctx.fillStyle = p.color('schrift');
      if (axis) ctx.fillRect(0, q, RULER, 1);
      else ctx.fillRect(q, 0, 1, RULER);
    }
    ctx.restore();
  }
  ctx.fillStyle = p.color('flaeche');
  ctx.fillRect(0, 0, RULER, RULER);
  ctx.fillStyle = p.color('linie');
  ctx.fillRect(RULER - 1, 0, 1, RULER);
  ctx.fillRect(0, RULER - 1, RULER, 1);
  ctx.restore();
}

/** Kleines Schild mit einem Maß, für Hilfslinien, Größe und Winkel. */
export function drawLabel(p: Paint, text: string, [x, y]: Point): void {
  const { ctx } = p;
  ctx.save();
  ctx.font = `12px ${p.view.font}`;
  const w = ctx.measureText(text).width + 12;
  const [left, top] = [Math.min(p.view.w - w - 4, Math.max(4, x)), Math.min(p.view.h - 24, Math.max(4, y))];
  ctx.fillStyle = p.color('schrift');
  ctx.beginPath();
  ctx.roundRect(left, top, w, 20, 4);
  ctx.fill();
  ctx.fillStyle = p.color('flaeche');
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 6, top + 10.5);
  ctx.restore();
}
const drawGuideLabel = (p: Paint, g: { axis: 'x' | 'y'; at: number }): void => {
  const at = p.px([g.at, g.at]);
  const { left, top } = p.view.insets;
  drawLabel(p, p.view.format(g.at), g.axis === 'x' ? [at[0] + 6, top + 8] : [left + 8, at[1] + 6]);
};
