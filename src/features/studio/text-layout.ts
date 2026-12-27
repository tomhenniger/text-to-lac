import type { FontFace } from '../../engine/font/face.ts';
import { layoutLayer } from '../../engine/plot/document.ts';
import type { TextLayout } from '../../engine/text/layout.ts';
import { textChars } from '../../engine/text/marks.ts';
import type { Layer, LayerBase, Paper, Point, TextLayer } from '../../engine/types.ts';
import { report } from '../../app/notify.ts';
import { sheet } from '../../app/ui-state.ts';
import { DEFAULT_FONT_ID } from '../../engine/font/builtin.ts';
import { useEditor } from '../../store/editor.ts';
import { loadFont } from '../../store/fonts.ts';
import { useLibrary } from '../../store/library.ts';
import { create } from 'zustand';
import { useStudio } from './state.ts';

/** Wo welches Zeichen steht: für Schreibmarke, Markierung und das Greifen einzelner Buchstaben. Rechnet im Fenster, nicht im Worker. */

export type LayerText = LayerBase & TextLayer;
export const isText = (l: Layer | undefined): l is Layer & LayerText => l?.type === 'text';

/** Vor welchem Zeichen die Marke wie steht. Ebenen-mm. */
export interface Stop {
  x: number;
  line: number;
  top: number;
  bottom: number;
}
export function stopsOf(t: Pick<TextLayer, 'text' | 'size' | 'lineHeight'>, layout: TextLayout): Stop[] {
  const chars = textChars(t.text);
  const size = layout.size || t.size;
  const gap = size * 0.45;
  const at = new Map(layout.glyphs.map((g) => [g.index, g]));
  const line = (n: number): { x: number; top: number; bottom: number } => {
    const l = layout.lines[Math.min(n, layout.lines.length - 1)];
    const base = (l?.baseline ?? size) + Math.max(0, n - layout.lines.length + 1) * (layout.lines.length ? 0 : size * t.lineHeight);
    return { x: l?.x ?? 0, top: base - size * 1.15, bottom: base + size * 0.35 };
  };
  const out: Stop[] = [];
  let [n, x, inside] = [0, line(0).x, null as { index: number; length: number; from: number; to: number } | null];
  let started = false;
  chars.forEach((c, i) => {
    const g = at.get(i);
    if (g) {
      n = g.line;
      inside = { index: i, length: g.length, from: g.box.minX, to: g.box.maxX };
      x = g.box.minX;
      started = true;
    } else if (inside && i < inside.index + inside.length) x = inside.from + ((inside.to - inside.from) * (i - inside.index)) / inside.length;
    const box = layout.lines.length ? line(n) : g ? { top: g.box.minY, bottom: g.box.maxY } : line(n);
    out.push({ x, line: n, top: box.top, bottom: box.bottom });
    if (c === '\n') {
      n++;
      x = line(n).x;
      inside = null;
      started = false;
    } else if (inside && i === inside.index + inside.length - 1) x = inside.to;
    else if (!g && !(inside && i < inside.index + inside.length)) x += started || out.length > 1 ? gap : 0;
  });
  const box = line(n);
  out.push({ x, line: n, top: box.top, bottom: box.bottom });
  return out;
}
/** Stelle, die einem Punkt am nächsten liegt: erst die Zeile, dann darin. */
export function stopAt(stops: readonly Stop[], [x, y]: Point): number {
  const off = (s: Stop): number => Math.max(0, s.top - y, y - s.bottom);
  const least = Math.min(...stops.map(off));
  const rows = stops.map((s, i) => ({ s, i })).filter(({ s }) => off(s) <= least + 1e-6);
  const mid = (s: Stop): number => Math.abs((s.top + s.bottom) / 2 - y);
  const row = rows.reduce((a, b) => (mid(b.s) < mid(a.s) ? b : a)).s.line;
  return stops.reduce((best, s, i) => (s.line === row && (stops[best]!.line !== row || Math.abs(s.x - x) < Math.abs(stops[best]!.x - x)) ? i : best), rows[0]!.i);
}
/** Eine Zeile hoch oder runter, an ihren Anfang oder ihr Ende. */
export function moveStop(stops: readonly Stop[], from: number, how: 'up' | 'down' | 'start' | 'end'): number {
  const here = stops[from]!;
  const inLine = (n: number): number[] => stops.flatMap((s, i) => (s.line === n ? [i] : []));
  if (how === 'start') return inLine(here.line)[0]!;
  if (how === 'end') return inLine(here.line).at(-1)!;
  const row = inLine(here.line + (how === 'up' ? -1 : 1));
  if (!row.length) return how === 'up' ? 0 : stops.length - 1;
  return row.reduce((a, b) => (Math.abs(stops[b]!.x - here.x) < Math.abs(stops[a]!.x - here.x) ? b : a));
}

const faces = new Map<string, FontFace | null>();
/** Zählt hoch, sobald eine Schrift da ist: Dann lohnt es sich, neu zu rechnen. */
export const useFaces = create<{ version: number }>(() => ({ version: 0 }));
function faceOf(id: string): FontFace | null {
  const known = faces.get(id);
  if (known !== undefined) return known;
  faces.set(id, null);
  void loadFont(id).then((face) => {
    if (face) faces.set(id, face);
    useFaces.setState((s) => ({ version: s.version + 1 }));
    sheet.schedule();
  }, report);
  return null;
}
// Eigene Schriften ändern sich beim Erfassen.
useLibrary.subscribe((s, old) => {
  if (s.fonts !== old.fonts) faces.clear();
});

const layouts = new WeakMap<Layer, { paper: Paper; layout: TextLayout; stops: Stop[] }>();
/** Satz und Stellen einer Textebene; null, solange ihre Schrift lädt. */
export function layoutOf(l: Layer & LayerText): { layout: TextLayout; stops: Stop[] } | null {
  const { paper } = useEditor.getState().doc;
  const old = layouts.get(l);
  if (old?.paper === paper) return old;
  const face = faceOf(l.fontId);
  if (!face) return null;
  const layout = layoutLayer(l, face, paper);
  const made = { paper, layout, stops: stopsOf(l, layout) };
  layouts.set(l, made);
  return made;
}

/** Schrift für neuen Text: die zuletzt gewählte, sonst die erste eigene. */
export async function newFace(): Promise<FontFace> {
  const own = useLibrary.getState().fonts[0]?.id;
  for (const id of [useStudio.getState().fontId, own]) {
    const face = id ? await loadFont(id).catch(() => null) : null;
    if (face) return face;
  }
  return (await loadFont(DEFAULT_FONT_ID))!;
}
