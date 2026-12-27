import { addLayers, newLayer } from '../../app/layers.ts';
import { report } from '../../app/notify.ts';
import { inverseTransformer, transformer } from '../../engine/geometry.ts';
import { frameText, pointText } from '../../engine/place.ts';
import { wordAt } from '../../engine/text/marks.ts';
import type { Layer, Point, TextLayer } from '../../engine/types.ts';
import { textsOf } from '../../i18n/index.ts';
import { dropStep, edit, editLayer, select, useEditor } from '../../store/editor.ts';
import { printerOffset } from '../../store/printers.ts';
import { type Box, type CanvasTool, createSelectTool, drawLabel, itemAt, localBox, type Paint, type SheetView, type ToolEvent } from '../../ui/canvas/index.ts';
import { chooseTool, SELECT, useTool } from '../../app/tool.ts';
import { dragStep, inLayer, layerOf } from './edit.ts';
import { markedRange, setStudio, stopText, useStudio, useTextEdit } from './state.ts';
import { isText, layoutOf, type LayerText, newFace, stopAt } from './text-layout.ts';
import { editorTexts } from './layer-texts.ts';

/** Text direkt auf dem Blatt: schreiben, markieren, einzelne Zeichen und Zeilen verschieben. */

export const field: { current: HTMLTextAreaElement | null } = { current: null };
export const editing = () => {
  const l = layerOf(useTextEdit.getState().id);
  return isText(l) && !l.locked ? l : null;
};
/** Blatt-mm → Ebenen-mm, auch in gespiegelten Ebenen. */
const inside = (l: LayerText, p: Point, w: number): Point => {
  const [x, y] = inverseTransformer(l.transform)(p);
  return [l.mirrored ? w - x : x, y];
};
export const outside = (l: LayerText, w: number): ((p: Point) => Point) => {
  const place = transformer(l.transform);
  return ([x, y]) => place([l.mirrored ? w - x : x, y]);
};

/** Verlässt den Text. Wer nichts geschrieben hat, hinterlässt auch keine leere Ebene. */
export function leaveText(): void {
  const l = layerOf(useTextEdit.getState().id);
  stopText();
  if (!isText(l) || l.text.trim()) return;
  const { past } = useEditor.getState();
  if (past.at(-1) && !past.at(-1)!.doc.layers.some((x) => x.id === l.id)) dropStep();
  else edit({ de: 'Leeren Text entfernt', en: 'Removed empty text' }, (d) => ({ ...d, layers: d.layers.filter((x) => x.id !== l.id) }));
}
export const caret = (id: string, head: number, anchor = head): void => useTextEdit.setState({ id, anchor, head, held: null });

async function create(from: Point, to: Point | null): Promise<void> {
  const face = await newFace();
  const { paper } = useEditor.getState().doc;
  const { content, transform } = to
    ? frameText('', face, paper, { minX: Math.min(from[0], to[0]), minY: Math.min(from[1], to[1]), maxX: Math.max(from[0], to[0]), maxY: Math.max(from[1], to[1]) }, false)
    : pointText('', face, paper, from, printerOffset());
  const layer = newLayer(content, 'Text', transform, useStudio.getState().pen);
  addLayers([layer], { de: 'Text angelegt', en: 'Added text' });
  setStudio({ grab: 'write' });
  caret(layer.id, 0);
}

type Moves = Pick<TextLayer, 'glyphOverrides' | 'lineOffsets'>;
/** Rückt ein Zeichen oder eine Zeile um so viele Ebenen-mm weiter. */
export function shiftPart(t: LayerText, what: 'glyph' | 'line', at: number, [dx, dy]: Point): Moves {
  const near = (v: number): number => Math.round(v * 100) / 100;
  if (what === 'line') {
    const old = t.lineOffsets.find((o) => o.line === at) ?? { line: at, dx: 0, dy: 0 };
    return { glyphOverrides: t.glyphOverrides, lineOffsets: [...t.lineOffsets.filter((o) => o.line !== at), { line: at, dx: near(old.dx + dx), dy: near(old.dy + dy) }] };
  }
  const key = layoutOf(t as Parameters<typeof layoutOf>[0])?.layout.glyphs.find((g) => g.index === at)?.key;
  if (key === undefined) return t;
  const old = t.glyphOverrides.find((o) => o.index === at && o.char === key) ?? { index: at, char: key, dx: 0, dy: 0, variant: null };
  return { lineOffsets: t.lineOffsets, glyphOverrides: [...t.glyphOverrides.filter((o) => o.index !== at), { ...old, dx: near(old.dx + dx), dy: near(old.dy + dy) }] };
}
const MOVED = { glyph: { de: 'Zeichen verschoben', en: 'Moved character' }, line: { de: 'Zeile verschoben', en: 'Moved line' } } as const;
export function resetParts(all: boolean): void {
  const l = editing();
  const { held } = useTextEdit.getState();
  const { grab } = useStudio.getState();
  if (l) editLayer(l.id, { de: 'Verschiebung zurückgesetzt', en: 'Reset position' }, (x) => (isText(x) ? { ...x, glyphOverrides: all ? [] : grab === 'glyph' ? x.glyphOverrides.filter((o) => o.index !== held) : x.glyphOverrides, lineOffsets: all ? [] : grab === 'line' ? x.lineOffsets.filter((o) => o.line !== held) : x.lineOffsets } : x));
}
/** Nimmt eine andere Form desselben Buchstabens. */
export function nextVariant(): void {
  const l = editing();
  const { held } = useTextEdit.getState();
  const g = l && layoutOf(l)?.layout.glyphs.find((x) => x.index === held);
  if (!l || !g || g.variantCount < 2) return;
  editLayer(l.id, { de: 'Andere Form gewählt', en: 'Picked another shape' }, (x) => {
    if (!isText(x)) return x;
    const old = x.glyphOverrides.find((o) => o.index === held && o.char === g.key) ?? { index: g.index, char: g.key, dx: 0, dy: 0, variant: null };
    return { ...x, glyphOverrides: [...x.glyphOverrides.filter((o) => o.index !== held), { ...old, variant: (g.variant + 1) % g.variantCount }] };
  });
}
const nudge = (l: LayerText, by: Point, phase: 'move' | 'end', base: LayerText = l): void => {
  const { grab } = useStudio.getState();
  const { held } = useTextEdit.getState();
  if (grab === 'write' || held === null) return;
  const moved = shiftPart(base, grab, held, by);
  dragStep(MOVED[grab], phase, inLayer(l.id, (x) => (isText(x) ? { ...x, ...moved } : x)));
};

let g: { kind: 'mark'; id: string } | { kind: 'move'; from: Point; base: LayerText; moved: boolean } | { kind: 'frame'; from: Point; to: Point } | { kind: 'layer'; id: string | null; mod: boolean } | null = null;

/** Verschiebt ganze Ebenen, genau wie die Auswahl. Das Werkzeug wechselt erst nach dem Zug, mittendrin bräche er ab. */
const mover = createSelectTool({
  // Der offene Text behält beim Verschieben seinen eigenen Rahmen.
  isQuiet: () => g?.kind !== 'layer' || g.id === editing()?.id,
  grab: () => (g?.kind === 'layer' ? g.id : null),
  onClick(id, point) {
    const l = layerOf(id);
    if (g?.kind === 'layer' && g.id && isText(l)) put(l, point);
  },
});
/** `id`: diese Ebene, sonst, was unter dem Zeiger liegt. */
function lift(id: string | null, e: ToolEvent, view: SheetView): boolean {
  g = { kind: 'layer', id, mod: e.mod };
  if (mover.down!(e, view) !== false) return true;
  // Ein Finger auf freier Stelle schiebt das Blatt.
  g = null;
  chooseTool(SELECT);
  return false;
}
/** ⌘ hat den Zug begonnen und schaltet darin nicht auch noch das Einrasten ab. */
const plain = (e: ToolEvent): ToolEvent => (g?.kind === 'layer' && g.id && g.mod ? { ...e, mod: false } : e);
/** Schreibt niemand mehr, ist die Auswahl dran. */
function dropped(): void {
  if (editing()) field.current?.focus({ preventScroll: true });
  else if (useTool.getState().id === 'text') chooseTool(SELECT);
}

/** Klick in einen Text: Schreibmarke, oder das Zeichen oder die Zeile dort. */
function put(l: LayerText & Layer, point: Point, anchor?: number): void {
  if (useStudio.getState().grab !== 'write') {
    useTextEdit.setState({ id: l.id, anchor: 0, head: 0, held: partAt(l, point) });
    return;
  }
  const t = layoutOf(l);
  const at = t ? stopAt(t.stops, inside(l, point, t.layout.w)) : 0;
  caret(l.id, at, anchor);
}

/** Rahmen um den offenen Text in Ebenen-mm. */
function editBox(l: LayerText & Layer): Box {
  const t = layoutOf(l);
  const h = l.frame?.height ?? Math.max(t?.layout.h ?? 0, l.size * 1.4);
  // Ohne Rahmen reicht die Umrandung über Marke und Buchstaben, sonst schnitte sie die Großbuchstaben an.
  const [minY, maxY] = l.frame || !t ? [0, h] : [Math.min(0, t.stops[0]!.top, ...t.layout.glyphs.map((q) => q.box.minY - 0.5)), Math.max(h, t.stops.at(-1)!.bottom)];
  return { minX: 0, minY, maxX: l.width ?? (t?.layout.w || l.size * 4), maxY };
}
/** Greift der Zeiger den offenen Text als Ganzes? Am Rand des Rahmens, mit ⌘ überall darin. */
function holds(l: LayerText & Layer, e: ToolEvent, view: SheetView): boolean {
  const item = view.props!.items.find((i) => i.id === l.id);
  if (!item || !localBox(item) || (!e.mod && (e.shift || e.double))) return false;
  const b = editBox(l);
  const [x, y] = inside(l, e.point, layoutOf(l)?.layout.w ?? 0);
  const px = l.transform.scale * view.camera.scale;
  const [within, beyond] = e.pointer === 'touch' ? [10, 22] : [6, 10];
  const [dx, dy] = [Math.min(x - b.minX, b.maxX - x), Math.min(y - b.minY, b.maxY - y)];
  if (dx < 0 || dy < 0) return Math.hypot(Math.min(0, dx), Math.min(0, dy)) * px <= beyond;
  // In kleinen Texten bleibt die Mitte dem Schreiben.
  return e.mod || dx * px <= Math.min(within, ((b.maxX - b.minX) * px) / 4) || dy * px <= Math.min(within, ((b.maxY - b.minY) * px) / 4);
}

/** Zeichen oder Zeile unter dem Punkt. */
function partAt(l: Parameters<typeof layoutOf>[0], p: Point): number | null {
  const t = layoutOf(l);
  if (!t) return null;
  const [x, y] = inside(l, p, t.layout.w);
  const reach = t.layout.size * 0.3;
  const hit = t.layout.glyphs
    .map((q) => ({ q, d: Math.hypot(Math.max(0, q.box.minX - x, x - q.box.maxX), Math.max(0, q.box.minY - y, y - q.box.maxY)), c: Math.abs((q.box.minX + q.box.maxX) / 2 - x) }))
    .filter((h) => h.d <= reach)
    .sort((a, b) => a.d - b.d || a.c - b.c)[0]?.q;
  return hit ? (useStudio.getState().grab === 'line' ? hit.line : hit.index) : null;
}

function textAt(p: Point, view: SheetView) {
  const now = editing();
  const reach = 4 / view.camera.scale;
  const items = view.props!.items;
  const own = now && itemAt(items.filter((i) => i.id === now.id), p, reach);
  // Beim Schreiben zählt daneben, was wirklich dort liegt; sonst sucht das Werkzeug nur Text.
  const hit = own ?? itemAt(now ? items : items.filter((i) => isText(layerOf(i.id))), p, reach);
  const l = layerOf(hit?.id);
  return isText(l) ? l : null;
}

export const textTool: CanvasTool = {
  id: 'text',
  cursor(e, view) {
    const l = editing();
    if (g?.kind === 'layer') return g.id ? 'move' : 'default';
    if (!e || !l || g) return 'text';
    return holds(l, e, view) || (useStudio.getState().grab !== 'write' && partAt(l, e.point) !== null) ? 'move' : 'text';
  },
  down(e, view) {
    const now = editing();
    if (now && holds(now, e, view)) return lift(now.id, e, view);
    const writes = useStudio.getState().grab === 'write';
    const hit = textAt(e.point, view);
    if (!hit) {
      if (now) {
        leaveText();
        if (writes) return lift(null, e, view);
        select([]);
        return true;
      }
      g = { kind: 'frame', from: e.point, to: e.point };
      return true;
    }
    if (hit.id !== now?.id) {
      leaveText();
      if (writes || e.mod) return lift(hit.id, e, view);
      select([hit.id]);
    }
    put(hit, e.point, e.shift && now?.id === hit.id ? useTextEdit.getState().anchor : undefined);
    if (!writes) {
      if (useTextEdit.getState().held !== null) g = { kind: 'move', from: e.point, base: hit, moved: false };
    } else if (e.double) {
      const { from, to } = wordAt(hit.text, useTextEdit.getState().head);
      caret(hit.id, to, from);
    } else g = { kind: 'mark', id: hit.id };
    return true;
  },
  move(e, view) {
    if (g?.kind === 'layer') mover.move!(plain(e), view);
    else if (g?.kind === 'frame') g.to = e.point;
    else if (g?.kind === 'mark') {
      const l = editing();
      const t = l && layoutOf(l);
      if (l && t) useTextEdit.setState({ head: stopAt(t.stops, inside(l, e.point, t.layout.w)) });
    } else if (g?.kind === 'move') {
      const d = Math.hypot(e.point[0] - g.from[0], e.point[1] - g.from[1]) * view.camera.scale;
      if (!g.moved && d < 3) return;
      g.moved = true;
      nudge(g.base, delta(g.base, g.from, e.point), 'move', g.base);
    }
  },
  up(e, view) {
    if (g?.kind === 'layer') {
      mover.up!(plain(e), view);
      g = null;
      dropped();
      return;
    }
    const was = g;
    g = null;
    if (was?.kind === 'frame') {
      const big = Math.min(Math.abs(e.point[0] - was.from[0]), Math.abs(e.point[1] - was.from[1])) * view.camera.scale > 12;
      void create(was.from, big ? e.point : null).catch(report);
    } else if (was?.kind === 'move' && was.moved) nudge(was.base, delta(was.base, was.from, e.point), 'end', was.base);
    field.current?.focus({ preventScroll: true });
  },
  cancel(view) {
    if (g?.kind === 'layer') {
      mover.cancel!(view);
      const left = g.id === null;
      g = null;
      if (left || editing()) dropped();
      return;
    }
    if (g?.kind === 'move' && g.moved) dragStep({ de: '', en: '' }, 'cancel', (d) => d);
    g = null;
  },
  key(e) {
    const l = editing();
    if (e.key === 'Escape') {
      if (l && useTextEdit.getState().held !== null) useTextEdit.setState({ held: null });
      else {
        leaveText();
        chooseTool(SELECT);
      }
      return true;
    }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const { held } = useTextEdit.getState();
    if (l && d && held !== null && !e.metaKey && !e.ctrlKey) {
      const step = (e.shiftKey ? 1 : 0.1) / l.transform.scale;
      nudge(l, [d[0]! * step, d[1]! * step], 'end');
      return true;
    }
    if (l && e.key === 'Tab' && useStudio.getState().grab !== 'write') {
      const t = layoutOf(l);
      if (!t) return false;
      const all = useStudio.getState().grab === 'line' ? t.layout.lines.map((_, i) => i) : t.layout.glyphs.map((x) => x.index);
      const next = held === null ? (e.shiftKey ? all.at(-1) : all[0]) : all[all.indexOf(held) + (e.shiftKey ? -1 : 1)];
      if (next === undefined) return false;
      useTextEdit.setState({ held: next });
      return true;
    }
    return false;
  },
  draw(p) {
    if (g?.kind === 'frame') {
      const [[ax, ay], [bx, by]] = [p.px(g.from), p.px(g.to)];
      p.ctx.strokeStyle = p.color('akzent');
      p.ctx.lineWidth = 1.5;
      p.ctx.strokeRect(ax, ay, bx - ax, by - ay);
    }
    const l = editing();
    if (l) drawEditing(p, l);
    mover.draw!(p);
  },
};
const delta = (l: LayerText, from: Point, to: Point): Point => {
  const [a, b] = [inside(l, from, 0), inside(l, to, 0)];
  return [b[0] - a[0], b[1] - a[1]];
};

function drawEditing(p: Paint, l: Parameters<typeof layoutOf>[0]): void {
  const t = layoutOf(l);
  const { ctx } = p;
  const place = outside(l, t?.layout.w ?? l.width ?? 0);
  const shape = (x0: number, y0: number, x1: number, y1: number): void => {
    ctx.beginPath();
    ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Point[]).forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](...p.px(place(q))));
    ctx.closePath();
  };
  const b = editBox(l);
  const over = t !== null && l.frame !== undefined && (t.layout.overflow || t.layout.cut > 0);
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = p.color(over ? 'fehler' : 'akzent');
  shape(b.minX, b.minY, b.maxX, b.maxY);
  ctx.stroke();
  if (t) {
    ctx.fillStyle = p.color('akzent');
    const band = (from: number, to: number, alpha: number): void => {
      ctx.globalAlpha = alpha;
      for (let i = from; i < to; ) {
        const a = t.stops[i]!;
        let k = i;
        while (k < to && t.stops[k + 1]!.line === a.line) k++;
        // Bis zum Zeilenende reicht die Fläche so weit wie das letzte Zeichen der Zeile.
        const last = t.stops[k]!;
        const end = k < to ? Math.max(last.x, ...t.layout.glyphs.filter((q) => q.index === k).map((q) => q.box.maxX)) : last.x;
        shape(a.x, a.top, Math.max(end, a.x + 0.6), a.bottom);
        ctx.fill();
        i = k + 1;
      }
    };
    const n = t.stops.length - 1;
    for (const m of l.pens?.marks ?? []) band(Math.min(m.from, n), Math.min(m.to, n), 0.14);
    const range = markedRange(useTextEdit.getState(), l.id);
    if (range) band(Math.min(range.from, n), Math.min(range.to, n), 0.3);
    const { held } = useTextEdit.getState();
    const { grab } = useStudio.getState();
    if (held !== null && grab !== 'write') {
      const parts = t.layout.glyphs.filter((q) => (grab === 'line' ? q.line === held : q.index === held));
      if (parts.length) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = p.color('akzent');
        shape(Math.min(...parts.map((q) => q.box.minX)), Math.min(...parts.map((q) => q.box.minY)), Math.max(...parts.map((q) => q.box.maxX)), Math.max(...parts.map((q) => q.box.maxY)));
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  if (over) {
    const [x, y] = p.px(place([0, b.maxY]));
    drawLabel(p, textsOf(editorTexts).overflow, [x, y + 8]);
  }
}
