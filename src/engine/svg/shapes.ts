import type { Point, Stroke } from '../types.ts';
import { apply, arc, type Budget, IDENTITY, type Matrix, multiply, numbers, parsePath, parseTransform, tooComplex } from './path.ts';
import { parseXml, type XmlNode } from './xml.ts';

export interface SvgShape {
  /** Polylinien in Dateieinheiten; geschlossene enden im Startpunkt. */
  lines: Stroke[];
  /** Hex-Farben; null = keine Füllung oder Linie. */
  fill: string | null;
  stroke: string | null;
  rule: 'nonzero' | 'evenodd';
}
export interface SvgContent {
  shapes: SvgShape[];
  /** Enthält Schrift, die nicht gezeichnet werden kann; im Grafikprogramm in Pfade umwandeln. */
  hasText: boolean;
}

const MAX_SHAPES = 40_000;
const MAX_POINTS = 1_500_000;

/** Genau diese Elemente werden gelesen, alles andere (Skripte, Bilder, fremdes HTML) bleibt liegen. */
const GROUPS = new Set(['svg', 'g', 'a', 'switch']);
const PROPS = ['fill', 'stroke', 'fill-rule', 'display', 'visibility', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-width', 'color'] as const;
type Style = ReadonlyMap<string, string>;

const MAX_RULES = 5000;
/** Regeln je Selektor, mit ihrer Stelle im Stylesheet. */
interface Rules {
  count: number;
  by: Map<string, { order: number; props: Style }[]>;
}

export function readSvg(source: string): SvgContent {
  const svg = parseXml(source);
  const byId = new Map<string, XmlNode>();
  const rules: Rules = { count: 0, by: new Map() };
  const index = (n: XmlNode): void => {
    const id = n.attrs.get('id');
    if (id && !byId.has(id)) byId.set(id, n);
    if (n.name === 'style') addCss(n.text, rules);
    n.children.forEach(index);
  };
  index(svg);
  // Krümmungen so fein, dass sie auch auf 280 mm Breite glatt sind.
  const box = numbers(svg.attrs.get('viewBox') ?? '');
  const extent = Math.max(box[2] ?? 0, box[3] ?? 0) || parseFloat(svg.attrs.get('width') ?? '') || 300;
  const tol = extent / 6000;
  const out: SvgContent = { shapes: [], hasText: false };
  const budget: Budget = { points: MAX_POINTS };
  let visits = 0;

  const visit = (n: XmlNode, m: Matrix, inherited: Style, viaUse: number): void => {
    // Verschachtelte <use> können sich vervielfachen („billion laughs“).
    if (++visits > MAX_SHAPES * 2) throw tooComplex();
    const style = computeStyle(n, inherited, rules);
    if (style.get('display') === 'none' || Number(style.get('opacity') ?? 1) === 0) return;
    const own = multiply(m, parseTransform(n.attrs.get('transform')));
    if (n.name === 'text') out.hasText = true;
    if (GROUPS.has(n.name) || (n.name === 'symbol' && viaUse)) {
      n.children.forEach((c) => visit(c, own, style, viaUse));
      return;
    }
    if (n.name === 'use') {
      const target = byId.get((n.attrs.get('href') ?? '').replace(/^#/, ''));
      if (target && viaUse < 8) visit(target, multiply(own, [1, 0, 0, 1, num(n, 'x'), num(n, 'y')]), style, viaUse + 1);
      return;
    }
    const scale = Math.sqrt(Math.abs(own[0] * own[3] - own[1] * own[2])) || 1;
    const lines = geometry(n, tol / scale, budget);
    if (lines && n.name !== 'path') {
      budget.points -= lines[0]!.length;
      if (budget.points < 0) throw tooComplex();
    }
    if (!lines?.length || style.get('visibility') === 'hidden') return;
    const fill = n.name === 'line' ? null : color(style.get('fill') ?? '#000', style, 'fill-opacity');
    const width = parseFloat(style.get('stroke-width') ?? '1');
    const stroke = width === 0 ? null : color(style.get('stroke') ?? 'none', style, 'stroke-opacity');
    if (!fill && !stroke) return;
    const placed = lines.map((l) => l.map((p) => apply(own, p))).filter((l) => l.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])));
    if (out.shapes.length >= MAX_SHAPES) throw tooComplex();
    out.shapes.push({ lines: placed, fill, stroke, rule: style.get('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero' });
  };
  visit(svg, IDENTITY, new Map(), 0);
  return out;
}

const num = (n: XmlNode, key: string): number => {
  const v = parseFloat(n.attrs.get(key) ?? '');
  return Number.isFinite(v) ? v : 0;
};

function geometry(n: XmlNode, tol: number, budget: Budget): Stroke[] | null {
  switch (n.name) {
    case 'path':
      return parsePath(n.attrs.get('d') ?? '', tol, budget);
    case 'line':
      return [[[num(n, 'x1'), num(n, 'y1')], [num(n, 'x2'), num(n, 'y2')]]];
    case 'polyline':
    case 'polygon': {
      const v = numbers(n.attrs.get('points') ?? '');
      const pts = Array.from({ length: v.length >> 1 }, (_, i): Point => [v[i * 2]!, v[i * 2 + 1]!]);
      if (pts.length < 2) return null;
      return [n.name === 'polygon' ? [...pts, pts[0]!] : pts];
    }
    case 'circle':
    case 'ellipse': {
      const rx = n.name === 'circle' ? num(n, 'r') : num(n, 'rx');
      const ry = n.name === 'circle' ? rx : num(n, 'ry');
      if (!(rx > 0) || !(ry > 0)) return null;
      const [cx, cy] = [num(n, 'cx'), num(n, 'cy')];
      const [a, b]: Point[] = [[cx + rx, cy], [cx - rx, cy]];
      return [[a!, ...arc(a!, rx, ry, 0, false, true, b!, tol), ...arc(b!, rx, ry, 0, false, true, a!, tol)]];
    }
    case 'rect': {
      const [x, y, w, h] = [num(n, 'x'), num(n, 'y'), num(n, 'width'), num(n, 'height')];
      if (!(w > 0) || !(h > 0)) return null;
      const rx = Math.min(w / 2, n.attrs.has('rx') ? num(n, 'rx') : num(n, 'ry'));
      const ry = Math.min(h / 2, n.attrs.has('ry') ? num(n, 'ry') : num(n, 'rx'));
      if (!(rx > 0) || !(ry > 0)) return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]];
      const corner = (from: Point, to: Point): Stroke => arc(from, rx, ry, 0, false, true, to, tol);
      return [[[x + rx, y], [x + w - rx, y], ...corner([x + w - rx, y], [x + w, y + ry]), [x + w, y + h - ry], ...corner([x + w, y + h - ry], [x + w - rx, y + h]), [x + rx, y + h], ...corner([x + rx, y + h], [x, y + h - ry]), [x, y + ry], ...corner([x, y + ry], [x + rx, y])]];
    }
    default:
      return null;
  }
}

const declarations = (css: string): Map<string, string> =>
  new Map(
    css.split(';').flatMap((d): [string, string][] => {
      const at = d.indexOf(':');
      const key = d.slice(0, at).trim().toLowerCase();
      return at > 0 && (PROPS as readonly string[]).includes(key) ? [[key, d.slice(at + 1).replace('!important', '').trim()]] : [];
    }),
  );

/** Nur einfache Selektoren (Element, .klasse, #id); mehr schreiben Zeichenprogramme nicht. */
function addCss(css: string, rules: Rules): void {
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    const close = css.indexOf('}', open);
    if (open < 0 || close < 0) return;
    let selectors = css.slice(i, open);
    for (let c = selectors.indexOf('/*'); c >= 0; c = selectors.indexOf('/*')) {
      const end = selectors.indexOf('*/', c + 2);
      selectors = selectors.slice(0, c) + (end < 0 ? '' : selectors.slice(end + 2));
      if (++rules.count > MAX_RULES) throw tooComplex();
    }
    const props = declarations(css.slice(open + 1, close));
    for (const s of selectors.split(',', MAX_RULES + 1)) {
      if (++rules.count > MAX_RULES) throw tooComplex();
      const list = rules.by.get(s.trim()) ?? [];
      list.push({ order: rules.count, props });
      rules.by.set(s.trim(), list);
    }
    i = close + 1;
  }
}

function computeStyle(n: XmlNode, inherited: Style, rules: Rules): Style {
  const out = new Map(inherited);
  out.delete('opacity');
  for (const p of PROPS) {
    const v = n.attrs.get(p);
    if (v !== undefined) out.set(p, v.trim());
  }
  const classes = [...new Set((n.attrs.get('class') ?? '').split(/\s+/, 50))];
  const id = n.attrs.get('id');
  // Vom schwachen zum starken Selektor, innerhalb einer Stufe gilt die spätere Regel.
  for (const level of [['*'], [n.name], classes.map((c) => `.${c}`), id ? [`#${id}`] : []])
    for (const r of level.flatMap((s) => rules.by.get(s) ?? []).sort((a, b) => a.order - b.order)) r.props.forEach((v, k) => out.set(k, v));
  declarations(n.attrs.get('style') ?? '').forEach((v, k) => out.set(k, v));
  for (const [k, v] of out) {
    if (v !== 'inherit') continue;
    if (inherited.has(k)) out.set(k, inherited.get(k)!);
    else out.delete(k);
  }
  return out;
}

const NAMED: ReadonlyMap<string, string> = new Map([
  ['black', '#000000'], ['white', '#ffffff'], ['red', '#ff0000'], ['green', '#008000'], ['blue', '#0000ff'], ['yellow', '#ffff00'], ['orange', '#ffa500'], ['purple', '#800080'], ['pink', '#ffc0cb'], ['brown', '#a52a2a'], ['gray', '#808080'], ['grey', '#808080'],
  ['silver', '#c0c0c0'], ['navy', '#000080'], ['teal', '#008080'], ['maroon', '#800000'], ['olive', '#808000'], ['lime', '#00ff00'], ['aqua', '#00ffff'], ['cyan', '#00ffff'], ['magenta', '#ff00ff'], ['fuchsia', '#ff00ff'], ['gold', '#ffd700'], ['darkblue', '#00008b'], ['darkgreen', '#006400'], ['darkred', '#8b0000'], ['lightgray', '#d3d3d3'], ['lightgrey', '#d3d3d3'], ['darkgray', '#a9a9a9'], ['darkgrey', '#a9a9a9'], ['whitesmoke', '#f5f5f5'],
]);

function color(v: string, style: Style, opacityKey: string): string | null {
  const s = v.toLowerCase();
  if (s === 'none' || s === 'transparent' || Number(style.get(opacityKey) ?? 1) === 0) return null;
  if (s === 'currentcolor') return color(style.get('color') ?? '#000', new Map(), opacityKey);
  if (/^#[0-9a-f]{3,4}$/.test(s)) return `#${[...s.slice(1, 4)].map((c) => c + c).join('')}`;
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(s)) return s.slice(0, 7);
  if (s.startsWith('rgb')) {
    const n = numbers(s);
    if (n.length >= 3 && n[3] !== 0) {
      const k = s.includes('%') ? 2.55 : 1;
      return `#${n.slice(0, 3).map((x) => Math.round(Math.max(0, Math.min(255, x * k))).toString(16).padStart(2, '0')).join('')}`;
    }
    return n[3] === 0 ? null : '#000000';
  }
  // Verläufe und unbekannte Namen: als schwarze Tinte behandeln, damit nichts verschwindet.
  return NAMED.get(s) ?? '#000000';
}
