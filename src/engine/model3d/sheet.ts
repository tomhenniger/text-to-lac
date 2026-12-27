import { EngineError } from '../errors.ts';
import { bbox, mapStrokes } from '../geometry.ts';
import { type Job, part } from '../job.ts';
import type { Lettering } from '../lettering.ts';
import type { Lang, Point, SheetDim, Stroke } from '../types.ts';
import { annotate, type Annotation, inkOf, TEXT } from './annotate.ts';
import { type Camera, cameraAt, center, VIEWS, type Vec3 } from './camera.ts';
import { dashStroke } from './dash.ts';
import { type Extent, type Ortho, pack, type Rect, type Spots } from './layout.ts';
import { type Measure, type Measures, measures } from './measures.ts';
import type { Mesh } from './mesh.ts';
import { camsOf, ORTHO, ownMeasures } from './own.ts';
import { bboxOf, renderView, type SectionPlane, type ViewStyle } from './render.ts';

const move = (s: readonly Stroke[], dx: number, dy: number): Stroke[] => mapStrokes(s, ([x, y]) => [x + dx, y + dy]);
const line = (...p: number[]): Stroke => Array.from({ length: p.length / 2 }, (_, i): Point => [p[i * 2]!, p[i * 2 + 1]!]);
const rect = (x: number, y: number, w: number, h: number): Stroke => line(x, y, x + w, y, x + w, y + h, x, y + h, x, y);

/** Maßstäbe nach ISO 5455. */
export const SCALES = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001, 0.0005, 0.0002, 0.0001];
export const scaleLabel = (s: number): string => (s >= 1 ? `${+s.toFixed(2)}:1` : `1:${+(1 / s).toFixed(2)}`);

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
  dimensions: 'none' | 'outer' | 'all';
  /** Kennungen ausgeschalteter Maße. */
  off?: ReadonlySet<string>;
  /** Eigene Maße, eins je Zeile, siehe `own.ts`. */
  own?: string;
  /** Von Hand gesetzte Lage je Kennung, siehe `fromPut`. */
  put?: ReadonlyMap<string, readonly [number, number]>;
  /** Hieran wird gemessen, wenn das gezeichnete Netz vergröbert ist. */
  exact?: Mesh;
  frame: boolean;
  titleBlock: boolean;
  /** Seitenansicht als Schnitt an dieser Stelle der Breite (0..1), null = Ansicht. */
  section: number | null;
  ortho: ViewStyle;
  iso: ViewStyle;
  text: SheetText;
  /** Breite des Stifts für die Maße; ohne Angabe die der Zeichnung. */
  dimPen?: number;
}

export interface PlacedView {
  name: 'front' | 'side' | 'top' | 'iso';
  /** Mitte des Modells auf dem Blatt. */
  x: number;
  y: number;
  box: { minX: number; minY: number; maxX: number; maxY: number };
  half: readonly [number, number];
}

export interface SheetResult {
  dims: SheetDim[];
  /** Lage der Zahlen und Linien je Ansicht, von deren Mitte aus. */
  annotations: Record<Ortho, Annotation>;
  /** Schriftfeld. */
  title: Rect | null;
  /** Die Zeichnung ohne Maße: Ansichten, Mittellinien, Marken, Rahmen und Schriftfeld. */
  strokes: Stroke[];
  /** Maßlinien, Hilfslinien, Pfeile, Zahlen und Hinweislinien. */
  dimStrokes: Stroke[];
  scale: number;
  /** Maßstab der Raumansicht; sie darf kleiner sein, damit die übrigen Ansichten groß bleiben. */
  isoScale: number;
  /** Der gewünschte Maßstab ist zu groß für dieses Blatt; gezeichnet ist der größte passende. */
  tooLarge: boolean;
  views: PlacedView[];
}

const LABEL = TEXT * 1.3;
/** Kleiner ist auf der Raumansicht nichts mehr zu erkennen. */
const ISO_LEAST = 20;
/** Für mehr Maße schrumpft die Vorderansicht nicht unter diese Länge. */
const LEGIBLE = 24;

type Boxes = { x0: number; x1: number; y0: number; y1: number };
const NAMES = ['front', 'side', 'top', 'iso'] as const;

/** Misst ein eigenes Maß dasselbe wie ein erkanntes, bleibt nur das eigene. */
function sameDim(a: Measure, b: Measure): boolean {
  if (a.view !== b.view || a.text !== b.text || b.count > 1) return false;
  const close = (p: Vec3, q: Vec3): boolean => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.02;
  if (a.shape.type === 'linear' && b.shape.type === 'linear') {
    const { axis } = a.shape;
    const range = (s: typeof a.shape): number[] => [s.a[0]![axis], s.b[0]![axis]].sort((x, y) => x - y);
    const [p, q] = [range(a.shape), range(b.shape)];
    return axis === b.shape.axis && Math.abs(p[0]! - q[0]!) < 0.02 && Math.abs(p[1]! - q[1]!) < 0.02;
  }
  if (a.shape.type === 'note' && b.shape.type === 'note') return b.shape.spots.length === 1 && b.shape.spots.some((s) => close(s.c, (a.shape as typeof b.shape).spots[0]!.c));
  return a.shape.type === 'angle' && b.shape.type === 'angle' && close(a.shape.at, b.shape.at);
}

/** Ragt etwas von Hand Gesetztes über das Blatt, sucht es sich seinen Platz wieder selbst. */
export function* technicalSheet(mesh: Mesh, o: TechnicalSheet, pen: number, lang: Lang, lettering: Lettering): Job<SheetResult> {
  const r = yield* compose(mesh, o, pen, lang, lettering);
  if (!o.put?.size) return r;
  const by = o.dimPen ?? pen;
  const astray = r.dims.filter((d) => o.put!.has(d.id) && d.strokes.some((s) => s.some(([x, y]) => x < by || y < by || x > o.w - by || y > o.h - by)));
  if (!astray.length) return r;
  return yield* compose(mesh, { ...o, put: new Map([...o.put].filter(([id]) => !astray.some((d) => d.id === id))) }, pen, lang, lettering);
}

function* compose(mesh: Mesh, o: TechnicalSheet, pen: number, lang: Lang, lettering: Lettering): Job<SheetResult> {
  const [w, d, h] = [0, 1, 2].map((k) => mesh.max[k]! - mesh.min[k]!) as [number, number, number];
  const first = o.method === 'first';
  const dimPen = o.dimPen ?? pen;
  const views = camsOf(o.method);
  const cams: Record<PlacedView['name'], Camera> = {
    ...views,
    iso: cameraAt(first ? -45 : 45, VIEWS.iso[1]),
  };
  const isoBox = bboxOf(mesh, cams.iso, 1);
  const [iw, ih] = [isoBox.maxX - isoBox.minX, isoBox.maxY - isoBox.minY];
  // Kleine Blätter bekommen ein kleineres Schriftfeld.
  const title = { w: Math.min(110, o.w * 0.67), h: o.h > 130 ? 22 : 18 };
  const sizes: Record<Ortho, readonly [number, number]> = { front: [w, h], side: [d, h], top: [w, d] };
  const flat = (name: Ortho, s: number): Boxes => ({ x0: (-sizes[name][0] * s) / 2, x1: (sizes[name][0] * s) / 2, y0: (-sizes[name][1] * s) / 2, y1: (sizes[name][1] * s) / 2 });

  const exact = o.exact ?? mesh;
  const off = o.dimensions === 'none';
  const all: Measures = off ? { list: [], axes: [] } : yield* part(measures(exact, views), 0, 0.12);
  const own = off ? { found: [], lost: [] } : yield* part(ownMeasures(exact, o.own ?? '', views), 0.12, 0.15);
  const list = [...own.found, ...all.list.filter((m) => (o.dimensions === 'all' || m.rank === 0) && !own.found.some((x) => sameDim(x, m)))].map((m) => {
    const put = o.put?.get(m.id);
    return put ? { ...m, put } : m;
  });
  const wantedDims = list.filter((m) => !o.off?.has(m.id));
  const cut = o.section !== null;

  /** Was um eine Ansicht herum steht, von ihrer Mitte aus. Steht die Seitenansicht frei, sagen Pfeil und Buchstabe, woher man schaut. */
  const marks = (name: Ortho, s: number, loose: boolean, chosen: readonly Measure[]): Marks => {
    const v = flat(name, s);
    const fixed: Stroke[] = [];
    const blocks: Rect[] = [];
    const block = (strokes: readonly Stroke[]): void => {
      const b = bbox(strokes);
      if (b) blocks.push({ x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY });
    };
    if (name === 'front' && cut) {
      fixed.push(...sectionMarks(v.x0 + w * s * o.section!, v.y0, v.y1, first ? 1 : -1, pen, lettering));
      block(fixed.filter((q) => q.every((p) => p[1] <= v.y0)));
      block(fixed.filter((q) => q.every((p) => p[1] >= v.y1)));
    }
    if (name === 'side' && (cut || loose)) {
      const t = lettering(cut ? 'A–A' : 'A', LABEL);
      fixed.push(...move(t.strokes, -t.width / 2, v.y0 - LABEL - 4));
      block(fixed);
    }
    const here = chosen.filter((m) => m.view === name);
    const key = `${name} ${s} ${name === 'side' && loose && !cut} ${here.map((m) => m.id).join(' ')}`;
    let notes = annotated.get(key);
    if (!notes) {
      notes = annotate(here, o.dimensions === 'all' ? all.axes : [], { camera: cams[name], center: middle, scale: s, half: [v.x1, v.y1], blocks, pen: dimPen, lang, lettering });
      annotated.set(key, notes);
    }
    // Was jemand von Hand gesetzt hat, darf den Maßstab nicht ändern.
    const dims = inkOf(notes, (id) => !o.put?.has(id));
    fixed.push(...notes.centers);
    if (name === 'front' && loose && !cut) {
      const b = bbox([...fixed, ...dims]);
      fixed.push(...viewArrow(first ? Math.min(b?.minX ?? v.x0, v.x0) - 2 : Math.max(b?.maxX ?? v.x1, v.x1) + 2, 0, first ? 1 : -1, lettering));
    }
    return { strokes: fixed, dims, notes };
  };
  const middle: Vec3 = center(exact);
  const annotated = new Map<string, Annotation>();
  const extent = (name: Ortho, s: number, { strokes, dims }: Marks): Extent => {
    const v = flat(name, s);
    const [b, d] = [bbox(strokes), bbox(dims)];
    const side = (view: number, ink = 0, dim = 0): number => Math.max(Math.max(view, ink) + pen, dim + dimPen);
    return { l: side(-v.x0, b ? -b.minX : 0, d ? -d.minX : 0), r: side(v.x1, b?.maxX, d?.maxX), t: side(-v.y0, b ? -b.minY : 0, d ? -d.minY : 0), b: side(v.y1, b?.maxY, d?.maxY) };
  };
  const isoScales = (s: number): number[] => {
    const all = SCALES.filter((k) => k < s - 1e-12 && k >= s / 5 && Math.max(iw, ih) * k >= ISO_LEAST);
    return [s, ...all];
  };
  const attempt = (s: number, chosen: readonly Measure[], titled: boolean): Plan | null => {
    const kept = isoScales(s);
    const drawn = (loose: boolean): Record<Ortho, Marks> => ({ front: marks('front', s, loose, chosen), side: marks('side', s, loose, chosen), top: marks('top', s, loose, chosen) });
    const spaces = (m: Record<Ortho, Marks>): Record<Ortho, Extent> => ({ front: extent('front', s, m.front), side: extent('side', s, m.side), top: extent('top', s, m.top) });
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
    const m = spots?.loose ? free : row;
    const missing = wantedDims.length - chosen.length + ORTHO.reduce((n, v) => n + m[v].notes.crowded.length, 0);
    return spots && { s, isoScale: kept[spots.isoSize]!, spots, marks: m, titled, missing };
  };
  /** Der größte Maßstab, bei dem wenigstens die Außenmaße passen. */
  const largest = (from: number | null, chosen: readonly Measure[], titled: boolean): Plan | null => {
    for (const s of SCALES) {
      const p = from !== null && s >= from ? null : attempt(s, chosen, titled);
      if (p) return p;
    }
    return null;
  };
  // Wichtige zuerst; was an einer Hinweislinie hängt, bleibt beisammen.
  const units: Measure[][] = [];
  for (const m of [...wantedDims].sort((a, b) => a.rank - b.rank)) {
    const mate = m.group && units.find((u) => u[0]!.group === m.group && u[0]!.view === m.view);
    if (mate) mate.push(m);
    else units.push([m]);
  }
  const basic = wantedDims.filter((m) => m.rank <= 0);
  const wanted = o.scale === null ? null : attempt(o.scale, basic, o.titleBlock);
  // Auf winzigem Papier fehlt der Platz für Maße und Schriftfeld; dann bleiben wenigstens die Ansichten.
  let plan = wanted ?? largest(o.scale, basic, o.titleBlock) ?? largest(o.scale, [], o.titleBlock) ?? largest(o.scale, [], false);
  if (plan && plan.missing) {
    // Ein bis zwei Stufen kleiner, wenn dadurch mehr Maße Platz finden; sonst fallen die unwichtigsten weg.
    const { s, titled } = plan;
    const at = SCALES.indexOf(s);
    const steps = wanted ? [s] : SCALES.slice(at, at + 3).filter((k) => k === s || Math.max(w, d, h) * k >= LEGIBLE);
    const cost = (p: Plan): number => p.missing + (SCALES.indexOf(p.s) - at) * 1.5;
    for (const k of steps) {
      const consider = (chosen: Measure[]): Plan | null => {
        const p = attempt(k, chosen, titled);
        if (p && cost(p) < cost(plan!)) plan = p;
        return p;
      };
      if (consider(wantedDims)) continue;
      // Nicht alle auf einmal: so viele der wichtigsten, wie passen, danach einzeln, was noch in eine Lücke geht.
      let [lo, hi] = [0, units.length];
      while (hi - lo > 1) {
        const n = (lo + hi) >> 1;
        if (consider(units.slice(0, n).flat())) lo = n;
        else hi = n;
        yield 0.15;
      }
      let kept = units.slice(0, lo);
      for (const unit of units.slice(hi, hi + 16)) {
        if (consider([...kept, unit].flat())) kept = [...kept, unit];
        yield 0.15;
      }
    }
  }
  if (!plan) throw new EngineError('sheet-too-small', { de: 'Auf dieses Blatt passt keine Zeichnung mit vier Ansichten. Nimm ein größeres Papier.', en: 'A drawing with four views does not fit on this sheet. Choose larger paper.' });
  const { s: scale, isoScale, spots } = plan;

  const strokes: Stroke[] = [];
  const dimStrokes: Stroke[] = [];
  const placed: PlacedView[] = [];
  for (let i = 0; i < NAMES.length; i++) {
    const name = NAMES[i]!;
    const plane: SectionPlane | null = name === 'side' && o.section !== null ? { axis: 0, at: o.section } : null;
    const style = name === 'iso' ? o.iso : plane ? { ...o.ortho, hidden: 'visible' as const } : o.ortho;
    const k = name === 'iso' ? isoScale : scale;
    const r = yield* part(renderView(mesh, cams[name], k, style, pen, plane), 0.2 + (0.8 * i) / NAMES.length, 0.2 + (0.8 * (i + 1)) / NAMES.length);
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
    } else {
      strokes.push(...move(plan.marks[name].strokes, x, y));
      dimStrokes.push(...move(inkOf(plan.marks[name].notes), x, y));
    }
    strokes.push(...move(r.strokes, x, y));
    placed.push({ name, x, y, box: r.box, half: name === 'iso' ? [(iw * k) / 2, (ih * k) / 2] : [(sizes[name][0] * k) / 2, (sizes[name][1] * k) / 2] });
  }
  if (o.frame) strokes.push(rect(0, 0, o.w, o.h));
  if (plan.titled) strokes.push(...titleBlock(o.w - title.w, o.h - title.h, title.w, title.h, o.text, scale, o.method, lang, lettering));
  const shown = plan.marks;
  const dims = list.map((m): SheetDim => {
    const { notes } = shown[m.view];
    const [x, y] = spots[m.view];
    const ink = notes.dims.get(m.id);
    const leader = notes.leaders.find((l) => l.ids.includes(m.id));
    const strokes = ink ? [...ink, ...(leader?.strokes ?? [])] : [];
    const leads = leader?.ids[0] ?? m.id;
    const text = notes.texts.find((t) => t.id === leads)?.rect;
    const main = ink?.[0] ?? [];
    const [a, b] = m.shape.type === 'angle' ? [main[main.length >> 1], main[main.length >> 1]] : [main[0], main.at(-1)];
    const at: Point = m.shape.type === 'note' && text ? [x + text.x + text.w / 2, y + text.y + text.h / 2] : a && b ? [x + (a[0] + b[0]) / 2, y + (a[1] + b[1]) / 2] : [x, y];
    return { id: m.id, kind: m.kind, what: m.what, text: m.text, count: m.count, view: m.view, state: ink ? 'shown' : o.off?.has(m.id) ? 'off' : 'crowded', strokes: move(strokes, x, y), at, leads };
  });
  for (const id of own.lost) dims.push({ id, kind: 'distance', what: 'own', text: '', count: 1, view: 'front', state: 'lost', strokes: [], at: [0, 0], leads: id });
  return { strokes, dimStrokes, scale, isoScale, tooLarge: o.scale !== null && !wanted, views: placed, dims, annotations: { front: shown.front.notes, side: shown.side.notes, top: shown.top.notes }, title: plan.titled ? { x: o.w - title.w, y: o.h - title.h, w: title.w, h: title.h } : null };
}

/** Platz für den eigenen Maßstab unter der Raumansicht. */
const SCALE_NOTE = 6;
interface Plan {
  s: number;
  isoScale: number;
  spots: Spots;
  marks: Record<Ortho, Marks>;
  titled: boolean;
  /** So viele Maße fehlen. */
  missing: number;
}
interface Marks {
  /** Marken der Zeichnung: Schnittlinie, Blickpfeil, Mittellinien. */
  strokes: Stroke[];
  /** Tinte der Maße, die das Blatt selbst gesetzt hat. */
  dims: Stroke[];
  notes: Annotation;
}

/** Pfeil auf die Vorderansicht zu, mit dem Buchstaben der frei stehenden Ansicht. */
function viewArrow(tip: number, y: number, dir: 1 | -1, lettering: Lettering): Stroke[] {
  const t = lettering('A', LABEL);
  const tail = tip - dir * 9;
  return [line(tail, y, tip, y), line(tip - dir * 3, y - 0.9, tip, y, tip - dir * 3, y + 0.9), ...move(t.strokes, (tail + tip) / 2 - t.width / 2, y - LABEL - 1.6)];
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
    fit(value, x + cols[i]! + 1.5, y + split + (h - split) * 0.49, 3, room);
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
