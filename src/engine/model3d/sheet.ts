import { EngineError } from '../errors.ts';
import { bbox, mapStrokes } from '../geometry.ts';
import { type Job, part } from '../job.ts';
import type { Lettering } from '../lettering.ts';
import type { Lang, Point, Stroke } from '../types.ts';
import { type Camera, cameraAt, VIEWS } from './camera.ts';
import { dashStroke } from './dash.ts';
import { type Extent, type Ortho, pack, type Spots } from './layout.ts';
import type { Mesh } from './mesh.ts';
import { bboxOf, renderView, type SectionPlane, type ViewStyle } from './render.ts';

const move = (s: readonly Stroke[], dx: number, dy: number): Stroke[] => mapStrokes(s, ([x, y]) => [x + dx, y + dy]);
const line = (...p: number[]): Stroke => Array.from({ length: p.length / 2 }, (_, i): Point => [p[i * 2]!, p[i * 2 + 1]!]);
const rect = (x: number, y: number, w: number, h: number): Stroke => line(x, y, x + w, y, x + w, y + h, x, y + h, x, y);

/** Maßstäbe nach ISO 5455. */
export const SCALES = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001, 0.0005, 0.0002, 0.0001];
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
  /** Maßstab der Raumansicht; sie darf kleiner sein, damit die übrigen Ansichten groß bleiben. */
  isoScale: number;
  /** Der gewünschte Maßstab ist zu groß für dieses Blatt; gezeichnet ist der größte passende. */
  tooLarge: boolean;
  views: PlacedView[];
}

const DIM = 8.25;
const TEXT = 3.2;
const LABEL = TEXT * 1.3;
/** Kleiner ist auf der Raumansicht nichts mehr zu erkennen. */
const ISO_LEAST = 24;

type Boxes = { x0: number; x1: number; y0: number; y1: number };
const NAMES = ['front', 'side', 'top', 'iso'] as const;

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
  // Kleine Blätter bekommen ein kleineres Schriftfeld.
  const title = { w: Math.min(110, o.w * 0.67), h: o.h > 130 ? 22 : 18 };
  const sizes: Record<Ortho, readonly [number, number]> = { front: [w, h], side: [d, h], top: [w, d] };
  const flat = (name: Ortho, s: number): Boxes => ({ x0: (-sizes[name][0] * s) / 2, x1: (sizes[name][0] * s) / 2, y0: (-sizes[name][1] * s) / 2, y1: (sizes[name][1] * s) / 2 });

  /** Was um eine Ansicht herum steht, von ihrer Mitte aus. Steht die Seitenansicht frei, sagen Pfeil und Buchstabe, woher man schaut. */
  const marks = (name: Ortho, s: number, loose: boolean, dimensions: boolean): Stroke[] => {
    const v = flat(name, s);
    const out: Stroke[] = [];
    const label = (mm: number): string => formatLength(mm, lang);
    // Die Marken der Schnittlinie brauchen Platz zwischen Ansicht und Maßlinie.
    const under = o.section === null ? DIM : DIM + 7;
    if (dimensions && name === 'front') {
      out.push(...dimension([v.x0, v.y1], [v.x1, v.y1], under, label(w), pen, lettering));
      out.push(...dimension([v.x0, v.y1], [v.x0, v.y0], -DIM, label(h), pen, lettering));
    }
    if (dimensions && name === 'side') out.push(...dimension([v.x0, v.y1], [v.x1, v.y1], DIM, label(d), pen, lettering));
    if (name === 'front' && o.section !== null) out.push(...sectionMarks(v.x0 + w * s * o.section, v.y0, v.y1, first ? 1 : -1, pen, lettering));
    const cut = o.section !== null;
    if (name === 'front' && loose && !cut) {
      const left = bbox(out)?.minX ?? v.x0;
      out.push(...viewArrow(first ? Math.min(left, v.x0) - 2 : v.x1 + 3, 0, first ? 1 : -1, lettering));
    }
    if (name === 'side' && (cut || loose)) {
      const t = lettering(cut ? 'A–A' : 'A', LABEL);
      out.push(...move(t.strokes, -t.width / 2, v.y0 - LABEL - 4));
    }
    return out;
  };
  const extent = (name: Ortho, s: number, strokes: readonly Stroke[]): Extent => {
    const v = flat(name, s);
    const b = bbox(strokes);
    return { l: Math.max(-v.x0, -(b?.minX ?? 0)) + pen, r: Math.max(v.x1, b?.maxX ?? 0) + pen, t: Math.max(-v.y0, -(b?.minY ?? 0)) + pen, b: Math.max(v.y1, b?.maxY ?? 0) + pen };
  };
  const isoScales = (s: number): number[] => {
    const all = SCALES.filter((k) => k < s - 1e-12 && k >= s / 5 && Math.max(iw, ih) * k >= ISO_LEAST);
    return [s, ...all];
  };
  const attempt = (s: number, dimensions: boolean, titled: boolean): Plan | null => {
    const kept = isoScales(s);
    const drawn = (loose: boolean): Record<Ortho, Stroke[]> => ({ front: marks('front', s, loose, dimensions), side: marks('side', s, loose, dimensions), top: marks('top', s, loose, dimensions) });
    const spaces = (m: Record<Ortho, Stroke[]>): Record<Ortho, Extent> => ({ front: extent('front', s, m.front), side: extent('side', s, m.side), top: extent('top', s, m.top) });
    const [row, free] = [drawn(false), drawn(true)];
    const spots = pack({
      w: o.w,
      h: o.h,
      title: titled ? { x: o.w - title.w, y: o.h - title.h, w: title.w, h: title.h } : null,
      first,
      row: spaces(row),
      free: spaces(free),
      iso: kept.map((k) => ({ w: iw * k + 2 * pen, h: ih * k + 2 * pen + (k === s ? 0 : SCALE_NOTE) })),
    });
    return spots && { s, isoScale: kept[spots.isoSize]!, spots, marks: spots.loose ? free : row, titled };
  };
  const wanted = o.scale === null ? null : attempt(o.scale, o.dimensions, o.titleBlock);
  let plan = wanted;
  // Auf winzigem Papier fehlt der Platz für Maße und Schriftfeld; dann bleiben wenigstens die Ansichten.
  for (const [dimensions, titled] of [[o.dimensions, o.titleBlock], [false, o.titleBlock], [false, false]] as const) {
    for (const s of SCALES) {
      if (plan) break;
      if (o.scale === null || s < o.scale) plan = attempt(s, dimensions, titled);
    }
  }
  if (!plan) throw new EngineError('sheet-too-small', { de: 'Auf dieses Blatt passt keine Zeichnung mit vier Ansichten. Nimm ein größeres Papier.', en: 'A drawing with four views does not fit on this sheet. Choose larger paper.' });
  const { s: scale, isoScale, spots } = plan;

  const strokes: Stroke[] = [];
  const views: PlacedView[] = [];
  for (let i = 0; i < NAMES.length; i++) {
    const name = NAMES[i]!;
    const plane: SectionPlane | null = name === 'side' && o.section !== null ? { axis: 0, at: o.section } : null;
    const style = name === 'iso' ? o.iso : plane ? { ...o.ortho, hidden: 'visible' as const } : o.ortho;
    const k = name === 'iso' ? isoScale : scale;
    const r = yield* part(renderView(mesh, cams[name], k, style, pen, plane), i / NAMES.length, (i + 1) / NAMES.length);
    let [x, y] = spots[name];
    if (name === 'iso') {
      if (k !== scale) {
        y -= SCALE_NOTE / 2;
        const t = lettering(scaleLabel(k), TEXT);
        strokes.push(...move(t.strokes, x - t.width / 2, y + (ih * k) / 2 + SCALE_NOTE - TEXT));
      }
      // Schräg gesehen liegt die Mitte des Modells nicht in der Mitte des Bildes.
      x -= ((isoBox.minX + isoBox.maxX) / 2) * k;
      y -= ((isoBox.minY + isoBox.maxY) / 2) * k;
    } else strokes.push(...move(plan.marks[name], x, y));
    strokes.push(...move(r.strokes, x, y));
    views.push({ name, x, y, box: r.box });
  }
  if (o.frame) strokes.push(rect(0, 0, o.w, o.h));
  if (plan.titled) strokes.push(...titleBlock(o.w - title.w, o.h - title.h, title.w, title.h, o.text, scale, o.method, lang, lettering));
  return { strokes, scale, isoScale, tooLarge: o.scale !== null && !wanted, views };
}

/** Platz für den eigenen Maßstab unter der Raumansicht. */
const SCALE_NOTE = 6;
interface Plan {
  s: number;
  isoScale: number;
  spots: Spots;
  marks: Record<Ortho, Stroke[]>;
  titled: boolean;
}

/** Pfeil auf die Vorderansicht zu, mit dem Buchstaben der frei stehenden Ansicht. */
function viewArrow(tip: number, y: number, dir: 1 | -1, lettering: Lettering): Stroke[] {
  const t = lettering('A', LABEL);
  const tail = tip - dir * 9;
  return [line(tail, y, tip, y), line(tip - dir * 3, y - 0.9, tip, y, tip - dir * 3, y + 0.9), ...move(t.strokes, (tail + tip) / 2 - t.width / 2, y - LABEL - 1.6)];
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
  const r = Math.min(2.6, (h - split) * 0.3, (w - cols[3]!) / 6);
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
