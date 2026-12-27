import { mapStrokes } from '../geometry.ts';
import { type Job, part } from '../job.ts';
import type { Lettering } from '../lettering.ts';
import type { Lang, Point, Stroke } from '../types.ts';
import { type Camera, cameraAt, VIEWS } from './camera.ts';
import { dashStroke } from './dash.ts';
import type { Mesh } from './mesh.ts';
import { bboxOf, renderView, type SectionPlane, type ViewStyle } from './render.ts';

const move = (s: readonly Stroke[], dx: number, dy: number): Stroke[] => mapStrokes(s, ([x, y]) => [x + dx, y + dy]);
const line = (...p: number[]): Stroke => Array.from({ length: p.length / 2 }, (_, i): Point => [p[i * 2]!, p[i * 2 + 1]!]);
const rect = (x: number, y: number, w: number, h: number): Stroke => line(x, y, x + w, y, x + w, y + h, x, y + h, x, y);

/** Maßstäbe nach ISO 5455. */
const SCALES = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];
export const scaleLabel = (s: number): string => (s >= 1 ? `${+s.toFixed(2)}:1` : `1:${+(1 / s).toFixed(2)}`);

export const formatLength = (mm: number, lang: Lang): string => {
  const t = String(+mm.toFixed(2));
  return lang === 'de' ? t.replace('.', ',') : t;
};

export interface SheetText {
  title: string;
  author: string;
  date: string;
}

export interface TechnicalSheet {
  w: number;
  h: number;
  /** Maßstab als Faktor, null = größter genormter, der passt. */
  scale: number | null;
  /** first = Europa (Draufsicht unten, Ansicht von links rechts), third = USA. */
  method: 'first' | 'third';
  dimensions: boolean;
  frame: boolean;
  titleBlock: boolean;
  /** Seitenansicht als Schnitt an dieser Stelle der Breite (0..1), null = Ansicht. */
  section: number | null;
  ortho: ViewStyle;
  iso: ViewStyle;
  text: SheetText;
}

export interface PlacedView {
  name: 'front' | 'side' | 'top' | 'iso';
  /** Mitte des Modells auf dem Blatt. */
  x: number;
  y: number;
  box: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface SheetResult {
  strokes: Stroke[];
  scale: number;
  views: PlacedView[];
}

const MARGIN = 6;
const GAP = 15;
const DIM = 11;
const TEXT = 3.2;

export function* technicalSheet(mesh: Mesh, o: TechnicalSheet, pen: number, lang: Lang, lettering: Lettering): Job<SheetResult> {
  const [w, d, h] = [0, 1, 2].map((k) => mesh.max[k]! - mesh.min[k]!) as [number, number, number];
  const first = o.method === 'first';
  const [sideYaw, sidePitch] = first ? VIEWS.left : VIEWS.right;
  const cams: Record<PlacedView['name'], Camera> = {
    front: cameraAt(...VIEWS.front),
    side: cameraAt(sideYaw, sidePitch),
    top: cameraAt(...VIEWS.top),
    iso: cameraAt(first ? -45 : 45, VIEWS.iso[1]),
  };
  const isoBox = bboxOf(mesh, cams.iso, 1);
  const [iw, ih] = [isoBox.maxX - isoBox.minX, isoBox.maxY - isoBox.minY];
  const block = o.titleBlock ? { w: Math.min(110, o.w - 2 * MARGIN), h: 22 } : { w: 0, h: 0 };
  const dim = o.dimensions ? DIM : 0;
  const caption = o.section === null ? 0 : 8;
  // Die Marken der Schnittlinie brauchen Platz zwischen Ansicht und Maßlinie.
  const under = o.section === null ? DIM * 0.75 : DIM * 0.75 + 7;
  const rowGap = Math.max(GAP, dim ? under + 6.5 : 0);
  interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
  }
  /**
   * Vorder- und Seitenansicht teilen sich die Höhe, Vorder- und Draufsicht die Breite: So fluchten sie. Die
   * Raumansicht steht im freien Viertel oder daneben. `airX` und `airY` verteilen übrigen Platz auf Ränder und Abstände.
   */
  const place = (s: number, beside: boolean, airX: number, airY: number): { at: Record<PlacedView['name'], Point>; fits: boolean } => {
    const gapX = GAP + 12 * airX;
    const gapY = rowGap + 10 * airY;
    const x0 = MARGIN + 3 + dim;
    const y0 = MARGIN + 3 + caption;
    const upper = (first ? h : d) * s;
    const yLow = y0 + upper + gapY;
    const xSide = x0 + w * s + gapX;
    const yFront = first ? y0 : yLow;
    const views: Record<PlacedView['name'], Rect> = {
      front: { x: x0, y: yFront, w: w * s, h: h * s },
      side: { x: xSide, y: yFront, w: d * s, h: h * s },
      top: { x: x0, y: first ? yLow : y0, w: w * s, h: d * s },
      iso: { x: beside ? xSide + d * s + gapX : xSide, y: first && !beside ? yLow : y0, w: iw * s, h: ih * s },
    };
    // Mit den Maßen belegt eine Ansicht mehr als ihre Fläche.
    const taken: Rect[] = [
      { x: x0 - dim, y: yFront - caption, w: w * s + dim, h: h * s + caption + (dim ? under + 2 : 0) },
      { x: xSide, y: yFront - caption, w: d * s, h: h * s + caption + dim },
      views.top,
      views.iso,
    ];
    const right = Math.max(...taken.map((r) => r.x + r.w));
    const low = Math.max(...taken.map((r) => r.y + r.h));
    const dx = Math.max(0, o.w - MARGIN - 3 - right) * 0.5 * airX;
    const dy = Math.max(0, o.h - MARGIN - 3 - low) * 0.4 * airY;
    for (const r of [...taken, views.front, views.side]) {
      r.x += dx;
      r.y += dy;
    }
    const hit = (p: Rect, q: Rect, pad: number): boolean => p.x < q.x + q.w + pad && q.x < p.x + p.w + pad && p.y < q.y + q.h + pad && q.y < p.y + p.h + pad;
    const title: Rect = { x: o.w - MARGIN * 0.5 - block.w, y: o.h - MARGIN * 0.5 - block.h, w: block.w, h: block.h };
    const fits =
      right + dx <= o.w - MARGIN - 2 &&
      low + dy <= o.h - MARGIN - 2 &&
      taken.every((r, i) => (!o.titleBlock || !hit(r, title, 3)) && taken.slice(i + 1).every((q) => !hit(r, q, 4)));
    const mid = (r: Rect): Point => [r.x + r.w / 2, r.y + r.h / 2];
    return { at: { front: mid(views.front), side: mid(views.side), top: mid(views.top), iso: mid(views.iso) }, fits };
  };
  const tries = (s: number): { at: Record<PlacedView['name'], Point>; fits: boolean }[] => [1, 0.6, 0.3, 0].flatMap((x) => [1, 0.5, 0].flatMap((y) => [place(s, false, x, y), place(s, true, x, y)]));
  const scale = o.scale ?? SCALES.find((s) => tries(s).some((t) => t.fits)) ?? SCALES[SCALES.length - 1]!;
  // Ein von Hand gewählter Maßstab gilt auch dann, wenn die Ansichten sich berühren.
  const options = tries(scale);
  const { at } = options.find((t) => t.fits) ?? options[options.length - 1]!;

  const strokes: Stroke[] = [];
  const views: PlacedView[] = [];
  const names = ['front', 'side', 'top', 'iso'] as const;
  for (let i = 0; i < names.length; i++) {
    const name = names[i]!;
    const plane: SectionPlane | null = name === 'side' && o.section !== null ? { axis: 0, at: o.section } : null;
    const style = name === 'iso' ? o.iso : plane ? { ...o.ortho, hidden: 'visible' as const } : o.ortho;
    const r = yield* part(renderView(mesh, cams[name], scale, style, pen, plane), i / names.length, (i + 1) / names.length);
    let [x, y] = at[name];
    if (name === 'iso') {
      // Schräg gesehen liegt die Mitte des Modells nicht in der Mitte des Bildes.
      x -= ((isoBox.minX + isoBox.maxX) / 2) * scale;
      y -= ((isoBox.minY + isoBox.maxY) / 2) * scale;
    }
    strokes.push(...move(r.strokes, x, y));
    views.push({ name, x, y, box: r.box });
  }

  const box = (n: PlacedView['name'], sw: number, sh: number): { x0: number; x1: number; y0: number; y1: number } => ({
    x0: at[n][0] - (sw * scale) / 2,
    x1: at[n][0] + (sw * scale) / 2,
    y0: at[n][1] - (sh * scale) / 2,
    y1: at[n][1] + (sh * scale) / 2,
  });
  const front = box('front', w, h);
  const side = box('side', d, h);
  if (o.dimensions) {
    const label = (v: number): string => formatLength(v, lang);
    strokes.push(...dimension([front.x0, front.y1], [front.x1, front.y1], under, label(w), pen, lettering));
    strokes.push(...dimension([front.x0, front.y1], [front.x0, front.y0], -DIM * 0.75, label(h), pen, lettering));
    strokes.push(...dimension([side.x0, side.y1], [side.x1, side.y1], DIM * 0.75, label(d), pen, lettering));
  }
  if (o.section !== null) {
    const x = front.x0 + w * scale * o.section;
    strokes.push(...sectionMarks(x, front.y0, front.y1, first ? 1 : -1, pen, lettering));
    const t = lettering('A–A', TEXT * 1.3);
    strokes.push(...move(t.strokes, (side.x0 + side.x1) / 2 - t.width / 2, side.y0 - TEXT * 1.3 - 4));
  }
  if (o.frame) strokes.push(rect(MARGIN * 0.5, MARGIN * 0.5, o.w - MARGIN, o.h - MARGIN));
  if (o.titleBlock) strokes.push(...titleBlock(o.w - MARGIN * 0.5 - block.w, o.h - MARGIN * 0.5 - block.h, block.w, block.h, o.text, scale, o.method, lang, lettering));
  return { strokes, scale, views };
}

/** Maßlinie parallel zu a–b im Abstand `off` (positiv = rechts der Laufrichtung, y nach unten gerechnet). */
export function dimension(a: Point, b: Point, off: number, label: string, pen: number, lettering: Lettering): Stroke[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const n: Point = [-u[1] * Math.sign(off), u[0] * Math.sign(off)];
  const reach = Math.abs(off);
  const put = (along: number, away: number): Point => [a[0] + u[0] * along + n[0] * away, a[1] + u[1] * along + n[1] * away];
  const out: Stroke[] = [
    [put(0, 1), put(0, reach + 1.5)],
    [put(l, 1), put(l, reach + 1.5)],
  ];
  const text = lettering(label, TEXT);
  const arrow = Math.max(2.4, pen * 5);
  // Passen Pfeile und Zahl nicht dazwischen, zeigen die Pfeile von außen und die Zahl steht daneben.
  const inside = l > arrow * 2 + 1.5;
  const roomy = l > text.width + 1.5;
  const head = (at: number, dir: number): Stroke => [put(at + dir * arrow, reach + arrow * 0.17), put(at, reach), put(at + dir * arrow, reach - arrow * 0.17)];
  const from = inside ? 0 : -arrow * 1.8;
  const to = inside ? l : l + arrow * 1.8 + (roomy ? 0 : text.width + 1);
  out.push([put(from, reach), put(to, reach)], head(0, inside ? 1 : -1), head(l, inside ? -1 : 1));
  // Lesbar von unten oder von rechts; die Zahl steht über der Linie.
  const upright = Math.abs(u[0]) > Math.abs(u[1]);
  const mid = put(roomy ? l / 2 : l + arrow * 1.8 + text.width / 2 + 0.5, reach);
  const turned = text.strokes.map((s) =>
    s.map(([x, y]): Point => {
      const lx = x - text.width / 2;
      const ly = y - TEXT - 1.1;
      return upright ? [mid[0] + lx, mid[1] + ly] : [mid[0] + ly, mid[1] - lx];
    }),
  );
  out.push(...turned);
  return out;
}

function sectionMarks(x: number, y0: number, y1: number, dir: 1 | -1, pen: number, lettering: Lettering): Stroke[] {
  const out: Stroke[] = dashStroke(line(x, y0 - 3, x, y1 + 3), [7, 1.4, 0.8, 1.4]);
  for (const y of [y0 - 5, y1 + 5]) {
    const up = y < y0;
    const edge = up ? y0 - 3 : y1 + 3;
    out.push(line(x, edge + (up ? 1.5 : -1.5), x, y, x + dir * 6, y), line(x + dir * 3.6, y - 0.8, x + dir * 6, y, x + dir * 3.6, y + 0.8));
    // Schnittebenen werden an den Enden breit gezeichnet.
    out.push(line(x + pen * 0.6, edge + (up ? 1.5 : -1.5), x + pen * 0.6, y));
    const t = lettering('A', TEXT);
    out.push(...move(t.strokes, x - dir * 1.2 - (dir > 0 ? t.width : 0), y - TEXT / 2));
  }
  return out;
}

function titleBlock(
  x: number,
  y: number,
  w: number,
  h: number,
  text: SheetText,
  scale: number,
  method: 'first' | 'third',
  lang: Lang,
  lettering: Lettering,
): Stroke[] {
  const de = lang === 'de';
  const split = h * 0.52;
  const cols = [0, 0.3, 0.56, 0.8].map((k) => k * w);
  const out: Stroke[] = [line(x, y + h, x, y, x + w, y), line(x, y + split, x + w, y + split), ...cols.slice(1).map((c) => line(x + c, y + split, x + c, y + h))];
  const fit = (t: string, px: number, py: number, size: number, room: number): void => {
    if (!t) return;
    let r = lettering(t, size);
    if (r.width > room) r = lettering(t, (size * room) / r.width);
    out.push(...move(r.strokes, px, py));
  };
  fit(text.title, x + 2.5, y + split * 0.24, split * 0.48, w - 5);
  const cell = (i: number, name: string, value: string): void => {
    const room = (cols[i + 1] ?? w) - cols[i]! - 3;
    fit(name, x + cols[i]! + 1.5, y + split + 1.5, 1.8, room);
    fit(value, x + cols[i]! + 1.5, y + split + 5.2, 3, room);
  };
  cell(0, de ? 'Gezeichnet' : 'Drawn by', text.author);
  cell(1, de ? 'Datum' : 'Date', text.date);
  cell(2, de ? 'Maßstab · mm' : 'Scale · mm', scaleLabel(scale));
  // Kegelstumpf-Zeichen nach ISO 5456-2: sagt, wie die Ansichten angeordnet sind.
  const c: Point = [x + (cols[3]! + w) / 2, y + (split + h) / 2];
  const r = Math.min(2.6, (h - split) * 0.3);
  const round = (cx: number, q: number): Stroke => Array.from({ length: 33 }, (_, i): Point => [cx + Math.cos((i / 16) * Math.PI) * q, c[1] + Math.sin((i / 16) * Math.PI) * q]);
  const side = method === 'first' ? 1 : -1;
  const ring = c[0] + side * r * 1.6;
  const cone = c[0] - side * r * 1.6;
  out.push(round(ring, r), round(ring, r / 2), line(cone - r * 1.1, c[1] - r / 2, cone + r * 1.1, c[1] - r, cone + r * 1.1, c[1] + r, cone - r * 1.1, c[1] + r / 2, cone - r * 1.1, c[1] - r / 2));
  return out;
}

export interface GridView {
  yaw: number;
  pitch: number;
  roll: number;
  style: ViewStyle;
  caption: string;
}

export interface GridSheet {
  w: number;
  h: number;
  columns: number;
  gap: number;
  distance: number | null;
  views: readonly GridView[];
}

/** Freies Raster: gleich große Felder, alle Ansichten im selben Maßstab. */
export function* gridSheet(mesh: Mesh, o: GridSheet, pen: number, lettering: Lettering): Job<{ strokes: Stroke[]; scale: number }> {
  const columns = Math.min(o.columns, o.views.length);
  const rows = Math.ceil(o.views.length / columns);
  const text = o.views.some((v) => v.caption) ? 7 : 0;
  const cw = (o.w - o.gap * (columns - 1)) / columns;
  const ch = (o.h - o.gap * (rows - 1)) / rows - text;
  const cams = o.views.map((v) => cameraAt(v.yaw, v.pitch, v.roll, o.distance));
  const boxes = cams.map((c) => bboxOf(mesh, c, 1));
  const scale = Math.min(...boxes.map((b) => Math.min(cw / (b.maxX - b.minX), ch / (b.maxY - b.minY)))) * 0.97;
  const strokes: Stroke[] = [];
  for (let i = 0; i < o.views.length; i++) {
    const v = o.views[i]!;
    const r = yield* part(renderView(mesh, cams[i]!, scale, v.style, pen), i / o.views.length, (i + 1) / o.views.length);
    const row = Math.floor(i / columns);
    // Eine angefangene letzte Zeile wird mittig gesetzt.
    const inRow = row === rows - 1 ? o.views.length - row * columns : columns;
    const x = (o.w - inRow * cw - (inRow - 1) * o.gap) / 2 + (i % columns) * (cw + o.gap) + cw / 2;
    const y = row * (ch + text + o.gap) + ch / 2;
    strokes.push(...move(r.strokes, x - (r.box.minX + r.box.maxX) / 2, y - (r.box.minY + r.box.maxY) / 2));
    if (v.caption) {
      const t = lettering(v.caption, 3.2);
      strokes.push(...move(t.strokes, x - t.width / 2, y + ch / 2 + 2.5));
    }
  }
  return { strokes, scale };
}
