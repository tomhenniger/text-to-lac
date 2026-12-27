import { centerlines, type Traced } from '../centerline/index.ts';
import { clearBorder, components, fillHoles, type Mask } from '../centerline/mask.ts';
import { EngineError } from '../errors.ts';
import { joinTouching } from '../font/build.ts';
import { dist, resample, strokeLength } from '../geometry.ts';
import { boxDown, unwarp } from '../imaging/image.ts';
import { homography } from '../imaging/homography.ts';
import { cluster, rgbToHex } from '../imaging/palette.ts';
import { type Field, field, type Rgba } from '../imaging/raster.ts';
import { bool, label as L, num, number, type Param, type ParamValues, flag, resolveParams } from '../params.ts';
import { absorb, dilate, gauss, quantile } from '../scan/cell.ts';
import type { Drawing, Point, Stroke } from '../types.ts';
import { FULL_QUAD, type Quad, quadAspect } from './sheet.ts';

export const TRACE_PARAMS: readonly Param[] = [
  number('sensitivity', L('Empfindlichkeit', 'Sensitivity'), 0, 100, 1, 50, '%', { hint: L('Höher holt auch blasse Linien, bringt aber mehr Flecken mit.', 'Higher also picks up faint lines, but more specks.') }),
  number('despeckle', L('Entstören', 'Remove specks'), 0, 5, 0.1, 0.8, 'mm', { hint: L('Flecken unter dieser Größe fallen weg.', 'Specks below this size are dropped.') }),
  number('minLength', L('Mindestlänge', 'Minimum length'), 0, 10, 0.1, 1, 'mm', { v1: 'inpLMin' }),
  number('smoothing', L('Glätten', 'Smoothing'), 0, 100, 1, 25, '%'),
  number('gaps', L('Lücken schließen', 'Close gaps'), 0, 3, 0.1, 0, 'mm', { hint: L('Verbindet Linien, deren Enden höchstens so weit auseinander liegen.', 'Joins lines whose ends are no further apart than this.') }),
  number('pens', L('Stifte', 'Pens'), 1, 4, 1, 1, '', { hint: L('Teilt die Striche nach Farbe auf mehrere Stifte auf.', 'Splits the strokes by colour across several pens.') }),
  bool('shadows', L('Licht und Schatten ausgleichen', 'Even out light and shadow'), true),
  bool('invert', L('Helle Linien auf dunklem Grund', 'Light lines on dark background'), false, { v1: 'inpInvert' }),
];

export interface TraceInput {
  /** Breite des Ergebnisses in mm. */
  width: number;
  corners: Quad | null;
  params: ParamValues;
}

const MAX_SIDE = 3400;

/** Zieht die Linien einer fotografierten oder gescannten Zeichnung als Mittellinien nach. */
export function traceImage(img: Rgba, input: TraceInput, onProgress?: (done: number) => void): Drawing {
  const p = resolveParams(TRACE_PARAMS, input.params);
  const quad = input.corners ?? FULL_QUAD;
  const w = input.width;
  const h = w * quadAspect(quad, img.w, img.h);
  if (!(w > 0) || !Number.isFinite(h) || h <= 0) throw new EngineError('trace-corners', { de: 'Die Blattecken liegen ungünstig. Ziehe sie auf die vier Ecken des Blatts.', en: 'The sheet corners are not usable. Drag them to the four corners of the sheet.' });

  // Die Zielauflösung folgt der Quelle. Kleine Bilder werden vergrößert: Das Skelett braucht Linien von einigen Pixeln Breite.
  const source = ((quad[1][0] - quad[0][0]) * img.w + (quad[2][0] - quad[3][0]) * img.w) / 2 / w;
  const scale = Math.max(1, Math.min(Math.max(Math.abs(source), Math.min(Math.abs(source) * 2.5, 1600 / Math.max(w, h))), MAX_SIDE / Math.max(w, h), 16));
  const down = boxDown(img, Math.round(Math.abs(source) / scale));
  const W = Math.max(16, Math.round(w * scale));
  const H = Math.max(16, Math.round(h * scale));
  const map = homography([[0, 0], [W, 0], [W, H], [0, H]], quad.map(([x, y]): Point => [x * down.w, y * down.h]));
  if (!map) throw new EngineError('trace-corners', { de: 'Die Blattecken liegen ungünstig.', en: 'The sheet corners are not usable.' });
  const flat = unwarp(down, map, W, H);
  onProgress?.(0.2);

  const ch = [0, 1, 2].map((c) => {
    const f = field(W, H);
    for (let i = 0; i < f.data.length; i++) f.data[i] = flag(p, 'invert') ? 255 - flat.data[i * 4 + c]! : flat.data[i * 4 + c]!;
    return f;
  }) as [Field, Field, Field];
  if (flag(p, 'shadows')) absorb(ch, Math.max(12, Math.max(W, H) / 40));
  else for (const f of ch) for (let i = 0; i < f.data.length; i++) f.data[i] = 1 - f.data[i]! / 255;

  const ink = strongest(ch);
  gauss(ink, 0.6);
  const mask = drawingMask(ink, num(p, 'sensitivity') / 100, num(p, 'despeckle') * scale);
  onProgress?.(0.4);
  const smooth = num(p, 'smoothing') / 100;
  const traced = centerlines(ink, mask, { tolerance: 0.35 + smooth * Math.max(1, scale * 0.12), minLength: Math.max(2, num(p, 'minLength') * scale), keepDots: num(p, 'despeckle') * scale < 6 || num(p, 'minLength') === 0 });
  onProgress?.(0.9);
  const toMm = (s: Stroke): Stroke => s.map(([x, y]): Point => [(x * w) / W, (y * h) / H]);
  const pens = num(p, 'pens');
  const groups =
    pens > 1
      ? splitByColor(traced, ch, pens, flag(p, 'invert')).map((g, i) => ({ name: `${i + 1}`, color: g.color, strokes: g.strokes.map(toMm) }))
      : [{ name: '', color: null, strokes: traced.map((t) => toMm(t.points)) }];
  const gap = num(p, 'gaps');
  return { groups: groups.filter((g) => g.strokes.length).map((g) => (gap ? { ...g, strokes: joinTouching(g.strokes, gap) } : g)), w, h };
}

/** Der Farbkanal, in dem die Linie am deutlichsten steht: Gelb und helles Blau gehen im Mittelwert sonst unter. */
function strongest(ch: [Field, Field, Field]): Field {
  const [r, g, b] = ch;
  const out = field(r.w, r.h);
  for (let i = 0; i < out.data.length; i++) {
    const [x, y, z] = [r.data[i]!, g.data[i]!, b.data[i]!];
    out.data[i] = Math.max(0, Math.min(1, 0.5 * Math.max(x, y, z) + (x + y + z) / 6));
  }
  return out;
}

function drawingMask(ink: Field, sensitivity: number, speck: number): Mask {
  const { w, h, data } = ink;
  const probe = data.filter((_, i) => i % 7 === 0);
  const noise = quantile(probe, 0.5) * 1.5 + 0.004;
  const strong = Math.max(0.12, quantile(probe.filter((v) => v > Math.max(0.08, noise * 5)), 0.8));
  const k = 1.75 - 1.5 * sensitivity;
  const floor = Math.max(noise * 2.5 * k, strong * 0.2 * k, 0.02);
  const need = Math.max(noise * 4.5 * k, strong * 0.4 * k, 0.035);
  const local = dilate(ink, Math.max(2, Math.round(Math.max(w, h) / 260)));
  const mask: Mask = { data: new Uint8Array(w * h), w, h };
  for (let i = 0; i < data.length; i++) if (data[i]! > floor && data[i]! > local[i]! * 0.42) mask.data[i] = 1;
  clearBorder(mask);
  for (const c of components(mask)) {
    const size = Math.max(c.maxX - c.minX, c.maxY - c.minY) + 1;
    let peak = 0;
    for (const i of c.pixels) peak = Math.max(peak, data[i]!);
    // Der Tisch neben dem Blatt berührt den Bildrand als große dunkle Fläche.
    const frame = (c.minX <= 1 || c.minY <= 1 || c.maxX >= w - 2 || c.maxY >= h - 2) && c.pixels.length > size * Math.max(w, h) * 0.02 && c.pixels.length > w * h * 0.002;
    if (peak < need || size < Math.max(2, speck) || frame) for (const i of c.pixels) mask.data[i] = 0;
  }
  fillHoles(mask, 5);
  return mask;
}

/** Färbt jeden Strich nach der Tinte darunter ein und trennt ihn dort, wo die Farbe wechselt. */
function splitByColor(traced: readonly Traced[], ch: [Field, Field, Field], pens: number, invert: boolean): { color: string; strokes: Stroke[] }[] {
  const { w, h } = ch[0];
  const at = (p: Point): number => Math.min(h - 1, Math.max(0, Math.floor(p[1]))) * w + Math.min(w - 1, Math.max(0, Math.floor(p[0])));
  const lines = traced.map((t) => {
    const pts = resample(t.points, Math.max(1.5, t.width / 2));
    // Farbton statt Helligkeit: Randpixel sind blasser, haben aber dieselbe Farbe.
    const tint = pts.map((p): [number, number, number] => {
      const i = at(p);
      const v = ch.map((f) => Math.max(0, f.data[i]!));
      const m = Math.max(...v, 0.05);
      return [v[0]! / m, v[1]! / m, v[2]! / m];
    });
    return { t, pts, tint: tint.map((_, i) => medianTint(tint.slice(Math.max(0, i - 3), i + 4))) };
  });
  const centres = inks(lines.flatMap((l) => l.tint), pens);
  const groups = centres.map(() => ({ strokes: [] as Stroke[], rgb: [] as [number, number, number][] }));
  for (const { t, pts, tint } of lines) {
    const labels = tint.map((c) => centres.map((m, k) => [Math.hypot(m[0] - c[0], m[1] - c[1], m[2] - c[2]), k] as const).reduce((a, b) => (b[0] < a[0] ? b : a))[1]);
    const runs: { k: number; from: number; to: number }[] = [];
    labels.forEach((k, i) => {
      const last = runs[runs.length - 1];
      if (last?.k === k) last.to = i;
      else runs.push({ k, from: i, to: i });
    });
    // Kurze Läufe entstehen, wo ein andersfarbiger Strich kreuzt.
    const real = runs.filter((r) => dist(pts[r.from]!, pts[r.to]!) > t.width * 3);
    const kept = real.length ? real : [runs.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a))];
    const merged: typeof runs = [];
    for (const r of kept) {
      const last = merged[merged.length - 1];
      if (last?.k === r.k) last.to = r.to;
      else merged.push({ ...r });
    }
    if (merged.length === 1) {
      groups[merged[0]!.k]!.strokes.push(t.points);
    } else {
      merged.forEach((r, i) => {
        const from = i ? merged[i - 1]!.to : 0;
        const piece = pts.slice(i ? Math.round((from + r.from) / 2) : 0, i < merged.length - 1 ? Math.round((r.to + merged[i + 1]!.from) / 2) + 1 : pts.length);
        if (piece.length > 1 && strokeLength(piece) > t.width) groups[r.k]!.strokes.push(piece);
      });
    }
    for (const p of pts) {
      const i = at(p);
      groups[merged[0]!.k]!.rgb.push(ch.map((f) => 255 * (invert ? f.data[i]! : 1 - f.data[i]!)) as [number, number, number]);
    }
  }
  return groups
    .map((g) => ({ strokes: g.strokes, color: rgbToHex([0, 1, 2].map((c) => quantile(g.rgb.map((v) => v[c]!), 0.4))) }))
    .filter((g) => g.strokes.length)
    .sort((a, b) => b.strokes.length - a.strokes.length);
}

/**
 * Höchstens `count` Farben, die wirklich vorkommen. Erst feiner aufteilen, dann zusammenlegen: Sonst belegen ein paar
 * verirrte Randpixel einen Stift, und zwei echte Farben landen im selben.
 */
function inks(tints: readonly [number, number, number][], count: number): [number, number, number][] {
  const { centres, label } = cluster(tints, count + 5);
  const parts = centres.map((c, k) => ({ c, n: label.filter((l) => l === k).length })).filter((p) => p.n > tints.length * 0.01);
  for (;;) {
    let near = { a: 0, b: 0, d: Infinity };
    parts.forEach((p, a) => parts.slice(a + 1).forEach((q, i) => {
      const d = Math.hypot(...p.c.map((v, k) => v - q.c[k]!));
      if (d < near.d) near = { a, b: a + 1 + i, d };
    }));
    if (parts.length <= count && near.d > SAME_INK) return parts.map((p) => p.c);
    const [p, q] = [parts[near.a]!, parts[near.b]!];
    const n = p.n + q.n;
    parts.splice(near.b, 1);
    parts[near.a] = { n, c: p.c.map((v, k) => (v * p.n + q.c[k]! * q.n) / n) as [number, number, number] };
  }
}
/** Näher beieinander ist es dieselbe Tinte unter anderem Licht. */
const SAME_INK = 0.12;

const medianTint = (list: [number, number, number][]): [number, number, number] => [0, 1, 2].map((c) => quantile(list.map((v) => v[c]!), 0.5)) as [number, number, number];
