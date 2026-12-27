import { isSupplement } from '../font/supplement.ts';
import type { FontFace } from '../font/face.ts';
import { bbox, resample } from '../geometry.ts';
import { plainLettering } from '../lettering.ts';
import { MAT } from '../machine/a2l.ts';
import { newDoc, newPaper } from '../papers.ts';
import { penLabel } from '../pens.ts';
import { rngAt } from '../rng.ts';
import type { PaperFormat } from '../template/sheet.ts';
import { newTextLayer } from '../text/defaults.ts';
import { layoutText } from '../text/layout.ts';
import type { Doc, Lang, Layer, Pen, Point, Stroke } from '../types.ts';
import { CODE, codeOrigin, encodeProof } from './code.ts';
import { PROOF_TEXTS } from './texts.ts';

/** Wird größer, wenn sich der Aufbau ändert; steht in der Fußzeile. */
export const PROOF_LAYOUT = 1;
export const PROOF_SIZE = 3.25;
const MARK = 5;

export interface ProofRequest {
  /** Mit Ergänztem (`completeFace`), sonst fehlen Zeichen auf dem Blatt. */
  face: FontFace;
  lang: Lang;
  format: PaperFormat;
  seed: number;
  pen: Pen;
  /** ISO-Tag, etwa 2026-12-27. */
  date: string;
  /** Versalhöhe in mm; wird kleiner, wenn die Schrift sonst nicht aufs Blatt passt. */
  size?: number;
  /** Anteil der gemessenen Lebendigkeit, 0 bis 1. */
  liveliness?: number;
}

/** Eine Zeile zum Nachschreiben. */
export interface ProofLine {
  text: string;
  /** Grundlinien von Druck und Strichellinie, waagerechter Bereich der Strichellinie. */
  printed: number;
  baseline: number;
  x0: number;
  x1: number;
}
/** Was die Auswertung vom Blatt wissen muss. Reine Daten zum Speichern neben dem Dokument. */
export interface ProofPlan {
  layout: number;
  stamp: number;
  format: PaperFormat;
  lang: Lang;
  w: number;
  h: number;
  seed: number;
  fontId: string;
  size: number;
  penWidth: number;
  date: string;
  lines: ProofLine[];
  /** Alles vom Stift Gezeichnete in mm auf dem Blatt, ohne Eckmarken und Kennung. */
  ink: Stroke[];
  /** Die Strichellinien stehen auch einzeln: Auf ihnen sitzt die eigene Schrift. */
  dashes: Stroke[];
}
export interface ProofSheet {
  doc: Doc;
  plan: ProofPlan;
  /** Zeichen, die weder die Schrift noch das Ergänzte kennt. */
  missing: string[];
  /** Falsch, wenn der Stift zu hell oder zu breit ist, um das Foto auszuwerten. */
  readable: boolean;
}

export const proofSize = (format: PaperFormat): { w: number; h: number } => (format === 'A4' ? { w: 297, h: 210 } : { w: 279.4, h: 215.9 });
export const proofMarks = (w: number, h: number): { size: number; positions: [Point, Point, Point, Point] } => ({
  size: MARK,
  positions: [[6, 6], [w - 6 - MARK, 6], [w - 6 - MARK, h - 6 - MARK], [6, h - 6 - MARK]],
});

const shift = (s: readonly Stroke[], dx: number, dy: number): Stroke[] => s.map((q) => q.map(([x, y]): Point => [x + dx, y + dy]));

/** Füllt ein Rechteck im Zickzack; die Strichbreite zählt mit, die Fläche wird also nicht größer. */
function solid(x: number, y: number, w: number, h: number, pen: number): Stroke {
  const e = Math.min(pen, w * 0.8, h * 0.8) / 2;
  const n = Math.max(1, Math.ceil((h - 2 * e) / (pen * 0.8)));
  return Array.from({ length: n + 1 }, (_, i): Point[] => {
    const at = y + e + ((h - 2 * e) * i) / n;
    return i % 2 ? [[x + w - e, at], [x + e, at]] : [[x + e, at], [x + w - e, at]];
  }).flat();
}

/** Stößt etwas zusammen? Teile desselben Eintrags dürfen sich berühren. */
function collides(items: readonly (readonly Stroke[])[], gap: number): boolean {
  const grid = new Map<number, { p: Point; item: number }[]>();
  const key = (x: number, y: number): number => Math.floor(x / gap) * 4096 + Math.floor(y / gap);
  for (const [item, strokes] of items.entries())
    for (const s of strokes)
      for (const p of resample(s, gap / 2)) {
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (const o of grid.get(key(p[0] + i * gap, p[1] + j * gap)) ?? []) if (o.item !== item && Math.hypot(o.p[0] - p[0], o.p[1] - p[1]) < gap) return true;
        const k = key(p[0], p[1]);
        (grid.get(k) ?? grid.set(k, []).get(k)!).push({ p, item });
      }
  return false;
}

/** FNV-1a über alle Punkte auf 0,01 mm, gefaltet auf 24 Bit. */
function stampOf(strokes: readonly Stroke[]): number {
  let h = 0x811c9dc5;
  for (const s of strokes) for (const p of s) for (const v of p) h = Math.imul(h ^ Math.round(v * 100), 0x01000193) >>> 0;
  return (h >>> 24) ^ (h & 0xffffff);
}

/** Setzt Text der eigenen Schrift; Grundlinie bei y = 0, Tinte beginnt bei x = 0. */
type Setter = (text: string, size: number) => { strokes: Stroke[]; right: number };

/** Das Prüfblatt: gleicher Aufbau, gleicher Startwert, gleiches Blatt. Alles gehört zu einem einzigen Stift. */
export function createProofSheet(req: ProofRequest): ProofSheet {
  const { lang, format, pen, seed, date } = req;
  const { w, h } = proofSize(format);
  const t = PROOF_TEXTS[lang];
  const live = Math.min(1, Math.max(0, req.liveliness ?? 1));
  const missing = new Set<string>();
  const setter = (): Setter => {
    // Jede Zeile würfelt für sich, aber immer gleich, wenn das Blatt bei anderer Größe noch einmal gesetzt wird.
    let n = 0;
    return (text, size) => {
      const layer = newTextLayer(text, req.face, { size, seed: Math.floor(rngAt(seed, 5, n++)() * 2 ** 31) });
      for (const k of Object.keys(layer.variation) as (keyof typeof layer.variation)[]) layer.variation[k] *= live;
      const l = layoutText(layer, req.face);
      l.missing.forEach((c) => missing.add(c));
      const b = bbox(l.strokes);
      return b ? { strokes: shift(l.strokes, -b.minX, -size), right: b.maxX - b.minX } : { strokes: [], right: 0 };
    };
  };

  const L = 14;
  const X = 49;
  const R = w - 14;
  /** Unten stehen zwei Spalten nebeneinander. */
  const half = format === 'A4' ? 176 : 166;
  const side = half + 7;
  const more = h - 210;
  const pitch = 18.4 + more / 3;
  const y1 = 27;
  const y2 = y1 + 3 * pitch + 4.3;
  const y3 = y2 + 33;
  const end = h - 20.5;

  const captions: Stroke[] = [];
  const label = (text: string, x: number, y: number, size: number, right = false): number => {
    const l = plainLettering(text, size);
    const b = bbox(l.strokes);
    if (!b) return x;
    const dx = right ? x - b.maxX : x - b.minX;
    captions.push(...shift(l.strokes, dx, y - size));
    return b.maxX + dx;
  };
  const rule = (x0: number, x1: number, y: number): void => void captions.push([[x0, y], [x1, y]]);
  const section = (n: number, [title, hint]: [string, string], x: number, x1: number, y: number): void => {
    rule(x, x1, y);
    label(String(n), x, y + 8, 2.05);
    label(title, x + 5, y + 8, 2.05);
    hint.split('\n').forEach((line, i) => label(line, x + 5, y + 12 + i * 2.7, 1.55));
  };
  const s = t.sections;
  section(1, s.compare, L, R, y1);
  section(2, s.alphabet, L, R, y2);
  section(3, s.repeat, L, half, y3);
  section(4, s.joins, L, half, y3 + 17);
  section(5, s.daily, L, half, y3 + 39.5);
  section(6, s.sizes, side, R, y3);
  label('7', R - 50, y3 + 8, 2.05);
  label(s.ruler[0], R - 45, y3 + 8, 2.05);
  label(s.ruler[1], R - 45, y3 + 12, 1.55);
  const foot = end - 4;
  captions.push([[R, foot - 50], [R, foot], [R - 50, foot]]);
  for (let i = 5; i <= 50; i += 5) {
    const l = i % 10 ? 1.4 : 2.6;
    captions.push([[R - i, foot], [R - i, foot - l]], [[R, foot - i], [R - l, foot - i]]);
  }
  rule(L, R, end);
  label(penLabel(pen)[lang], R, 16.5, 2, true);
  label(t.longDate(date), R, 21.5, 2, true);

  const dashes: Stroke[] = [];
  const lines = t.sentences.map((text, i): ProofLine => {
    const printed = y1 + 8 + i * pitch;
    const baseline = printed + 9.6 + more / 8;
    for (let x = X; x + 0.7 <= R; x += 3) dashes.push([[x, baseline], [x + 0.7, baseline]]);
    return { text, printed, baseline, x0: X, x1: R };
  });

  /** Alles in der eigenen Schrift bei einer Größe; `null`, wenn es nicht passt. */
  const write = (size: number): Stroke[][] | null => {
    const set = setter();
    const items: Stroke[][] = [];
    let fits = true;
    const put = (strokes: readonly Stroke[], x: number, y: number): void => void items.push(shift(strokes, x, y));
    const row = (words: readonly string[], y: number, x1: number, keep: number): void => {
      const all = words.map((word) => set(word, size));
      // Lieber ein Wort weniger als ein kleineres Blatt.
      while (all.length > keep && all.reduce((sum, a) => sum + a.right, 0) + (all.length - 1) * 5 > x1 - X) all.pop();
      const gap = (x1 - X - all.reduce((sum, a) => sum + a.right, 0)) / Math.max(1, all.length - 1);
      if (gap < 3.5) fits = false;
      let x = X;
      for (const a of all) {
        put(a.strokes, x, y);
        x += a.right + gap;
      }
    };
    /** Endet notfalls an einem Komma früher. */
    const line = (text: string, y: number, x1: number): void => {
      const part = text.split(', ');
      let a = set(text, size);
      while (a.right > x1 - X && part.length > 1) {
        part.pop();
        a = set(part.join(', '), size);
      }
      if (a.right > x1 - X) fits = false;
      put(a.strokes, X, y);
    };
    for (const l of lines) {
      // Diese Sätze bleiben ganz, die Auswertung kennt ihren Text.
      const a = set(l.text, size);
      if (a.right > R - X) fits = false;
      put(a.strokes, X, l.printed);
    }
    t.alphabet.forEach((chars, r) => {
      const y = y2 + 8 + r * 9.8;
      const cell = (R - X) / 30;
      let bottom = y;
      const dots: number[] = [];
      [...chars].forEach((c, i) => {
        const a = set(c, size);
        const x = X + (i + 0.5) * cell;
        put(a.strokes, x - a.right / 2, y);
        bottom = Math.max(bottom, bbox(items.at(-1)!)?.maxY ?? y);
        const g = req.face.glyphs.get(c)?.[0];
        if (!g || isSupplement(g)) dots.push(x);
      });
      for (const x of dots) put([Array.from({ length: 9 }, (_, k): Point => [0.16 * Math.cos((k * Math.PI) / 4), 0.16 * Math.sin((k * Math.PI) / 4)])], x, bottom + 1.1);
    });
    row(t.repeat, y3 + 8, half, 3);
    row(t.joins[0], y3 + 25, half, 6);
    row(t.joins[1], y3 + 34.5, half, 4);
    const [facts, address, greeting] = t.daily(date);
    row(facts, y3 + 47.5, half, 2);
    line(address, y3 + 56.5, half);
    line(greeting, y3 + 65.5, half);
    return fits && !collides([captions, dashes, ...items], 0.55 + pen.width) ? items : null;
  };
  const least = 1.2;
  let size = Math.min(12, Math.max(least, req.size ?? req.face.size ?? PROOF_SIZE));
  let items = write(size);
  while (!items && size > least) items = write((size = Math.max(least, size * 0.95)));
  // Selbst eine wilde Schrift bekommt ein Blatt; dann eben mit Berührungen.
  const own: Stroke[] = (items ?? []).flat();

  // Überschrift und Größen haben eigene Maße.
  const set = setter();
  for (let v = 8.5; v > 2; v *= 0.92) {
    const a = set(t.title, v);
    const title = shift(a.strokes, L, 21);
    if (a.right > w * 0.45 || collides([captions, title, [[[6, 11.5], [w - 6, 11.5]]]], 1)) continue;
    own.push(...title);
    break;
  }
  const rows: { mm: number; strokes: Stroke[]; top: number; bottom: number }[] = [];
  let used = 0;
  const room = foot - 4.5 - (y3 + 13.5);
  for (const mm of [3, 4, 6, 9]) {
    // Die Größe ist hier die Aussage: Was zu breit ist, wird kürzer statt kleiner.
    const fit = [t.sample, t.sample.split(' ')[0]!, [...t.sample].slice(0, 2).join('')].map((x) => set(x, mm)).find((a) => a.strokes.length && a.right < R - 6 - side - 7);
    const b = fit && bbox(fit.strokes);
    if (!b || used + b.maxY - b.minY + 1.5 > room) continue;
    used += b.maxY - b.minY + 1.5;
    rows.push({ mm, strokes: fit.strokes, top: -b.minY, bottom: b.maxY });
  }
  let y = y3 + 13.5;
  for (const r of rows) {
    y += 1.5 + (room - used) / rows.length + r.top;
    label(String(r.mm), side, y, 2.1);
    own.push(...shift(r.strokes, side + 7, y));
    y += r.bottom;
  }

  // Die Fußzeile zuletzt: Erst jetzt steht die Größe fest.
  const right = plainLettering(`${t.footer.layout} ${PROOF_LAYOUT}`, 1.8).width + 8;
  const facts = [`${t.footer.seed} ${seed}`, t.footer.size(String(Math.round(size * 100) / 100), Math.round(live * 100))];
  const space = R - L - right - facts.reduce((sum, f) => sum + plainLettering(f, 1.8).width + 8, 0);
  let name = [...req.face.name[lang]];
  const suffix = `, ${t.shortDate(date)}`;
  const whole = name.length;
  while (name.length && plainLettering(name.join('') + (name.length < whole ? '...' : '') + suffix, 1.8).width > space) name = name.slice(0, -1);
  let x = L;
  for (const f of [name.join('') + (name.length < whole ? '...' : '') + suffix, ...facts]) x = label(f, x, end + 5, 1.8) + 8;
  label(`${t.footer.layout} ${PROOF_LAYOUT}`, R, end + 5, 1.8, true);

  const ink = [...captions, ...own];
  const stamp = stampOf([...ink, ...dashes]);
  const marks = proofMarks(w, h);
  const [cx, cy] = codeOrigin(w, h);
  const bits = encodeProof({ format, lang, stamp });
  const code: Stroke[] = [];
  for (let r = 0; r < CODE.rows; r++)
    for (let c = 0; c < CODE.columns; c++) {
      if (!bits[r * CODE.columns + c]) continue;
      let n = 1;
      while (c + n < CODE.columns && bits[r * CODE.columns + c + n]) n++;
      code.push(solid(cx + c * CODE.module, cy + r * CODE.module, n * CODE.module, CODE.module, pen.width));
      c += n;
    }
  const frame = [...marks.positions.map(([mx, my]) => solid(mx, my, MARK, MARK, pen.width)), ...code];

  const paper = format === 'A4' ? newPaper('A4L') : newPaper('Letter quer', w, h);
  const names = lang === 'de' ? ['Eckmarken und Kennung', 'Beschriftung', 'Schreiblinien', 'Schrift'] : ['Corner marks and code', 'Labels', 'Writing lines', 'Handwriting'];
  const layers = [frame, captions, dashes, own].map((strokes, i): Layer => ({
    id: `proof-${i}`,
    name: names[i]!,
    visible: true,
    locked: false,
    transform: { x: 0, y: 0, scale: 1, rotation: 0 },
    pen,
    process: 'draw',
    type: 'path',
    paths: strokes.filter((q) => q.length > 1).map((points) => ({ kind: 'line', points, color: null })),
  }));
  const rgb = [1, 3, 5].map((i) => parseInt(pen.color.slice(i, i + 2), 16));
  return {
    // Der Zeichenbereich beginnt 45 mm unter der Mattenkante.
    doc: { ...newDoc(`proof-${stamp.toString(16)}`, t.title, { ...paper, matY: Math.min(MAT.h - h, Math.max(45, paper.matY)) }), layers },
    plan: { layout: PROOF_LAYOUT, stamp, format, lang, w, h, seed, fontId: req.face.id, size, penWidth: pen.width, date, lines, ink, dashes },
    missing: [...missing],
    readable: pen.width <= 1 && 0.299 * rgb[0]! + 0.587 * rgb[1]! + 0.114 * rgb[2]! < 130,
  };
}
