import { flattenCubics } from '../centerline/bezier.ts';
import { type Box, bbox, dist, strokeLength, subdivide } from '../geometry.ts';
import { rngAt, spread } from '../rng.ts';
import { isWordKey } from '../template/charset.ts';
import { type FontFace, pairKey } from '../font/face.ts';
import { penKey } from '../pens.ts';
import type { Glyph, GlyphPosition, Pen, Point, Stroke, TextLayer } from '../types.ts';
import { inFrame, type Room } from './frame.ts';
import { assignPens, penAt, textChars } from './marks.ts';

/** Ersatz für typografische Zeichen, die eine Schrift oft nicht hat. */
const SUBSTITUTE: ReadonlyMap<string, string> = new Map([
  ['—', '-'], ['–', '-'], ['„', '"'], ['“', '"'], ['”', '"'], ['«', '"'], ['»', '"'], ['’', "'"], ['‘', "'"], ['‚', ','], ['…', '.'], ['\u00a0', ' '], ['\u202f', ' '], ['\t', ' '], ['ẞ', 'ß'],
]);

export interface PlacedGlyph {
  key: string;
  /** Stelle im Text in Zeichen (Codepoints) und Anzahl der abgedeckten Zeichen. */
  index: number;
  length: number;
  line: number;
  variant: number;
  variantCount: number;
  strokes: Stroke[];
  /** Fläche zum Antippen: Vorschub mal Zeilenhöhe, auch bei schmalen Zeichen greifbar. */
  box: Box;
  /** Eigener Stift der Stelle oder der Automatik, null = der Stift der Ebene. */
  pen: Pen | null;
}
export interface PlacedLine {
  baseline: number;
  x: number;
  width: number;
}
export interface TextLayout {
  glyphs: PlacedGlyph[];
  /** Fertige Stiftwege; verbundene Buchstaben sind hier ein Strich. */
  strokes: Stroke[];
  /** Dieselben Striche nach Stift getrennt; null = der Stift der Ebene. */
  groups: { pen: Pen | null; strokes: Stroke[] }[];
  lines: PlacedLine[];
  /** Zeichen ohne Form in der Schrift, in der Reihenfolge ihres Auftretens. */
  missing: string[];
  /** Gesetzte Versalhöhe, beim Einpassen die gefundene. */
  size: number;
  /** Der Text passt nicht in seinen Rahmen. */
  overflow: boolean;
  /** Zeichen, die beim Einpassen weggelassen sind, weil sie selbst in lesbarer Mindestgröße nicht hineinpassen. */
  cut: number;
  /** Wörter, die mitten im Umbruch zerteilt sind. */
  broken: number;
  /** Zeilen, die erst der Umbruch erzeugt hat. */
  wraps: number;
  w: number;
  h: number;
}

/** Linien des Papiers in den Koordinaten der Ebene. */
export interface RulingContext {
  spacing: number;
  /** y einer beliebigen Linie. */
  offset: number;
}

interface Item {
  key: string;
  index: number;
  length: number;
  glyph: Glyph | null;
  variant: number;
  variants: number;
  space: boolean;
  advance: number;
  /** Wievieltes Mal dieselbe Form in diesem Absatz vorkommt. */
  turn: number;
}

const LETTER = /^[\p{L}\p{M}]$/u;
const DEG = Math.PI / 180;

/**
 * Setzt Text. Ursprung: linker Rand auf Versalhöhe der ersten Zeile, deren Grundlinie also bei y = size liegt; mit
 * Rahmen dessen linke obere Ecke. `ink` ist die Strichbreite in den Maßen der Ebene, sie zählt nur im Rahmen.
 */
export function layoutText(t: Omit<TextLayer, 'type'>, face: FontFace, ruling: RulingContext | null = null, ink = 0): TextLayout {
  const { frame } = t;
  return frame && t.width && t.arrange === 'lines' ? inFrame(t, frame, ruling, ink, (x, room) => setText(x, face, ruling, room)) : setText(t, face, ruling, null);
}

function setText(t: Omit<TextLayer, 'type'>, face: FontFace, ruling: RulingContext | null, room: Room | null): TextLayout {
  const chars = textChars(t.text);
  const missing = new Set<string>();
  const scale = t.size / face.metrics.cap;
  const paragraphs = shape(chars, t, face, scale, missing);
  if (t.arrange === 'circle') return onCircle(paragraphs.flat(), t, scale, [...missing], chars);

  const side = room?.side ?? 0;
  const wrapped = paragraphs.map((p) => wrap(p, t.width && Math.max(t.width - 2 * side, 1e-3)));
  const all = wrapped.flatMap((p) => p.rows);
  const rows = room ? all.slice(0, room.maxLines) : all;
  const widths = rows.map((r) => r.slice(0, lastInk(r) + 1).reduce((s, i) => s + i.advance, 0));
  const w = t.width ?? Math.max(0, ...widths);
  const baselineOf = baselines(t, ruling, room?.top ?? 0);
  const lines: PlacedLine[] = [];
  const glyphs: PlacedGlyph[] = [];
  const words: PlacedGlyph[][] = [];
  rows.forEach((row, line) => {
    const move = t.lineOffsets.find((o) => o.line === line);
    const width = widths[line]!;
    const x0 = (t.align === 'center' ? (w - width) / 2 : t.align === 'right' ? w - side - width : side) + (move?.dx ?? 0);
    const baseline = baselineOf(line) + (move?.dy ?? 0);
    lines.push({ baseline, x: x0, width });
    const slope = spread(rngAt(t.seed, 7001, line)) * t.variation.drift;
    let x = x0;
    let word: PlacedGlyph[] = [];
    const from = glyphs.length;
    for (const item of row) {
      if (item.glyph?.strokes.length) {
        const placed = place(item, t, scale, x, baseline + (x - x0 - width / 2) * slope, Math.atan(slope), line);
        glyphs.push(placed);
        if (!item.space) word.push(placed);
      }
      if (item.space || !item.glyph) {
        if (word.length) words.push(word);
        word = [];
      }
      x += item.advance;
    }
    if (word.length) words.push(word);
    if (room && !move) keepInside(glyphs.slice(from), t, room.edge);
  });
  assignPens(glyphs, chars, t.pens, t.seed);
  return {
    ...grouped(connect(words, t)),
    glyphs,
    lines,
    missing: [...missing],
    size: t.size,
    overflow: false,
    cut: all.slice(rows.length).flat().reduce((n, i) => n + (i.space ? 0 : i.length), 0),
    broken: wrapped.reduce((n, p) => n + p.broken, 0),
    wraps: all.length - wrapped.length,
    w,
    h: lines.length ? lines[lines.length - 1]!.baseline + t.size * 0.35 : 0,
  };
}

type Inked = { pen: Pen | null; stroke: Stroke };
function grouped(list: readonly Inked[]): Pick<TextLayout, 'groups' | 'strokes'> {
  const groups = new Map<string, TextLayout['groups'][number]>();
  for (const { pen, stroke } of list) {
    const key = pen ? penKey(pen) : '';
    const g = groups.get(key);
    if (g) g.strokes.push(stroke);
    else groups.set(key, { pen, strokes: [stroke] });
  }
  return { groups: [...groups.values()], strokes: list.map((x) => x.stroke) };
}

/** Rückt eine Zeile zurück in den Rahmen, wenn Schwung oder Schräglage sie hinausragen lässt. */
function keepInside(line: readonly PlacedGlyph[], t: Omit<TextLayer, 'type'>, edge: number): void {
  const still = line.filter((g) => !t.glyphOverrides.some((o) => o.index === g.index && (o.dx || o.dy)));
  const b = bbox(still.flatMap((g) => g.strokes));
  if (!b) return;
  const dx = b.minX < edge ? edge - b.minX : Math.min(0, Math.max(edge - b.minX, t.width! - edge - b.maxX));
  if (!dx) return;
  for (const g of line) {
    g.strokes = g.strokes.map((s) => s.map(([x, y]): Point => [x + dx, y]));
    g.box = { ...g.box, minX: g.box.minX + dx, maxX: g.box.maxX + dx };
  }
}

const lastInk = (row: readonly Item[]): number => row.reduce((last, i, k) => (i.space ? last : k), -1);

function baselines(t: Omit<TextLayer, 'type'>, ruling: RulingContext | null, top: number): (line: number) => number {
  if (!t.onRuling || !ruling || !(ruling.spacing > 0)) return (line) => top + t.size + line * t.size * t.lineHeight;
  const { spacing, offset } = ruling;
  const first = offset + Math.max(0, Math.ceil((top + t.size * 0.85 - offset) / spacing)) * spacing;
  const pitch = Math.max(1, Math.ceil((t.size * 1.05) / spacing)) * spacing;
  return (line) => first + line * pitch;
}

/** Wählt zu jeder Textstelle Schlüssel und Variante. */
function shape(chars: readonly string[], t: Omit<TextLayer, 'type'>, face: FontFace, scale: number, missing: Set<string>): Item[][] {
  const out: Item[][] = [[]];
  const last = new Map<string, number>();
  let turns = new Map<string, number>();
  const letter = (i: number): boolean => LETTER.test(chars[i] ?? '');
  const pen = penAt(t.pens, chars.length);
  const known = (key: string): boolean => face.glyphs.has(key) || SUBSTITUTE.has(key);
  const longest = (i: number, onePen: boolean): number => {
    let most = Math.min(face.longestKey, chars.length - i);
    if (onePen) for (let k = 1; k < most; k++) if (pen(i + k) !== pen(i)) most = k;
    for (let length = most; length > 1; length--) {
      const candidate = chars.slice(i, i + length).join('');
      if (face.glyphs.has(candidate) && (!isWordKey(candidate) || (!letter(i - 1) && !letter(i + length)))) return length;
    }
    return 1;
  };
  let row = 0;
  let col = 0;
  for (let i = 0; i < chars.length; ) {
    if (chars[i] === '\n') {
      out.push([]);
      row++;
      col = 0;
      turns = new Map();
      i++;
      continue;
    }
    // An einer Stiftgrenze zerfällt „sch“ in seine Teile, damit genau das Markierte den Stift wechselt. Hat die
    // Schrift die Teile nicht, bleibt es ganz und nimmt den Stift seines ersten Zeichens.
    let length = longest(i, true);
    if (length === 1 && !known(chars[i]!)) length = longest(i, false);
    const key = chars.slice(i, i + length).join('');
    // Zufall je Absatz und Stelle: Eine Änderung in einer Zeile würfelt die anderen nicht neu.
    const r = rngAt(t.seed, row, col);
    const space = /^\s$/u.test(key);
    let variants = face.glyphs.get(key);
    if (!variants && SUBSTITUTE.has(key)) variants = face.glyphs.get(SUBSTITUTE.get(key)!);
    const position: GlyphPosition = !letter(i) ? 'any' : letter(i - 1) ? (letter(i + length) ? 'medial' : 'final') : letter(i + length) ? 'initial' : 'any';
    const forced = t.glyphOverrides.find((o) => o.index === i && o.char === key && o.variant !== null)?.variant ?? null;
    const variant = variants ? pick(variants, position, last.get(key), forced, r()) : 0;
    if (variants) last.set(key, variant);
    else if (!space) missing.add(key);
    const glyph = variants?.[variant] ?? null;
    const form = `${variant}${key}`;
    const turn = turns.get(form) ?? 0;
    turns.set(form, turn + 1);
    const jitter = spread(r) * t.variation.spacing * t.size;
    const advance = space ? face.spaceWidth * scale * t.wordSpacing + jitter * 1.5 : (glyph ? glyph.advance * scale : t.size * 0.6) + t.letterSpacing * t.size + jitter;
    const before = out[row]!.at(-1);
    if (before && !before.space && !space) before.advance += (face.pairs?.get(pairKey(before.key, key)) ?? 0) * scale;
    out[row]!.push({ key, index: i, length, glyph, variant, variants: variants?.length ?? 0, space, advance: Math.max(advance, t.size * 0.02), turn });
    i += length;
    col += length;
  }
  return out;
}

/** Passende Wortstellung zuerst, und nie zweimal dieselbe Form hintereinander, wenn es eine andere gibt. */
function pick(variants: readonly Glyph[], position: GlyphPosition, last: number | undefined, forced: number | null, r: number): number {
  if (forced !== null) return ((forced % variants.length) + variants.length) % variants.length;
  const all = variants.map((v, i) => ({ v, i }));
  const exact = all.filter((x) => position !== 'any' && x.v.position === position);
  const plain = all.filter((x) => x.v.position === 'any');
  const fresh = (list: typeof all): typeof all => list.filter((x) => x.i !== last);
  const pool = [fresh(exact), fresh(plain), fresh(all), all].find((l) => l.length)!;
  return pool[Math.min(pool.length - 1, Math.floor(r * pool.length))]!.i;
}

/** Bricht an Leerzeichen und nach Bindestrichen um; zu lange Wörter zwischen zwei Zeichen. */
function wrap(items: Item[], width: number | null): { rows: Item[][]; broken: number } {
  if (!width || !(width > 0)) return { rows: [items], broken: 0 };
  let broken = 0;
  /** Das laufende Wort ist schon gezählt. */
  let split = false;
  const rows: Item[][] = [];
  let row: Item[] = [];
  let used = 0;
  let cut = -1;
  for (const item of items) {
    if (!item.space && used + item.advance > width && row.length) {
      // Ohne Umbruchstelle passt das Wort allein nicht in die Zeile.
      const at = cut > 0 ? cut : row.length;
      if (cut <= 0 && !split) broken++;
      split = cut <= 0;
      const rest = row.slice(at);
      rows.push(row.slice(0, at));
      row = rest;
      used = row.reduce((s, i) => s + i.advance, 0);
      cut = -1;
    }
    row.push(item);
    used += item.advance;
    if (item.space || item.key === '-') {
      cut = row.length;
      split = false;
    }
  }
  rows.push(row);
  return { rows, broken };
}

function place(item: Item, t: Omit<TextLayer, 'type'>, scale: number, x: number, baseline: number, tilt: number, line: number): PlacedGlyph {
  const v = t.variation;
  const r = rngAt(t.seed, 31, item.index);
  const rotation = spread(r) * v.rotation * DEG + tilt;
  const s = scale * (1 + spread(r) * v.size);
  // Die Hand driftet langsam und zuckt dazu ein wenig; reines Rauschen sähe nach Computer aus.
  const slow = Math.sin(x / (t.size * 1.9) + t.seed + line * 2.4);
  const dy = (slow * 0.55 + spread(r) * 0.45) * v.baseline * t.size;
  const slant = Math.tan((t.slant + spread(r) * v.slant) * DEG);
  const move = t.glyphOverrides.find((o) => o.index === item.index && o.char === item.key);
  const g = item.glyph!;
  const cx = (g.advance * s) / 2;
  const cy = -t.size / 2;
  const [cos, sin] = [Math.cos(rotation), Math.sin(rotation)];
  const ox = x + (move?.dx ?? 0);
  const oy = baseline + dy + (move?.dy ?? 0);
  // Gibt es nur eine Form, muss die Verformung allein für Abwechslung sorgen.
  const bend = bender(item, t.seed, v.wobble * (item.variants > 1 ? 1 : 2.5), t.size / scale);
  const strokes = g.strokes.map((st) =>
    st.map((p): Point => {
      const [gx, gy] = bend(p);
      const [px, py] = [gx * s, -gy * s];
      const qx = px - py * slant - cx;
      const qy = py - cy;
      return [ox + cx + qx * cos - qy * sin, oy + cy + qx * sin + qy * cos];
    }),
  );
  const b = bbox(strokes)!;
  return {
    key: item.key,
    index: item.index,
    length: item.length,
    line,
    variant: item.variant,
    variantCount: item.variants,
    strokes,
    pen: null,
    box: { minX: Math.min(b.minX, ox), maxX: Math.max(b.maxX, ox + item.advance), minY: Math.min(b.minY, oy - t.size), maxY: Math.max(b.maxY, oy + t.size * 0.2) },
  };
}

/**
 * Weiche Verformung des ganzen Zeichens: ein ruhiges Feld mit Wellen so lang wie der Buchstabe. Striche, die sich
 * berühren, bleiben beisammen, und nichts zittert. Zwei gleiche Buchstaben nacheinander weichen entgegengesetzt ab.
 */
function bender(item: Item, seed: number, amp: number, size: number): (p: Point) => Point {
  if (!(amp > 0)) return (p) => p;
  const r = rngAt(seed, 47, [...item.key].reduce((h, c) => (h * 31 + c.codePointAt(0)!) | 0, 7), item.turn >> 1);
  const side = item.turn & 1 ? -amp : amp;
  // Mindestens halbe Stärke, sonst fielen zwei zufällig ruhige Formen wieder zusammen.
  const pull = (): number => (r() < 0.5 ? -1 : 1) * (0.6 + 0.4 * r()) * side;
  const [wide, tall, lean, bow, belly, sway] = [pull(), pull(), pull(), pull(), pull(), pull()];
  const [p, q] = [r() * Math.PI, r() * Math.PI];
  const w = Math.max(item.glyph!.advance, 1);
  const k = size / w;
  return ([gx, gy]) => {
    const u = (gx / w) * 2 - 1;
    const v = (gy / size) * 2 - 1;
    return [gx + ((wide * u) / Math.max(1, k) + lean * v + bow * Math.sin(v * 2.2 + p)) * size, gy + (tall * (v + 1) * 0.7 + belly * Math.sin(u * 1.9 + q) * 0.8 + sway * u * 0.5) * size];
  };
}

const unit = (a: Point, b: Point): Point => {
  const l = dist(a, b) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};
/** Richtung am Ende eines Strichs über ein kurzes Stück gemittelt. */
function heading(s: Stroke, reach: number): Point {
  const end = s[s.length - 1]!;
  let i = s.length - 2;
  while (i > 0 && dist(s[i]!, end) < reach) i--;
  return unit(s[i]!, end);
}

/** Verbindet benachbarte Buchstaben eines Worts mit einer weichen Kurve; daraus wird ein einziger Strich. */
function connect(words: readonly PlacedGlyph[][], t: Omit<TextLayer, 'type'>): Inked[] {
  const out: Inked[] = [];
  for (const word of words) {
    let open: Stroke | null = null;
    word.forEach((g, i) => {
      const own = g.strokes.map((s) => s.slice());
      const next = word[i + 1];
      const entry: { stroke: number; reverse: boolean } | null = open ? entryOf(g, t.size) : null;
      if (open && entry) {
        const s = own[entry.stroke]!;
        if (entry.reverse) s.reverse();
        open.push(...bridge(open, s, t.size), ...s);
        own[entry.stroke] = open;
      }
      out.push(...own.filter((s) => s !== open).map((stroke) => ({ pen: g.pen, stroke })));
      open = null;
      // Zwei Stifte können keinen gemeinsamen Strich ziehen.
      if (!next || g.pen !== next.pen || !(t.connect > 0) || !LETTER.test([...g.key].at(-1)!) || !LETTER.test([...next.key][0]!)) return;
      if (rngAt(t.seed, 53, g.index)() >= t.connect) return;
      const exit = exitOf(own, g.strokes, t.size);
      const target = entryOf(next, t.size);
      if (!exit || !target) return;
      const to = target.reverse ? next.strokes[target.stroke]!.at(-1)! : next.strokes[target.stroke]![0]!;
      const from = exit[exit.length - 1]!;
      const gap = dist(from, to);
      const reach = t.size * (0.35 + 0.55 * t.connect);
      if (gap > reach || to[0] - from[0] < -0.12 * t.size) return;
      open = exit;
    });
  }
  return out;
}

const isDot = (s: Stroke, size: number): boolean => strokeLength(s) < size * 0.12;

/** Der Strich, der rechts unten bis zur x-Höhe endet: dort geht die Hand zum nächsten Buchstaben. */
function exitOf(merged: readonly Stroke[], strokes: readonly Stroke[], size: number): Stroke | null {
  const b = bbox(strokes.filter((s) => !isDot(s, size)));
  if (!b) return null;
  let best: { s: Stroke; score: number } | null = null;
  merged.forEach((s, i) => {
    if (isDot(strokes[i]!, size)) return;
    const end = s[s.length - 1]!;
    const right = (b.maxX - end[0]) / size;
    if (right > 0.3) return;
    const h = heading(s, size * 0.12);
    // Wer nach links ausläuft (s, b, o oben), setzt ab.
    const score = right * 2 + (h[0] < -0.35 ? 1.5 : 0) + (b.maxY - end[1]) / size;
    if (score < 1.5 && (!best || score < best.score)) best = { s, score };
  });
  return (best as { s: Stroke } | null)?.s ?? null;
}

function entryOf(g: PlacedGlyph, size: number): { stroke: number; reverse: boolean } | null {
  const b = bbox(g.strokes.filter((s) => !isDot(s, size)));
  if (!b) return null;
  let best: { stroke: number; reverse: boolean; score: number } | null = null;
  g.strokes.forEach((s, stroke) => {
    if (isDot(s, size)) return;
    for (const reverse of [false, true]) {
      const p = reverse ? s[s.length - 1]! : s[0]!;
      // Den Strich rückwärts zu fahren ist möglich, aber unnatürlich.
      const score = (p[0] - b.minX) / size + (reverse ? 0.12 : 0) + stroke * 0.03;
      if ((p[0] - b.minX) / size < 0.3 && (!best || score < best.score)) best = { stroke, reverse, score };
    }
  });
  return best;
}

function bridge(from: Stroke, to: Stroke, size: number): Stroke {
  const a = from[from.length - 1]!;
  const b = to[0]!;
  const gap = dist(a, b);
  if (gap < size * 0.02) return [];
  const chord = unit(a, b);
  const soften = (d: Point): Point => {
    // Zeigt der Strich von der Verbindung weg, gäbe es eine Schleife; dann zählt mehr die Sehne.
    const along = d[0] * chord[0] + d[1] * chord[1];
    const k = Math.max(0, Math.min(1, (along + 0.4) / 1.1));
    return unit([0, 0], [d[0] * k + chord[0] * (1 - k), d[1] * k + chord[1] * (1 - k)]);
  };
  const u = soften(heading(from, size * 0.1));
  const back = heading(to.slice(0, 40).reverse(), size * 0.1);
  const v = soften([-back[0], -back[1]]);
  const l = gap * 0.38;
  return flattenCubics([[a, [a[0] + u[0] * l, a[1] + u[1] * l], [b[0] - v[0] * l, b[1] - v[1] * l], b]], size * 0.004).slice(1, -1);
}

/** Text als Ring, für Stempel und Siegel. Ursprung ist der Mittelpunkt des Kreises. */
function onCircle(items: Item[], t: Omit<TextLayer, 'type'>, scale: number, missing: string[], chars: readonly string[]): TextLayout {
  const R = t.circle.radius;
  const length = items.reduce((s, i) => s + i.advance, 0);
  const times = t.circle.repeat && length > 0 ? Math.max(1, Math.min(200, Math.round((2 * Math.PI * R) / length))) : 1;
  const flip = t.circle.inside ? -1 : 1;
  const total = length * times;
  const glyphs: PlacedGlyph[] = [];
  let at = 0;
  for (let k = 0; k < times; k++)
    for (const item of items) {
      if (item.glyph?.strokes.length) {
        // Erst gerade setzen, dann um den Kreis biegen.
        const flat = place({ ...item, index: item.index + k * 100003 }, { ...t, glyphOverrides: [] }, scale, 0, 0, 0, 0);
        const bend = ([lx, ly]: Point): Point => {
          const a = (flip * -Math.PI) / 2 + (flip * (at + lx - total / 2)) / R;
          const r = R - flip * ly;
          return [r * Math.cos(a), r * Math.sin(a)];
        };
        const strokes = flat.strokes.map((s) => subdivide(s, 0.8).map(bend));
        glyphs.push({ ...flat, index: item.index, strokes, box: bbox(strokes)! });
      }
      at += item.advance;
    }
  const b = bbox(glyphs.flatMap((g) => g.strokes));
  assignPens(glyphs, chars, t.pens, t.seed);
  const inked = glyphs.flatMap((g) => g.strokes.map((stroke) => ({ pen: g.pen, stroke })));
  return { ...grouped(inked), glyphs, lines: [{ baseline: 0, x: 0, width: total }], missing, size: t.size, overflow: false, cut: 0, broken: 0, wraps: 0, w: b ? b.maxX - b.minX : 0, h: b ? b.maxY - b.minY : 0 };
}
