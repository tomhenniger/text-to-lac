import { centerlines } from '../centerline/index.ts';
import { smoothCurves, flattenCubics } from '../centerline/bezier.ts';
import { fillHoles } from '../centerline/mask.ts';
import { EngineError } from '../errors.ts';
import type { FontFace } from '../font/face.ts';
import { simplify, strokeLength } from '../geometry.ts';
import { contours } from '../imaging/contours.ts';
import { otsu, sample, shrink, toGray } from '../imaging/image.ts';
import { nearest } from '../imaging/palette.ts';
import { type Field, field, type Rgba } from '../imaging/raster.ts';
import { stipple } from '../imaging/stipple.ts';
import { hexToRgb } from '../output/lac.ts';
import { bool, flag, label as L, num, number, type Param, type ParamValues, resolveParams, str, text } from '../params.ts';
import { rngAt } from '../rng.ts';
import { penSpacing, SOLID } from '../svg/index.ts';
import type { Drawing, Label, Point, Stroke } from '../types.ts';

export type PhotoStyle = 'hatch' | 'cross' | 'squiggle' | 'spiral' | 'ascii' | 'contour' | 'lineart' | 'fill' | 'stipple';

const TONE: readonly Param[] = [
  number('brightness', L('Helligkeit', 'Brightness'), -60, 60, 1, 0, '', { v1: 'inpBright' }),
  number('contrast', L('Kontrast', 'Contrast'), 0.4, 2.5, 0.05, 1, '×', { v1: 'inpContrast' }),
  bool('invert', L('Umkehren (für dunkle Motive)', 'Invert (for dark subjects)'), false, { v1: 'inpInvert' }),
];
const MATCH_PEN = bool('matchPen', L('Abstand nach Stiftbreite', 'Spacing from pen width'), true, { before: false });
/** Der eigene Abstand zählt nur, wenn er nicht der Stiftbreite folgt. */
const own = { hiddenIf: { key: 'matchPen', in: [true] } };
const HATCH: readonly Param[] = [
  MATCH_PEN,
  number('spacing', L('Linienabstand', 'Line spacing'), 0.6, 4, 0.1, 1.4, 'mm', { v1: 'inpHSpace', ...own }),
  number('angle', L('Winkel', 'Angle'), 0, 180, 5, 45, '°', { v1: 'inpHAngle' }),
  number('levels', L('Helligkeitsstufen', 'Tone levels'), 2, 5, 1, 4, '', { v1: 'inpHLevels' }),
];
const WAVE: readonly Param[] = [
  MATCH_PEN,
  number('spacing', L('Abstand', 'Spacing'), 1, 5, 0.1, 2, 'mm', { v1: 'inpSSpace', ...own }),
  number('amplitude', L('Ausschlag', 'Amplitude'), 0.2, 1.2, 0.05, 0.9, '×', { v1: 'inpSAmp' }),
  number('frequency', L('Frequenz', 'Frequency'), 0.5, 4, 0.1, 1.8, '', { v1: 'inpSFreq' }),
  bool('skipLight', L('Helle Flächen auslassen', 'Skip light areas'), true, { v1: 'inpWhiteSkip' }),
];

export const DEFAULT_RAMP = ' .,:;+ox*XOM@';

/** Alle Foto-Stile mit ihren Reglern; `tone` gilt für jeden. */
export const PHOTO_STYLES: readonly { id: PhotoStyle; label: Label; params: readonly Param[] }[] = [
  { id: 'hatch', label: L('Parallele Linien', 'Parallel lines'), params: [...HATCH, ...TONE] },
  { id: 'cross', label: L('Kreuzschraffur', 'Cross hatching'), params: [...HATCH, ...TONE] },
  { id: 'squiggle', label: L('Wellenlinien', 'Squiggle lines'), params: [...WAVE, ...TONE] },
  { id: 'spiral', label: L('Spirale', 'Spiral'), params: [...WAVE, ...TONE] },
  {
    id: 'stipple',
    label: L('Punkte (Stipple)', 'Dots (stipple)'),
    params: [number('dots', L('Punkte', 'Dots'), 200, 12000, 100, 3500), number('dotSize', L('Punktgröße', 'Dot size'), 0.1, 1.5, 0.05, 0.3, 'mm'), number('cutoff', L('Helle Flächen auslassen', 'Skip light areas'), 0, 60, 1, 8, '%'), number('seed', L('Startwert', 'Seed'), 0, 9999, 1, 1), ...TONE],
  },
  { id: 'ascii', label: L('Zeichenbild', 'ASCII art'), params: [number('cell', L('Zeichengröße', 'Character size'), 1.5, 8, 0.25, 3, 'mm', { v1: 'inpACell' }), text('ramp', L('Zeichen von hell nach dunkel', 'Characters from light to dark'), DEFAULT_RAMP, { v1: 'inpARamp', maxLength: 40 }), ...TONE] },
  {
    id: 'contour',
    label: L('Kanten', 'Edges'),
    params: [number('threshold', L('Schwelle (niedrig = mehr Details)', 'Threshold (low = more detail)'), 5, 60, 1, 22, '', { v1: 'inpCThresh' }), number('detail', L('Detailgrad', 'Detail'), 1, 4, 0.5, 2, 'px/mm', { v1: 'inpCRes' }), bool('hatched', L('Dunkle Flächen schraffieren', 'Hatch dark areas'), false, { v1: 'inpCHatch' }), ...TONE],
  },
  {
    id: 'lineart',
    label: L('Strichzeichnung (Mittellinie)', 'Line art (centreline)'),
    params: [bool('auto', L('Schwelle automatisch', 'Automatic threshold'), true, { v1: 'inpLAuto' }), number('threshold', L('Schwelle', 'Threshold'), 20, 240, 1, 128, '', { v1: 'inpLThresh', visibleIf: { key: 'auto', in: [false] } }), number('detail', L('Detailgrad', 'Detail'), 1, 8, 0.5, 5, 'px/mm', { v1: 'inpLRes' }), number('minLength', L('Mindestlänge', 'Minimum length'), 0, 5, 0.1, 1, 'mm', { v1: 'inpLMin' }), ...TONE],
  },
  {
    id: 'fill',
    label: L('Flächen füllen', 'Fill areas'),
    params: [number('threshold', L('Schwelle (höher = mehr Fläche)', 'Threshold (higher = more area)'), 20, 95, 1, 70, '%', { v1: 'inpFThresh' }), MATCH_PEN, number('spacing', L('Linienabstand', 'Line spacing'), 0.3, 2, 0.05, 0.45, 'mm', { v1: 'inpFSpace', ...own }), number('angle', L('Winkel', 'Angle'), 0, 180, 5, 45, '°', { v1: 'inpFAngle' }), number('detail', L('Detailgrad der Kontur', 'Outline detail'), 1, 4, 0.5, 2.5, 'px/mm', { v1: 'inpFRes' }), bool('outline', L('Ränder nachfahren', 'Trace the outline'), true, { v1: 'inpFOutline' }), ...TONE],
  },
];

export const photoStyle = (id: string): (typeof PHOTO_STYLES)[number] => {
  const s = PHOTO_STYLES.find((x) => x.id === id);
  if (!s) throw new EngineError('style-unknown', { de: `Den Stil „${id}“ gibt es nicht.`, en: `There is no style “${id}”.` });
  return s;
};

export interface PhotoInput {
  width: number;
  style: string;
  params: ParamValues;
  /** Je Farbe entsteht eine eigene Gruppe; leer = ein Stift. */
  palette: readonly string[];
  font: FontFace | null;
  penWidth?: number;
}

/** Linienabstand in Stiftbreiten: die Vorgaben der Regler bei 0,5 mm, Flächen deckend. */
const PITCH: Partial<Record<PhotoStyle, number>> = { hatch: 2.8, cross: 2.8, squiggle: 4, spiral: 4, fill: SOLID };

const MAX_PIXELS_LONGEST = 900;

type Tone = (x: number, y: number) => number;

export function photoStrokes(img: Rgba, input: PhotoInput): Drawing {
  const style = photoStyle(input.style);
  const resolved = resolveParams(style.params, input.params);
  const w = input.width;
  const h = (w * img.h) / img.w;
  const p = resolved.matchPen ? { ...resolved, spacing: penSpacing(input.penWidth ?? 0.5, PITCH[style.id]!, w, h) } : resolved;
  const small = shrink(img, MAX_PIXELS_LONGEST);
  const gray = toGray(small);
  const colors = input.palette.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const tone = (mask: Uint8Array | null): Tone => {
    const light = num(p, 'brightness') / 100;
    const contrast = num(p, 'contrast');
    const invert = flag(p, 'invert');
    return (x, y) => {
      const px = (x / w) * gray.w;
      const py = (y / h) * gray.h;
      if (mask && !mask[Math.max(0, Math.min(gray.h - 1, Math.floor(py))) * gray.w + Math.max(0, Math.min(gray.w - 1, Math.floor(px)))]) return 1;
      const l = Math.max(0, Math.min(1, (sample(gray, px, py) - 0.5) * contrast + 0.5 + light));
      return invert ? 1 - l : l;
    };
  };
  const run = (mask: Uint8Array | null): Stroke[] => RENDER[style.id](tone(mask), w, h, p, input.font);
  if (!colors.length) return { groups: [{ name: '', color: null, strokes: run(null) }], w, h };
  const rgb = colors.map(hexToRgb);
  const label = Uint8Array.from({ length: gray.data.length }, (_, i) => nearest(small.data.subarray(i * 4, i * 4 + 3), rgb));
  const groups = colors.map((color, k) => ({ name: `${k + 1}`, color, strokes: run(label.map((v) => (v === k ? 1 : 0))) }));
  return { groups: groups.filter((g) => g.strokes.length), w, h };
}

type Render = (lum: Tone, w: number, h: number, p: ParamValues, font: FontFace | null) => Stroke[];

/** Linienschar unter einem Winkel; gezeichnet wird, wo das Bild dunkler als `limit` ist. */
function hatch(lum: Tone, w: number, h: number, spacing: number, angleDeg: number, limit: number, phase = 0): Stroke[] {
  const a = (angleDeg * Math.PI) / 180;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  const half = Math.hypot(w, h) / 2;
  const n = Math.ceil(half / spacing);
  const out: Stroke[] = [];
  let flip = false;
  for (let k = -n; k <= n; k++) {
    const off = (k + phase) * spacing;
    const at = (t: number): Point => [w / 2 + dx * t - dy * off, h / 2 + dy * t + dx * off];
    const row: Stroke[] = [];
    let from: number | null = null;
    for (let t = -half; ; t += 0.4) {
      const [x, y] = at(t);
      const on = t <= half && x >= 0 && x <= w && y >= 0 && y <= h && lum(x, y) < limit;
      if (on) from ??= t;
      else if (from !== null) {
        if (t - 0.4 - from > 0.7) row.push([at(from), at(t - 0.4)]);
        from = null;
      }
      if (t > half) break;
    }
    // Hin und zurück statt jede Linie von vorn.
    out.push(...(flip ? row.reverse().map((s) => s.reverse()) : row));
    if (row.length) flip = !flip;
  }
  return out;
}

function hatchLevels(cross: boolean): Render {
  const turns = [0, 90, 45, -45, 22.5];
  return (lum, w, h, p) => {
    const levels = num(p, 'levels');
    return Array.from({ length: levels }, (_, i) => hatch(lum, w, h, num(p, 'spacing'), num(p, 'angle') + (cross ? turns[i]! : 0), 1 - (i + 1) / (levels + 0.3), cross ? 0 : i / levels)).flat();
  };
}

/** Schwingung entlang einer Bahn; `at` liefert Grundpunkt und Ausschlagrichtung zur Weglänge. */
function modulate(lum: Tone, w: number, h: number, p: ParamValues, path: Iterable<{ base: Point; normal: Point; step: number }>, out: Stroke[]): void {
  const amp = (num(p, 'amplitude') * num(p, 'spacing')) / 2;
  const skip = flag(p, 'skipLight');
  let phase = 0;
  let cur: Stroke = [];
  const flush = (): void => {
    if (cur.length > 2) out.push(simplify(cur, 0.02));
    cur = [];
  };
  for (const { base, normal, step } of path) {
    const [x, y] = base;
    const inside = x >= 0 && x <= w && y >= 0 && y <= h;
    const d = inside ? 1 - lum(x, y) : 0;
    if (!inside || (skip && d < 0.08)) {
      flush();
      continue;
    }
    phase += (0.5 + d * d * 7 * num(p, 'frequency')) * step;
    const s = amp * d * Math.sin(phase);
    cur.push([x + normal[0] * s, y + normal[1] * s]);
  }
  flush();
}

const RENDER: Record<PhotoStyle, Render> = {
  hatch: hatchLevels(false),
  cross: hatchLevels(true),
  squiggle: (lum, w, h, p) => {
    const out: Stroke[] = [];
    const spacing = num(p, 'spacing');
    const STEP = 0.2;
    let row = 0;
    for (let y = spacing / 2; y < h; y += spacing, row++) {
      const back = row % 2 === 1;
      const n = Math.floor(w / STEP);
      modulate(lum, w, h, p, (function* () {
        for (let i = 0; i <= n; i++) yield { base: [back ? w - i * STEP : i * STEP, y] as Point, normal: [0, 1] as Point, step: STEP };
      })(), out);
    }
    return out;
  },
  spiral: (lum, w, h, p) => {
    const out: Stroke[] = [];
    const spacing = num(p, 'spacing');
    const max = Math.hypot(w, h) / 2;
    const STEP = 0.22;
    modulate(lum, w, h, p, (function* () {
      for (let a = 0; ; ) {
        const r = (spacing * a) / (2 * Math.PI) + 0.3;
        if (r > max) return;
        a += STEP / Math.max(r, 0.5);
        const n: Point = [Math.cos(a), Math.sin(a)];
        yield { base: [w / 2 + r * n[0], h / 2 + r * n[1]] as Point, normal: n, step: STEP };
      }
    })(), out);
    return out;
  },
  stipple: (lum, w, h, p) => {
    const cut = num(p, 'cutoff') / 100;
    const dark = raster(lum, w, h, Math.min(4, 420 / Math.max(w, h)), (l) => (1 - l <= cut ? 0 : 1 - l));
    const k = w / dark.w;
    const r = num(p, 'dotSize') / 2;
    return stipple(dark, num(p, 'dots'), rngAt(num(p, 'seed'), 5), 14).map(([x, y]) => (r < 0.2 ? [[x * k - r, y * k], [x * k + r, y * k]] : Array.from({ length: 11 }, (_, i): Point => [x * k + r * Math.cos((i * Math.PI) / 5), y * k + r * Math.sin((i * Math.PI) / 5)])));
  },
  ascii: (lum, w, h, p, font) => {
    if (!font) throw new EngineError('style-font', { de: 'Für das Zeichenbild fehlt die Schrift.', en: 'The ASCII style needs a font.' });
    const cell = num(p, 'cell');
    const cw = cell * 0.72;
    const scale = (cell * 0.72) / font.metrics.cap;
    const ramp = [...(str(p, 'ramp').trim() ? str(p, 'ramp') : DEFAULT_RAMP)];
    const out: Stroke[] = [];
    let i = 0;
    for (let y = 0; y < h - cell / 2; y += cell)
      for (let x = 0; x < w - cw / 2; x += cw) {
        const ch = ramp[Math.min(ramp.length - 1, Math.floor((1 - lum(x + cw / 2, y + cell / 2)) * ramp.length))]!;
        const forms = font.glyphs.get(ch);
        const g = forms?.[Math.floor(rngAt(7919, i++)() * forms.length)];
        if (!g) continue;
        const left = x + Math.max(0, (cw - g.advance * scale) / 2);
        out.push(...g.strokes.map((s) => s.map(([gx, gy]): Point => [left + gx * scale, y + cell * 0.8 - gy * scale])));
      }
    return out;
  },
  contour: (lum, w, h, p) => {
    // Die Stärke der Kante ist die „Tinte“; ihre Mittellinie ist die Kontur.
    const res = num(p, 'detail') * 2;
    const f = raster(lum, w, h, Math.min(res, 2400 / Math.max(w, h)), (l) => l);
    const s = blur3(blur3(f));
    const edge = field(f.w, f.h);
    let peak = 0.05;
    for (let y = 1; y < f.h - 1; y++)
      for (let x = 1; x < f.w - 1; x++) {
        const i = y * f.w + x;
        const gx = s.data[i + 1]! - s.data[i - 1]!;
        const gy = s.data[i + f.w]! - s.data[i - f.w]!;
        edge.data[i] = Math.hypot(gx, gy);
        peak = Math.max(peak, edge.data[i]!);
      }
    const limit = num(p, 'threshold') / 255 / 1.3;
    const mask = { w: f.w, h: f.h, data: Uint8Array.from(edge.data, (v) => (v > limit ? 1 : 0)) };
    for (let i = 0; i < edge.data.length; i++) edge.data[i] = Math.min(1, edge.data[i]! / peak);
    fillHoles(mask, 4);
    const k = w / f.w;
    const lines = centerlines(edge, mask, { tolerance: 0.5, minLength: 1.2 / k, keepDots: false }).map((t) => t.points.map(([x, y]): Point => [x * k, y * k]));
    return flag(p, 'hatched') ? [...lines, ...hatch(lum, w, h, 1.6, 45, 0.35)] : lines;
  },
  lineart: (lum, w, h, p) => {
    const res = Math.min(num(p, 'detail') * 1.6, 2800 / Math.max(w, h));
    const ink = raster(lum, w, h, res, (l) => 1 - l);
    const limit = flag(p, 'auto') ? 1 - otsu(raster(lum, w, h, res, (l) => l)) : 1 - num(p, 'threshold') / 255;
    const mask = { w: ink.w, h: ink.h, data: Uint8Array.from(ink.data, (v) => (v > limit ? 1 : 0)) };
    fillHoles(mask, 3);
    const k = w / ink.w;
    return centerlines(ink, mask, { tolerance: 0.45, minLength: num(p, 'minLength') / k, keepDots: num(p, 'minLength') < 0.5 }).map((t) => t.points.map(([x, y]): Point => [x * k, y * k]));
  },
  fill: (lum, w, h, p) => {
    const limit = num(p, 'threshold') / 100;
    const lines = hatch(lum, w, h, num(p, 'spacing'), num(p, 'angle'), limit);
    if (!flag(p, 'outline')) return lines;
    const f = blur3(raster(lum, w, h, Math.min(num(p, 'detail') * 1.6, 2000 / Math.max(w, h)), (l) => 1 - l));
    const k = w / f.w;
    return [...lines, ...contours(f, 1 - limit).map((s) => soften(s).map(([x, y]): Point => [x * k, y * k])).filter((s) => strokeLength(s) > 1)];
  },
};

const soften = (s: Stroke): Stroke => (s.length < 8 ? s : flattenCubics(smoothCurves(s, { tolerance: 0.35, cornerReach: 3 }), 0.1));

function raster(lum: Tone, w: number, h: number, res: number, f: (l: number) => number): Field {
  const out = field(Math.max(8, Math.round(w * res)), Math.max(8, Math.round(h * res)));
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.data[y * out.w + x] = f(lum(((x + 0.5) * w) / out.w, ((y + 0.5) * h) / out.h));
  return out;
}

function blur3(f: Field): Field {
  const out = field(f.w, f.h);
  for (let y = 0; y < f.h; y++)
    for (let x = 0; x < f.w; x++) {
      let s = 0;
      let n = 0;
      for (let v = Math.max(0, y - 1); v <= Math.min(f.h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(f.w - 1, x + 1); u++) {
        s += f.data[v * f.w + u]!;
        n++;
      }
      out.data[y * f.w + x] = s / n;
    }
  return out;
}
