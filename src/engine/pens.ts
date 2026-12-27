import type { Doc, Label, Layer, Pen, PenKind, SecondStroke, TextLayer } from './types.ts';

export interface PenColor {
  hex: string;
  label: Label;
}
/** Stiftvorlage der Bambu Suite. `id` ist ihr Name dort und steht als `toolhead_setting` in der `.lac`. */
export interface PenPreset {
  id: string;
  kind: PenKind;
  width: number;
  label: Label;
  colors: readonly PenColor[];
}

const c = (hex: string, en: string, de: string): PenColor => ({ hex, label: { de, en } });
/** Farben und englische Namen aus `preset2d/BBL/pen` der Bambu Suite. */
const COLORS: readonly PenColor[] = [
  c('#f54336', 'red', 'Rot'), c('#ff81ac', 'pink', 'Rosa'), c('#d500fa', 'purple', 'Violett'), c('#673ab8', 'deep purple', 'Dunkelviolett'), c('#19237e', 'indigo', 'Indigo'),
  c('#304fff', 'sapphire blue', 'Saphirblau'), c('#02b0ff', 'blue', 'Blau'), c('#05e5ff', 'sky blue', 'Himmelblau'), c('#81d5fa', 'light blue', 'Hellblau'), c('#00bcd4', 'teal', 'Türkis'),
  c('#0197a7', 'slate green', 'Schiefergrün'), c('#004d41', 'deep green', 'Dunkelgrün'), c('#00c854', 'green', 'Grün'), c('#9ccc65', 'light green', 'Hellgrün'), c('#cddd39', 'lime', 'Limette'),
  c('#ffff04', 'lemon yellow', 'Zitronengelb'), c('#ffec3b', 'yellow', 'Gelb'), c('#ffc206', 'orange yellow', 'Orangegelb'), c('#ff9800', 'orange', 'Orange'), c('#ff5721', 'orange red', 'Orangerot'),
  c('#ffffff', 'white', 'Weiß'), c('#f5f5f5', 'silver', 'Silber'), c('#d7cdc8', 'warm grey', 'Warmgrau'), c('#795648', 'brown', 'Braun'), c('#000000', 'black', 'Schwarz'),
  c('#cfd8dd', 'light grey', 'Hellgrau'), c('#9e9e9e', 'slate grey', 'Schiefergrau'), c('#607e8c', 'cool grey', 'Kühlgrau'), c('#424242', 'dark grey', 'Dunkelgrau'), c('#37474f', 'dark cyan', 'Dunkles Cyan'),
];
const GEL = new Set(['red', 'pink', 'purple', 'blue', 'deep green', 'green', 'lemon yellow', 'orange yellow', 'orange red', 'white', 'brown', 'black']);

const KINDS: Record<PenKind, { suite: string; label: Label; colors: readonly PenColor[] }> = {
  fine: { suite: 'Fine Point', label: { de: 'Fineliner', en: 'Fine point' }, colors: COLORS },
  marker: { suite: 'Marker', label: { de: 'Marker', en: 'Marker' }, colors: COLORS },
  watercolor: { suite: 'Water Color', label: { de: 'Aquarellstift', en: 'Watercolour' }, colors: COLORS },
  gel: { suite: 'Gel', label: { de: 'Gelstift', en: 'Gel pen' }, colors: COLORS.filter((x) => GEL.has(x.label.en)) },
};
const WIDTHS: readonly [PenKind, number][] = [['fine', 0.3], ['fine', 0.5], ['fine', 0.7], ['gel', 0.5], ['gel', 1], ['marker', 1], ['marker', 2.5], ['watercolor', 2], ['watercolor', 2.5]];

export const PEN_PRESETS: readonly PenPreset[] = WIDTHS.map(([kind, width]) => ({
  id: `${KINDS[kind].suite} ${width.toFixed(1)}mm`,
  kind,
  width,
  label: { de: `${KINDS[kind].label.de} ${width.toFixed(1).replace('.', ',')} mm`, en: `${KINDS[kind].label.en} ${width.toFixed(1)} mm` },
  colors: KINDS[kind].colors,
}));

/** Grenzen für ein eigenes Tempo in mm/s. Mit 200 hat die Suite selbst schon gezeichnet, die Vorgabe ist 50. */
export const PEN_SPEED = { min: 10, max: 200 } as const;

export const penFrom = (preset: PenPreset, color: string): Pen => ({ color, width: preset.width, kind: preset.kind });

/** Vorlage der Suite für diesen Stift: genau dieselbe oder die mit dem kleinsten Verhältnis der Breiten. */
export function presetFor(pen: Pen): PenPreset {
  const order: PenKind[] = ['fine', 'marker', 'watercolor', 'gel'];
  const off = (p: PenPreset): number => (pen.kind && p.kind !== pen.kind ? 100 : 0) + Math.abs(Math.log(p.width / pen.width)) + order.indexOf(p.kind) * 1e-6;
  return PEN_PRESETS.reduce((a, b) => (off(b) < off(a) ? b : a));
}

/** Derselbe Stift in der Hand, auch wenn er verschieden schnell fährt. */
export const penId = (p: Pen): string => [p.kind ?? '', p.width, p.color.toLowerCase(), p.name ?? ''].join('/');
export const penKey = (p: Pen): string => `${penId(p)}/${p.speed ?? ''}`;

/** Name zum Anzeigen, etwa „Fineliner 0,5 mm, Schwarz“. */
export function penLabel(p: Pen): Label {
  const preset = PEN_PRESETS.find((x) => x.kind === p.kind && x.width === p.width);
  const color = COLORS.find((x) => x.hex === p.color.toLowerCase())?.label ?? { de: p.color, en: p.color };
  const base = p.name ? { de: p.name, en: p.name } : (preset?.label ?? { de: `Stift ${String(p.width).replace('.', ',')} mm`, en: `Pen ${p.width} mm` });
  return { de: `${base.de}, ${color.de}`, en: `${base.en}, ${color.en}` };
}
/** Kurzname ohne Sprache für Objekte und Dateien. */
export const penTitle = (p: Pen): string => `${p.name ?? (PEN_PRESETS.some((x) => x.kind === p.kind && x.width === p.width) ? presetFor(p).id : `${p.width}mm`)} ${p.color}`;

/** Alles, was sich von einer Ebene auf andere übertragen lässt. `auto` gibt es nur zwischen Texten. */
export interface Ink {
  pen: Pen;
  lineWidth: number | undefined;
  second: SecondStroke | undefined;
  auto?: NonNullable<TextLayer['pens']>['auto'];
}
export const inkOf = (l: Layer): Ink => ({ pen: l.pen, lineWidth: l.lineWidth, second: l.second, ...(l.type === 'text' && { auto: l.pens?.auto ?? null }) });

function withInk(l: Layer, ink: Partial<Ink>): Layer {
  const { auto, ...rest } = ink;
  const next = { ...l, ...rest };
  return next.type === 'text' && auto !== undefined ? { ...next, pens: { marks: next.pens?.marks ?? [], auto } } : next;
}

/** Überträgt Stift und Strich auf Ebenen (`null` = alle). Markierte Textstellen behalten ihren Stift, Gesperrtes bleibt. */
export const applyInk = (doc: Doc, ids: readonly string[] | null, ink: Partial<Ink>): Doc =>
  mapLayers(doc, (l) => (ids === null || ids.includes(l.id) ? withInk(l, ink) : l));

/** Ersetzt einen Stift überall: Ebenen, Textstellen, Automatik, Zweitstriche und die eigenen Stifte des Projekts. */
export function replacePen(doc: Doc, from: Pen, to: Pen): Doc {
  const id = penId(from);
  const swap = (p: Pen): Pen => (penId(p) === id ? to : p);
  const swapAll = (list: Pen[]): Pen[] => (list.some((p) => penId(p) === id) ? list.map(swap) : list);
  const next = mapLayers(doc, (l) => {
    if (!layerPens(l).some((p) => penId(p) === id)) return l;
    const n = { ...l, pen: swap(l.pen), ...(l.second && { second: { ...l.second, pen: swap(l.second.pen) } }) };
    if (n.type !== 'text' || !n.pens) return n;
    const { marks, auto } = n.pens;
    return { ...n, pens: { marks: marks.map((m) => ({ ...m, pen: swap(m.pen) })), auto: auto && { ...auto, pens: swapAll(auto.pens) } } };
  });
  const own = doc.pens && swapAll(doc.pens);
  return own === doc.pens ? next : { ...next, pens: own };
}

const mapLayers = (doc: Doc, f: (l: Layer) => Layer): Doc => {
  const layers = doc.layers.map((l) => (l.locked ? l : f(l)));
  return layers.some((l, i) => l !== doc.layers[i]) ? { ...doc, layers } : doc;
};

const layerPens = (l: Layer): Pen[] => [l.pen, ...(l.second ? [l.second.pen] : []), ...(l.type === 'text' && l.pens ? [...l.pens.marks.map((m) => m.pen), ...(l.pens.auto?.pens ?? [])] : [])];

/** Alle Stifte, die im Projekt vorkommen, ohne Doppelte. */
export const usedPens = (doc: Doc): Pen[] => [...new Map(doc.layers.flatMap(layerPens).map((p) => [penId(p), p])).values()];
