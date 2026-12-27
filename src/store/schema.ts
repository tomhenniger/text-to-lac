import { EngineError } from '../engine/errors.ts';
import { PEN_SPEED } from '../engine/pens.ts';
import type { ParamValue, ParamValues } from '../engine/params.ts';
import type { BezierAnchor, Doc, FontMetrics, Glyph, GlyphEntry, HandFont, Layer, LayerBase, PairSpacing, Paper, PathItem, Pen, PenCycle, PenMark, Point, SecondStroke, Stroke, StyleProfile, TextFrame, TextPens, Transform, Underlay, Variation } from '../engine/types.ts';

/**
 * Prüft fremde Daten und baut sie Feld für Feld neu auf. Was nicht zum Schema gehört, kommt nie mit,
 * auch keine geerbten Schlüssel wie `__proto__`.
 */
export type Check<T> = (v: unknown, at: string, count: Count) => T;
/** Punkte einer ganzen Datei; verhindert, dass viele erlaubte Teile zusammen den Speicher füllen. */
export interface Count {
  points: number;
}

const MAX_POINTS = 5_000_000;

export class FormatError extends EngineError {
  constructor(at: string, why: string) {
    super('file-invalid', { de: `Die Datei ist beschädigt oder keine Handschrift-Datei (${at}: ${why}).`, en: `The file is damaged or not a Handschrift file (${at}).` });
  }
}

export const check = <T>(c: Check<T>, v: unknown, at = 'Datei'): T => c(v, at, { points: MAX_POINTS });

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Dateien der alten Anwendung. Ihr Umbau (`v1.ts`) wird erst geladen, wenn es eine ist. */
export const isV1Font = (v: unknown): boolean => isRecord(v) && isRecord(v.glyphsVar);
export const isV1Layout = (v: unknown): boolean => isRecord(v) && v.format === 'handschrift-studio';

export const num = (min: number, max: number): Check<number> => (v, at) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new FormatError(at, 'keine Zahl');
  if (v < min || v > max) throw new FormatError(at, 'Zahl außerhalb der Grenzen');
  return v;
};
export const int = (min: number, max: number): Check<number> => (v, at, n) => Math.round(num(min, max)(v, at, n));
export const text = (max: number): Check<string> => (v, at) => {
  if (typeof v !== 'string') throw new FormatError(at, 'kein Text');
  if (v.length > max) throw new FormatError(at, 'Text zu lang');
  return v;
};
export const bool: Check<boolean> = (v, at) => {
  if (typeof v !== 'boolean') throw new FormatError(at, 'weder wahr noch falsch');
  return v;
};
export const oneOf = <const T extends string | number | null>(...values: T[]): Check<T> => (v, at) => {
  if (!values.includes(v as T)) throw new FormatError(at, 'unbekannter Wert');
  return v as T;
};
export const orNull = <T>(c: Check<T>): Check<T | null> => (v, at, n) => (v === null || v === undefined ? null : c(v, at, n));
export const optional = <T>(c: Check<T>, fallback: T): Check<T> => (v, at, n) => (v === undefined ? fallback : c(v, at, n));
export const list = <T>(c: Check<T>, max: number, min = 0): Check<T[]> => (v, at, n) => {
  if (!Array.isArray(v)) throw new FormatError(at, 'keine Liste');
  if (v.length > max || v.length < min) throw new FormatError(at, 'falsche Anzahl');
  return v.map((x, i) => c(x, `${at}[${i}]`, n));
};
export const object = <T extends object>(shape: { [K in keyof T]-?: Check<T[K]> }): Check<T> => (v, at, n) => {
  if (!isRecord(v)) throw new FormatError(at, 'kein Objekt');
  return Object.fromEntries((Object.entries(shape) as [string, Check<unknown>][]).map(([k, c]) => [k, c(Object.hasOwn(v, k) ? v[k] : undefined, `${at}.${k}`, n)])) as T;
};

const COORD = 1e5;
const point: Check<Point> = (v, at, n) => {
  if (!Array.isArray(v) || v.length < 2) throw new FormatError(at, 'kein Punkt');
  if (--n.points < 0) throw new FormatError(at, 'zu viele Punkte');
  const c = num(-COORD, COORD);
  return [c(v[0], at, n), c(v[1], at, n)];
};
export const stroke: Check<Stroke> = list(point, 500_000, 2);
export const strokes: Check<Stroke[]> = list(stroke, 200_000);
export const id: Check<string> = (v, at, n) => {
  const s = text(100)(v, at, n);
  if (!s) throw new FormatError(at, 'leer');
  return s;
};
/** Richtungs- und Steuerzeichen täuschen in Dateinamen und Listen etwas anderes vor („gnp.exe“). */
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
export const plainName = (s: string): string => s.replace(HIDDEN, '');
export const name: Check<string> = (v, at, n) => plainName(text(300)(v, at, n));
const hex: Check<string> = (v, at) => {
  if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new FormatError(at, 'keine Farbe');
  return v.toLowerCase();
};
const date: Check<string> = (v, at, n) => {
  const s = text(40)(v, at, n);
  if (Number.isNaN(Date.parse(s))) throw new FormatError(at, 'kein Datum');
  return s;
};
const params: Check<ParamValues> = (v, at) => {
  if (!isRecord(v)) throw new FormatError(at, 'kein Objekt');
  const entries = Object.entries(v);
  if (entries.length > 100) throw new FormatError(at, 'zu viele Werte');
  return Object.fromEntries(entries.filter((e): e is [string, ParamValue] => /^[a-z]\w{0,40}$/i.test(e[0]) && (typeof e[1] === 'boolean' || (typeof e[1] === 'number' && Number.isFinite(e[1])) || (typeof e[1] === 'string' && e[1].length < 5000))));
};

const glyph: Check<Glyph> = (v, at, n) => {
  const g = object<Omit<Glyph, 'confidence'>>({ id, advance: num(0, 100_000), strokes, source: oneOf('screen', 'paper', 'import', 'v1'), position: oneOf('any', 'initial', 'medial', 'final') })(v, at, n);
  const c = (v as Record<string, unknown>).confidence;
  return c === undefined ? g : { ...g, confidence: num(0, 1)(c, `${at}.confidence`, n) };
};
export const glyphKey: Check<string> = (v, at, n) => {
  const k = text(120)(v, at, n).normalize('NFC');
  if (!k.trim() || [...k].length > 40) throw new FormatError(at, 'ungültiges Zeichen');
  return k;
};
const metrics = object<FontMetrics>({ upem: oneOf(1000), cap: num(50, 5000), xHeight: num(10, 5000), ascent: num(0, 5000), descent: num(-5000, 0) });
const style = object<StyleProfile>({
  measured: bool,
  slantDeg: num(-60, 60),
  sizeJitter: num(0, 1),
  baselineJitter: num(0, 1000),
  baselineDrift: num(0, 1000),
  letterSpacing: num(-1000, 1000),
  spacingJitter: num(0, 1000),
  wordSpacing: num(0.1, 10),
  connect: num(0, 1),
});
const letter: Check<string> = (v, at, n) => {
  const c = glyphKey(v, at, n);
  if ([...c].length !== 1) throw new FormatError(at, 'kein einzelnes Zeichen');
  return c;
};
const pair = object<PairSpacing>({ left: letter, right: letter, gap: num(-2000, 2000), count: int(0, 1e6) });
export const handFont: Check<HandFont> = (v, at, n) => {
  const f = object<Omit<HandFont, 'pairs' | 'size'>>({
    format: oneOf('handschrift-font'),
    version: oneOf(2),
    id,
    name,
    mode: oneOf('basic', 'detailed'),
    createdAt: date,
    updatedAt: date,
    metrics,
    spaceWidth: num(0, 5000),
    glyphs: list(object<GlyphEntry>({ key: glyphKey, variants: list(glyph, 200) }), 5000),
    style,
  })(v, at, n);
  if (new Set(f.glyphs.map((g) => g.key)).size !== f.glyphs.length) throw new FormatError(at, 'doppeltes Zeichen');
  const { pairs, size } = v as Record<string, unknown>;
  return { ...f, ...(pairs !== undefined && { pairs: list(pair, 20_000)(pairs, `${at}.pairs`, n) }), ...(size !== undefined && { size: num(0.5, 50)(size, `${at}.size`, n) }) };
};

const mm = num(-10_000, 10_000);
const transform = object<Transform>({ x: mm, y: mm, scale: num(0.001, 1000), rotation: num(-36_000, 36_000) });
const paper = object<Paper>({ preset: text(40), w: num(10, 1000), h: num(10, 1000), ruling: oneOf('none', 'lined', 'grid', 'dots'), rulingSpacing: num(1, 200), rulingTop: num(0, 1000), matX: mm, matY: mm, rotation: optional(num(-360, 360), 0) });
/** Fehlt in Projekten, die es noch nicht kannten. */
const maybe = <T>(c: Check<T>): Check<T | undefined> => (v, at, n) => (v === undefined ? undefined : c(v, at, n));
const pen = object<Pen>({ color: hex, width: num(0.05, 20), kind: maybe(oneOf('fine', 'gel', 'marker', 'watercolor')), speed: maybe(num(PEN_SPEED.min, PEN_SPEED.max)), name: maybe(name) });
const second = object<SecondStroke>({ kind: oneOf('shadow', 'outline'), pen, dx: num(-50, 50), dy: num(-50, 50), distance: num(0, 50) });
const layerBase = object<LayerBase>({ id, name, visible: bool, locked: bool, transform, pen, process: oneOf('draw', 'fill', 'cut'), lineWidth: maybe(num(0.05, 30)), second: maybe(second), mirrored: maybe(bool) });
const markList: Check<PenMark[]> = (v, at, n) => {
  const marks = list(object<PenMark>({ from: int(0, 200_000), to: int(0, 200_000), pen }), 50_000)(v, at, n);
  if (marks.some((m, i) => m.to <= m.from || (i > 0 && m.from < marks[i - 1]!.to))) throw new FormatError(at, 'Stellen überschneiden sich');
  return marks;
};
const textPens = object<TextPens>({ marks: markList, auto: orNull(object<PenCycle>({ by: oneOf('line', 'word', 'letter'), order: oneOf('cycle', 'random'), pens: list(pen, 100) })) });
const textFrame = object<TextFrame>({ height: num(1, 5000), fit: bool, maxSize: num(0.5, 500), align: oneOf('top', 'middle', 'bottom'), keepLines: maybe(bool) });
const variation = object<Variation>({ rotation: num(0, 90), size: num(0, 1), baseline: num(0, 2), spacing: num(0, 2), wobble: num(0, 1), drift: num(0, 1), slant: num(0, 60) });
const anchor = object<BezierAnchor>({ x: num(-COORD, COORD), y: num(-COORD, COORD), in: orNull(point), out: orNull(point) });
const pathItem: Check<PathItem> = (v, at, n) => {
  const kind = isRecord(v) ? v.kind : undefined;
  return kind === 'bezier'
    ? object<PathItem & { kind: 'bezier' }>({ kind: oneOf('bezier'), anchors: list(anchor, 20_000, 2), closed: bool, color: orNull(hex) })(v, at, n)
    : object<PathItem & { kind: 'line' }>({ kind: oneOf('line'), points: stroke, color: orNull(hex) })(v, at, n);
};
const width = num(0.1, 2000);
const corner = (v: unknown, at: string, n: Count): Point => {
  const p = point(v, at, n);
  return [Math.max(-1, Math.min(2, p[0])), Math.max(-1, Math.min(2, p[1]))];
};

const CONTENT: { [K in Layer['type']]: Check<Extract<Layer, { type: K }> extends LayerBase & infer C ? Omit<C, keyof LayerBase> : never> } = {
  text: object({
    type: oneOf('text'),
    text: text(200_000),
    fontId: id,
    size: num(0.5, 500),
    width: orNull(num(1, 5000)),
    align: oneOf('left', 'center', 'right'),
    lineHeight: num(0.1, 20),
    letterSpacing: num(-5, 20),
    wordSpacing: num(0, 20),
    slant: num(-60, 60),
    connect: num(0, 1),
    variation,
    seed: int(-2147483648, 4294967295),
    onRuling: bool,
    arrange: oneOf('lines', 'circle'),
    circle: object({ radius: num(1, 2000), inside: bool, repeat: bool }),
    lineOffsets: list(object({ line: int(0, 100_000), dx: mm, dy: mm }), 10_000),
    glyphOverrides: list(object({ index: int(0, 200_000), char: text(120), dx: mm, dy: mm, variant: orNull(int(0, 1000)) }), 50_000),
    pens: maybe(textPens),
    frame: maybe(textFrame),
  }) as never,
  trace: object({ type: oneOf('trace'), imageId: id, width, corners: orNull((v, at, n) => list(corner, 4, 4)(v, at, n)), params }) as never,
  image: object({ type: oneOf('image'), imageId: id, width, style: text(40), params, palette: list(hex, 16), fontId: orNull(id) }) as never,
  path: object({ type: oneOf('path'), paths: list(pathItem, 200_000) }) as never,
  svg: object({ type: oneOf('svg'), source: text(12e6), width, params }) as never,
  generator: object({ type: oneOf('generator'), generator: text(40), params, assetId: orNull(id), fontId: maybe(id) }) as never,
};

const layer: Check<Layer> = (v, at, n) => {
  const type = isRecord(v) ? v.type : undefined;
  if (typeof type !== 'string' || !Object.hasOwn(CONTENT, type)) throw new FormatError(at, 'unbekannte Ebene');
  return { ...layerBase(v, at, n), ...(CONTENT[type as Layer['type']](v, at, n) as object) } as Layer;
};

export const document: Check<Doc> = (v, at, n) => {
  const d = object<Doc>({
    format: oneOf('handschrift-doc'),
    version: oneOf(2),
    id,
    name,
    paper,
    machine: oneOf('A2L'),
    resolution: oneOf(1, 2, 3, 4, 5),
    layers: list(layer, 2000),
    underlay: orNull(object<Underlay>({ imageId: id, x: mm, y: mm, width, rotation: num(-36_000, 36_000), opacity: num(0, 1), visible: bool })),
    pens: maybe(list(pen, 500)),
  })(v, at, n);
  if (new Set(d.layers.map((l) => l.id)).size !== d.layers.length) throw new FormatError(at, 'doppelte Ebene');
  return d;
};
