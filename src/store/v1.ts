import { autoAdvance, newFont } from '../engine/font/build.ts';
import { type FontFace, V1_METRICS } from '../engine/font/face.ts';
import { generator } from '../engine/generators/index.ts';
import { bbox } from '../engine/geometry.ts';
import { newDoc, newPaper, PAPERS } from '../engine/papers.ts';
import { defaults, type Param, type ParamValue, resolveParams } from '../engine/params.ts';
import { drawLayer } from '../engine/plot/document.ts';
import type { Doc, Drawing, Glyph, HandFont, Layer, LayerBase, LayerContent, PathItem, Point, ProcessKind, Resolution, Stroke, TextLayer } from '../engine/types.ts';
import { newId, now } from './ids.ts';
import { check, type Check, FormatError, glyphKey, isRecord, list, num, stroke, text } from './schema.ts';

/** Schriften und Layouts aus v1. Fehlerhafte Einzelteile fallen weg, damit der Rest nicht verloren geht. */

const tolerant = <T>(c: Check<T>): Check<T[]> => (v, at, n) =>
  (Array.isArray(v) ? v : []).slice(0, 200_000).flatMap((x) => {
    const before = n.points;
    try {
      return [c(x, at, n)];
    } catch (e) {
      // Sind die Punkte der ganzen Datei aufgebraucht, ist sie zu groß und nicht nur ein Strich kaputt.
      if (n.points < 0 || before < 0) throw e;
      return [];
    }
  });
const strokesV1 = tolerant(stroke);
const field = (v: unknown, key: string): unknown => (isRecord(v) && Object.hasOwn(v, key) ? v[key] : undefined);
const numberOr = (v: unknown, fallback: number, min = -1e5, max = 1e5): number => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

export const isV1Font = (v: unknown): boolean => isRecord(field(v, 'glyphsVar'));
export const isV1Layout = (v: unknown): boolean => field(v, 'format') === 'handschrift-studio';

export function fontFromV1(v: unknown, id: string = newId()): HandFont {
  return check((raw, at, n): HandFont => {
    const source = field(raw, 'glyphsVar');
    if (!isRecord(source)) throw new FormatError(at, 'keine Buchstaben');
    const chars = Object.entries(source);
    if (chars.length > 5000) throw new FormatError(at, 'zu viele Zeichen');
    // v1 rechnete fest mit 1000 Einheiten; andere Werte stammen aus fremden Dateien.
    const k = 1000 / numberOr(field(raw, 'upem'), 1000, 1, 1e5);
    const base = newFont(id, text(300)(field(raw, 'name') ?? 'Handschrift', at, n).trim() || 'Handschrift', 'detailed', now());
    const glyphs = new Map<string, Glyph[]>();
    let space: number | null = null;
    for (const [char, variants] of chars) {
      if (char === ' ') {
        space = numberOr(field(Array.isArray(variants) ? variants[0] : null, 'adv'), 0, 0, 5000) * k || null;
        continue;
      }
      let key: string;
      try {
        key = glyphKey(char, at, n);
      } catch {
        continue;
      }
      const made = list((g, where, c): Glyph | null => {
        const strokes = strokesV1(field(g, 'strokes'), where, c).map((s) => s.map(([x, y]): Point => [x * k, y * k]));
        if (!strokes.length) return null;
        return { id: newId(), advance: numberOr(field(g, 'adv'), 0, 0, 1e5) * k || autoAdvance(strokes), strokes, source: 'v1', position: 'any' };
      }, 200)(Array.isArray(variants) ? variants : [], at, n).filter((g) => g !== null);
      if (made.length) glyphs.set(key, [...(glyphs.get(key) ?? []), ...made]);
    }
    if (!glyphs.size) throw new FormatError(at, 'keine Buchstaben');
    const m = (key: string, fallback: number, lo: number, hi: number): number => numberOr(field(raw, key), fallback / k, lo / k, hi / k) * k;
    return {
      ...base,
      metrics: { upem: 1000, cap: m('capheight', V1_METRICS.cap, 50, 5000), xHeight: m('xheight', V1_METRICS.xHeight, 10, 5000), ascent: m('ascent', V1_METRICS.ascent, 0, 5000), descent: m('descent', V1_METRICS.descent, -5000, 0) },
      ...(space !== null && { spaceWidth: space }),
      glyphs: [...glyphs].map(([key, variants]) => ({ key, variants })),
    };
  }, v, 'Schrift');
}

const PROCESS: ReadonlyMap<unknown, ProcessKind> = new Map([['KCPenDraw', 'draw'], ['KCPenDrawFill', 'fill'], ['KCBasicCut', 'cut']]);
/** Schrift zu einer Kennung; v1 nannte eigene Schriften „hw_…“. */
export type FontLookup = (id: string) => Promise<FontFace | null>;

const colorV1 = (v: unknown): string | null => {
  const c = typeof v === 'string' ? v.split(' ').slice(0, 3).map(Number) : [];
  return c.length === 3 && c.every((x) => x >= 0 && x <= 255) ? `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}` : null;
};

export async function docFromV1(v: unknown, fonts: FontLookup): Promise<Doc> {
  if (!isV1Layout(v)) throw new FormatError('Layout', 'unbekanntes Format');
  const layers = field(v, 'layers');
  if (!Array.isArray(layers) || layers.length > 2000) throw new FormatError('Layout', 'keine Ebenen');
  const matW = numberOr(field(v, 'matW'), 300, 10, 1000);
  const matH = numberOr(field(v, 'matH'), 300, 10, 1000);
  const known = PAPERS.find((p) => p.id === field(v, 'paper'));
  const paper = known && known.id !== 'none' ? newPaper(known.id) : newPaper('none');
  // v1 legte das Blatt mittig auf seine Matte. Bei anderer Mattengröße gilt deren Mitte.
  if (paper.preset !== 'none') Object.assign(paper, { matX: (matW - paper.w) / 2, matY: (matH - paper.h) / 2 });
  const doc = newDoc(newId(), text(300)(field(v, 'fname') ?? 'Projekt', 'Layout', { points: 0 }) || 'Projekt', paper);
  doc.resolution = Math.round(numberOr(field(v, 'quality'), 3, 1, 5)) as Resolution;
  const count = { points: 5_000_000 };
  for (const l of layers) {
    const made = await layerFromV1(l, doc, fonts, count);
    if (made) doc.layers.push(made);
  }
  return doc;
}

async function layerFromV1(l: unknown, doc: Doc, fonts: FontLookup, count: { points: number }): Promise<Layer | null> {
  const t = field(l, 'transform');
  const inputs = field(l, 'params');
  const place = {
    x: numberOr(field(t, 'x'), 0, -5000, 5000) - doc.paper.matX,
    y: numberOr(field(t, 'y'), 0, -5000, 5000) - doc.paper.matY,
    scale: numberOr(field(t, 'scale'), 1, 0.001, 1000),
    rotation: (numberOr(field(t, 'rot'), 0, -1000, 1000) * 180) / Math.PI,
    w: numberOr(field(l, 'cw'), 0, 0, 1e4),
    h: numberOr(field(l, 'ch'), 0, 0, 1e4),
  };
  const base = (color: string | null): LayerBase => ({
    id: newId(),
    name: String(field(l, 'name') ?? field(l, 'label') ?? 'Ebene').slice(0, 300),
    visible: field(l, 'visible') !== false,
    locked: false,
    transform: { x: 0, y: 0, scale: place.scale, rotation: place.rotation },
    pen: { color: colorV1(field(l, 'color')) ?? color ?? '#1a1a1a', width: numberOr(field(inputs, 'inpPenW'), 0.5, 0.05, 20) },
    process: PROCESS.get(field(l, 'mode')) ?? 'draw',
  });
  /** v1 drehte um die Mitte des Inhalts. `middle` ist derselbe Punkt in Koordinaten der neuen Ebene. */
  const at = (layer: Layer, middle: Point): Layer => {
    const a = (place.rotation * Math.PI) / 180;
    const [mx, my] = [middle[0] * place.scale, middle[1] * place.scale];
    const cx = place.x + (place.w / 2) * place.scale;
    const cy = place.y + (place.h / 2) * place.scale;
    return { ...layer, transform: { ...layer.transform, x: cx - (mx * Math.cos(a) - my * Math.sin(a)), y: cy - (mx * Math.sin(a) + my * Math.cos(a)) } };
  };

  const editable = await contentFromV1(l, inputs, fonts);
  if (editable) {
    const layer = { ...base(null), ...editable.content } as Layer;
    // Nur übernehmen, wenn dieselbe Zeichnung herauskommt. Sonst zählen die gespeicherten Striche.
    const { middle, w, h } = editable;
    const same = (a: number, b: number): boolean => Math.abs(a - b) <= 1.5 + Math.max(a, b) * 0.05;
    if (!place.w || (same(w, place.w) && same(h, place.h))) return at(layer, place.w ? middle : [0, 0]);
  }

  const paths = penFromV1(field(l, 'pen'), count) ?? strokePaths(l, count);
  if (!paths.length) return null;
  const colors = new Set(paths.map((p) => p.color));
  // Eine einzige Farbe gehört an den Stift der Ebene, damit man sie dort ändern kann.
  const only = colors.size === 1 ? paths[0]!.color : null;
  return at({ ...base(only), type: 'path', paths: only ? paths.map((p) => ({ ...p, color: null })) : paths }, [place.w / 2, place.h / 2]);
}

function strokePaths(l: unknown, count: { points: number }): PathItem[] {
  const groups = field(l, 'groups');
  const lines = (list: unknown, color: string | null): PathItem[] => strokesV1(list, 'Ebene', count).map((points: Stroke) => ({ kind: 'line', points, color }));
  return Array.isArray(groups) ? groups.slice(0, 1000).flatMap((g) => lines(field(g, 'polylines'), colorV1(field(g, 'color')))) : lines(field(l, 'strokes'), null);
}

function penFromV1(pen: unknown, count: { points: number }): PathItem[] | null {
  if (field(pen, 'kind') === 'free') {
    const s = strokesV1([field(pen, 'poly')], 'Stift', count);
    return s.map((points) => ({ kind: 'line', points, color: null }));
  }
  const anchors = field(pen, 'anchors');
  if (!Array.isArray(anchors)) return null;
  const c = num(-1e5, 1e5);
  const handle = (v: unknown): Point | null => (Array.isArray(v) ? [numberOr(v[0], 0), numberOr(v[1], 0)] : null);
  const list_ = anchors.slice(0, 20_000).flatMap((a) => {
    try {
      return [{ x: c(field(a, 'x'), 'Stift', count), y: c(field(a, 'y'), 'Stift', count), in: handle(field(a, 'hIn')), out: handle(field(a, 'hOut')) }];
    } catch {
      return [];
    }
  });
  return list_.length > 1 ? [{ kind: 'bezier', anchors: list_, closed: field(pen, 'closed') === true, color: null }] : null;
}

interface Editable {
  content: LayerContent;
  /** Maße der Tinte und ihre Mitte in Koordinaten der neuen Ebene. */
  middle: Point;
  w: number;
  h: number;
}

/** Text und Generatoren ohne Datei bleiben bearbeitbar. Alles andere hing an einer Datei, die v1 nicht speicherte. */
async function contentFromV1(l: unknown, inputs: unknown, fonts: FontLookup): Promise<Editable | null> {
  if (!isRecord(inputs)) return null;
  const paper = newPaper();
  const size = (content: LayerContent, face: FontFace | null): Drawing => {
    const layer = { ...content, id: 'x', name: '', visible: true, locked: false, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, pen: { color: '#000000', width: 0.45 }, process: 'draw' } as Layer;
    return drawLayer(layer, paper, { font: () => face ?? undefined, image: () => undefined, asset: () => undefined });
  };
  if (field(l, 'type') === 'text') {
    const face = await fonts(String(field(inputs, 'inpFont') ?? field(l, 'font') ?? ''));
    if (!face || typeof inputs.inpText !== 'string') return null;
    const content = textFromV1(inputs, face);
    const b = bbox(size(content, face).groups.flatMap((g) => g.strokes));
    // Bei Text zählt die Tinte: v1 schnitt den Rand weg.
    return b && { content, middle: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2], w: b.maxX - b.minX, h: b.maxY - b.minY };
  }
  if (field(l, 'type') !== 'misc') return null;
  try {
    const g = generator(String(field(l, 'tool')));
    if (g.needs) return null;
    const content: LayerContent = { type: 'generator', generator: g.id, params: paramsFromV1(g.params, inputs), assetId: null };
    const d = size(content, null);
    return d.groups.length ? { content, middle: [d.w / 2, d.h / 2], w: d.w, h: d.h } : null;
  } catch {
    return null;
  }
}

/** Liest die Werte der v1-Eingabefelder über deren Kennung. */
export function paramsFromV1(params: readonly Param[], inputs: Readonly<Record<string, unknown>>): Record<string, ParamValue> {
  const raw = Object.fromEntries(params.flatMap((p) => (p.v1 && Object.hasOwn(inputs, p.v1) ? [[p.key, inputs[p.v1]]] : [])));
  return resolveParams(params, { ...defaults(params), ...raw });
}

function textFromV1(i: Readonly<Record<string, unknown>>, face: FontFace): TextLayer {
  const size = numberOr(i.inpSize, 10, 0.5, 500);
  const vary = i.inpVarOn !== false && face.kind !== 'outline';
  const v = (key: string, fallback: number, scale = 1, max = 1): number => (vary ? Math.min(max, Math.max(0, numberOr(i[key], fallback) * scale)) : 0);
  return {
    type: 'text',
    text: String(i.inpText).slice(0, 200_000),
    fontId: face.id,
    size,
    width: null,
    align: i.inpAlign === 'center' || i.inpAlign === 'right' ? i.inpAlign : 'left',
    lineHeight: numberOr(i.inpLineH, 1.5, 0.1, 20),
    letterSpacing: numberOr(i.inpTrack, 0, -5 * size, 20 * size) / size,
    wordSpacing: numberOr(i.inpWordSp, 1, 0, 20),
    slant: 0,
    connect: 0,
    variation: { rotation: v('inpVRot', 2.5, 1, 90), size: v('inpVSize', 4, 0.01), baseline: v('inpVBase', 0.35, 1 / size, 2), spacing: v('inpVSpace', 0.25, 1 / size, 2), wobble: v('inpVWob', 0.12, 1 / size), slant: v('inpVSlant', 2, 1, 60), drift: 0 },
    seed: Math.round(numberOr(i.inpSeed, 42, 0, 2147483647)),
    onRuling: false,
    arrange: i.inpArrange === 'circle' ? 'circle' : 'lines',
    circle: { radius: numberOr(i.inpRadius, 55, 1, 2000), inside: i.inpCircPos === 'inner', repeat: i.inpCircRepeat !== false },
    lineOffsets: [],
    glyphOverrides: [],
  };
}
