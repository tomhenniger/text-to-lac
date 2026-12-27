import { centerlines } from '../centerline/index.ts';
import { EngineError } from '../errors.ts';
import { bbox, dist, isClosed, simplify, strokeLength } from '../geometry.ts';
import { field } from '../imaging/raster.ts';
import { hexToRgb } from '../output/lac.ts';
import { bool, flag, label as L, num, number, type Param, type ParamValues, resolveParams, select, str } from '../params.ts';
import type { Drawing, Point, Stroke } from '../types.ts';
import { readSvg, type SvgContent, type SvgShape } from './shapes.ts';

export const SVG_PARAMS: readonly Param[] = [
  select('mode', L('Darstellung', 'Rendering'), [['outline', 'Umrisse und Linien', 'Outlines and lines'], ['centerline', 'Mittellinie (gefüllte Schrift, Signaturen)', 'Centreline (filled lettering, signatures)'], ['fill', 'Flächen füllen', 'Fill areas']], 'outline', { v1: 'inpSvgMode' }),
  bool('split', L('Farben auf Stifte aufteilen', 'Split colours across pens'), true),
  number('simplify', L('Vereinfachen', 'Simplify'), 0, 0.5, 0.01, 0.05, 'mm', { v1: 'inpSvgSimplify' }),
  bool('close', L('Offene Pfade schließen', 'Close open paths'), false, { v1: 'inpSvgClose', visibleIf: { key: 'mode', in: ['outline'] } }),
  number('minLength', L('Mindestlänge', 'Minimum length'), 0, 10, 0.2, 0.6, 'mm', { v1: 'inpSvgMin', visibleIf: { key: 'mode', in: ['centerline'] } }),
  bool('matchPen', L('Abstand nach Stiftbreite', 'Spacing from pen width'), true, { before: false, visibleIf: { key: 'mode', in: ['fill'] } }),
  number('spacing', L('Linienabstand', 'Line spacing'), 0.3, 3, 0.1, 0.8, 'mm', { v1: 'inpSvgFillSpace', visibleIf: { key: 'mode', in: ['fill'] }, hiddenIf: { key: 'matchPen', in: [true] } }),
  number('angle', L('Winkel', 'Angle'), 0, 180, 5, 45, '°', { v1: 'inpSvgFillAngle', visibleIf: { key: 'mode', in: ['fill'] } }),
  bool('outline', L('Ränder nachfahren', 'Trace the outline'), true, { v1: 'inpSvgFillOutline', visibleIf: { key: 'mode', in: ['fill'] } }),
];

const MAX_HEIGHT = 1000;
/** Linienabstand in Stiftbreiten, bei dem eine Fläche deckt. */
export const SOLID = 0.9;
/** Abstand nach Stiftbreite, höchstens 4000 Linien über das Bild: Der Maßstab kommt auch aus fremden Dateien. */
export const penSpacing = (penWidth: number, pitch: number, w: number, h: number): number => Math.max(penWidth * pitch, Math.max(w, h) / 4000);

export interface SvgDrawing extends Drawing {
  hasText: boolean;
}

/** Zeichnet eine SVG-Datei auf die gegebene Breite. Der Inhalt bestimmt den Rahmen, nicht die leere Fläche darum. */
export const svgStrokes = (source: string, width: number, params: ParamValues, penWidth = 0.5): SvgDrawing => drawShapes(readSvg(source), width, params, penWidth);

export function drawShapes(content: SvgContent, width: number, params: ParamValues, penWidth = 0.5): SvgDrawing {
  const p = resolveParams(SVG_PARAMS, params);
  const { hasText } = content;
  // Ein rein weißes Logo ist für dunklen Grund gemeint: dann ist Weiß die Tinte.
  const inverted = content.shapes.every((s) => isPaper(s.stroke ?? s.fill!));
  const raw = inverted ? content.shapes.map((s) => ({ ...s, fill: s.fill && '#000000', stroke: s.stroke && '#000000' })) : content.shapes;
  const b = bbox(raw.flatMap((s) => s.lines));
  if (!b) {
    throw new EngineError('svg-empty', hasText
      ? { de: 'Die SVG-Datei enthält nur Text. Wandle ihn im Grafikprogramm in Pfade um.', en: 'The SVG file only contains text. Convert it to paths in your drawing program.' }
      : { de: 'Die SVG-Datei enthält nichts, was sich zeichnen lässt.', en: 'The SVG file contains nothing that can be drawn.' });
  }
  const extent = b.maxX - b.minX || b.maxY - b.minY;
  // Eine sehr schmale, hohe Datei würde auf volle Breite gezogen meterhoch.
  const k = Math.min(width / extent, MAX_HEIGHT / Math.max(b.maxY - b.minY, 1e-9));
  const w = (b.maxX - b.minX) * k;
  const h = (b.maxY - b.minY) * k;
  const shapes = raw.map((s) => ({ ...s, lines: s.lines.map((l) => l.map(([x, y]): Point => [(x - b.minX) * k, (y - b.minY) * k])) }));
  const pens = new Map<string, Stroke[]>();
  const add = (color: string, strokes: Stroke[]): void => {
    const key = flag(p, 'split') ? color : '';
    const list = pens.get(key);
    if (list) list.push(...strokes);
    else pens.set(key, [...strokes]);
  };
  const eps = num(p, 'simplify');
  const tidy = (l: Stroke): Stroke[] => {
    const s = simplify(l, eps);
    return s.length > 1 && strokeLength(s) > 0.02 ? [s] : [];
  };
  const mode = str(p, 'mode');
  if (mode === 'outline') {
    for (const s of shapes) {
      if (isPaper(s.stroke ?? s.fill!)) continue;
      const lines = s.lines.map((l) => (flag(p, 'close') && !isClosed(l) && l.length > 2 ? [...l, l[0]!] : l));
      add(s.stroke ?? s.fill!, lines.flatMap(tidy));
    }
  } else {
    const filled = shapes.filter((s) => s.fill);
    // Linien ohne Füllung sind schon ihre eigene Mittellinie.
    for (const s of shapes) if (s.stroke && !isPaper(s.stroke) && !(mode === 'fill' && s.fill && flag(p, 'outline'))) add(s.stroke, s.lines.flatMap(tidy));
    if (mode === 'fill') for (const [color, strokes] of fillShapes(filled, w, h, flag(p, 'matchPen') ? penSpacing(penWidth, SOLID, w, h) : num(p, 'spacing'), num(p, 'angle'), flag(p, 'outline'), eps)) add(color, strokes);
    else for (const [color, strokes] of midlines(filled, w, h, num(p, 'minLength'), flag(p, 'split'))) add(color, strokes);
  }
  return { groups: [...pens].filter(([, s]) => s.length).map(([color, strokes], i) => ({ name: `${i + 1}`, color: color || null, strokes })), w, h, hasText };
}

/** Weiß ist das Papier: Es deckt ab, wird aber nicht gezeichnet. */
const isPaper = (hex: string): boolean => Math.min(...hexToRgb(hex)) > 244;

type Span = [from: number, to: number];

/** Abschnitte je Abtastzeile, in denen die Form liegt. Zeile i liegt bei y0 + i·step. */
function scan(shape: Pick<SvgShape, 'lines' | 'rule'>, y0: number, step: number, rows: number): Map<number, Span[]> {
  const hits = new Map<number, [number, number][]>();
  for (const l of shape.lines)
    for (let i = 0; i < l.length; i++) {
      const [ax, ay] = l[i]!;
      const [bx, by] = l[(i + 1) % l.length]!;
      if (ay === by) continue;
      const dir = ay < by ? 1 : -1;
      const [lo, hi] = ay < by ? [ay, by] : [by, ay];
      const to = Math.min(rows - 1, Math.ceil((hi - y0) / step) - 1);
      for (let r = Math.max(0, Math.ceil((lo - y0) / step)); r <= to; r++) {
        const x = ax + ((y0 + r * step - ay) / (by - ay)) * (bx - ax);
        const list = hits.get(r);
        if (list) list.push([x, dir]);
        else hits.set(r, [[x, dir]]);
      }
    }
  const out = new Map<number, Span[]>();
  for (const [r, list] of hits) {
    list.sort((a, b) => a[0] - b[0]);
    const spans: Span[] = [];
    let wind = 0;
    for (let i = 0; i + 1 < list.length; i++) {
      wind += shape.rule === 'nonzero' ? list[i]![1] : 1;
      const inside = shape.rule === 'nonzero' ? wind !== 0 : wind % 2 === 1;
      if (!inside || list[i + 1]![0] <= list[i]![0]) continue;
      const last = spans[spans.length - 1];
      if (last && list[i]![0] - last[1] < 1e-9) last[1] = list[i + 1]![0];
      else spans.push([list[i]![0], list[i + 1]![0]]);
    }
    if (spans.length) out.set(r, spans);
  }
  return out;
}

const subtract = (from: Span[], cut: readonly Span[]): Span[] =>
  cut.reduce((list, [a, b]) => list.flatMap(([x, y]): Span[] => (b <= x || a >= y ? [[x, y]] : [...(a > x ? [[x, a] as Span] : []), ...(b < y ? [[b, y] as Span] : [])])), from);

/** Nummer der obersten Form je Pixel; -1 = Papier. Spätere Formen decken frühere ab. */
function topmost(shapes: readonly SvgShape[], w: number, h: number, res: number): { ids: Int32Array; w: number; h: number } {
  const W = Math.max(1, Math.ceil(w * res));
  const H = Math.max(1, Math.ceil(h * res));
  const ids = new Int32Array(W * H).fill(-1);
  shapes.forEach((s, id) => {
    for (const [r, spans] of scan(s, 0.5 / res, 1 / res, H))
      for (const [a, b] of spans) ids.fill(id, r * W + Math.max(0, Math.min(W, Math.round(a * res))), r * W + Math.max(0, Math.min(W, Math.round(b * res))));
  });
  return { ids, w: W, h: H };
}

function fillShapes(shapes: readonly SvgShape[], w: number, h: number, spacing: number, angle: number, outline: boolean, eps: number): Map<string, Stroke[]> {
  const a = (angle * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const turned = shapes.map((x) => ({ ...x, lines: x.lines.map((l) => l.map(([px, py]): Point => [px * c + py * s, -px * s + py * c])) }));
  const box = bbox(turned.flatMap((x) => x.lines));
  const out = new Map<string, Stroke[]>();
  if (!box) return out;
  const rows = Math.ceil((box.maxY - box.minY) / spacing);
  const y0 = box.minY + spacing / 2;
  /** Je Zeile die sichtbaren Abschnitte mit Farbe. */
  const lines: { color: string; spans: Span[] }[][] = Array.from({ length: rows }, () => []);
  for (const x of turned)
    for (const [r, spans] of scan(x, y0, spacing, rows)) {
      const kept = lines[r]!.map((l) => ({ ...l, spans: subtract(l.spans, spans) })).filter((l) => l.spans.length);
      lines[r] = isPaper(x.fill!) ? kept : [...kept, { color: x.fill!, spans }];
    }
  lines.forEach((row, r) => {
    const y = y0 + r * spacing;
    const back = (x: number): Point => [x * c - y * s, x * s + y * c];
    const colors = new Map<string, Span[]>();
    for (const l of row) colors.set(l.color, [...(colors.get(l.color) ?? []), ...l.spans]);
    for (const [color, spans] of colors) {
      const strokes = spans.filter(([x, z]) => z - x > spacing * 0.15).sort((p, q) => p[0] - q[0]).map(([x, z]): Stroke => (r % 2 ? [back(z), back(x)] : [back(x), back(z)]));
      if (r % 2) strokes.reverse();
      out.set(color, [...(out.get(color) ?? []), ...strokes]);
    }
  });
  if (outline) {
    const res = Math.min(12, 2400 / Math.max(w, h));
    const top = topmost(shapes, w, h, res);
    const visible = (id: number, [x, y]: Point): boolean => {
      const px = Math.floor(x * res);
      const py = Math.floor(y * res);
      for (let v = py - 1; v <= py + 1; v++) for (let u = px - 1; u <= px + 1; u++) if (u >= 0 && v >= 0 && u < top.w && v < top.h && top.ids[v * top.w + u] === id) return true;
      return false;
    };
    shapes.forEach((x, id) => {
      if (isPaper(x.fill!)) return;
      const list = out.get(x.fill!) ?? [];
      for (const l of x.lines) list.push(...visibleParts(isClosed(l) ? l : [...l, l[0]!], (p) => visible(id, p), 1 / res).map((q) => simplify(q, eps)));
      out.set(x.fill!, list);
    });
  }
  return out;
}

function visibleParts(l: Stroke, visible: (p: Point) => boolean, step: number): Stroke[] {
  const out: Stroke[] = [];
  let cur: Stroke = [];
  for (let i = 0; i < l.length; i++) {
    const a = l[Math.max(0, i - 1)]!;
    const b = l[i]!;
    const n = i ? Math.max(1, Math.ceil(dist(a, b) / step)) : 1;
    for (let k = i ? 1 : n; k <= n; k++) {
      const p: Point = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (visible(p)) cur.push(p);
      else {
        if (cur.length > 1) out.push(cur);
        cur = [];
      }
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

function midlines(shapes: readonly SvgShape[], w: number, h: number, minLength: number, split: boolean): Map<string, Stroke[]> {
  const out = new Map<string, Stroke[]>();
  const res = Math.min(16, 2600 / Math.max(w, h));
  const SUB = 2;
  const PAD = 3;
  const top = topmost(shapes, w, h, res * SUB);
  const inks = shapes.map((s) => (isPaper(s.fill!) ? null : split ? s.fill! : ''));
  for (const color of new Set(inks.filter((c) => c !== null))) {
    const ink = field(Math.ceil(top.w / SUB) + 2 * PAD, Math.ceil(top.h / SUB) + 2 * PAD);
    for (let i = 0; i < top.ids.length; i++) {
      const id = top.ids[i]!;
      if (id >= 0 && inks[id] === color) ink.data[(Math.floor(i / top.w / SUB) + PAD) * ink.w + Math.floor((i % top.w) / SUB) + PAD]! += 1 / (SUB * SUB);
    }
    const mask = { w: ink.w, h: ink.h, data: Uint8Array.from(ink.data, (v) => (v >= 0.5 ? 1 : 0)) };
    const lines = centerlines(ink, mask, { tolerance: 0.45, minLength: minLength * res, keepDots: true });
    out.set(color, lines.map((t) => t.points.map(([x, y]): Point => [(x - PAD) / res, (y - PAD) / res])));
  }
  return out;
}
