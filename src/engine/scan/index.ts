import { centerlines, type Traced } from '../centerline/index.ts';
import { EngineError } from '../errors.ts';
import { bbox } from '../geometry.ts';
import { applyH, type Homography } from '../imaging/homography.ts';
import { blankRgba, type Field, field, type Rgba } from '../imaging/raster.ts';
import { legacySheet, V1_ID, V1_PAGES } from '../template/legacy.ts';
import { ID_BITS, ID_COLUMNS } from '../template/page-id.ts';
import { cellGuides, ID_BOX, idOrigin, markerPositions, pageSize, type PaperFormat, type Sheet, type SheetCell, sheetFromBits, UNITS_PER_MM } from '../template/sheet.ts';
import { LSB, RSB } from '../font/face.ts';
import type { Glyph, Point, Stroke } from '../types.ts';
import { absorb, type Channels, gauss, inkMask, keepOwn, quantile, rectify, removeGuides } from './cell.ts';
import { foldStubs } from './fold.ts';
import { type Alignment, findPlacements, fitSurface, refine, sampleLuma } from './markers.ts';

export type ScanIssue = 'empty' | 'faint' | 'spills' | 'size' | 'position' | 'messy';

export interface ScannedCell {
  cell: SheetCell;
  /** Font-Einheiten, y nach oben; null bei leerem Kästchen und bei Sätzen. */
  glyph: Glyph | null;
  /** Dieselben Striche in mm relativ zur Zellecke, zum Darüberlegen über den Ausschnitt. */
  strokes: Stroke[];
  /** Entzerrtes Bild des Kästchens, `SNIPPET_SCALE` Pixel je mm. */
  snippet: Rgba;
  /** Stiftbreite in mm. */
  penWidth: number;
  confidence: number;
  issues: ScanIssue[];
}

export interface ScannedPage {
  sheet: Sheet;
  cells: ScannedCell[];
  /** Geometrische Güte: Unschärfe in mm und Auflösung auf dem Blatt. */
  blurMm: number;
  pxPerMm: number;
}

export interface ScanOptions {
  onProgress?: (done: number) => void;
}

export const SNIPPET_SCALE = 8;
const SCALE = 16;
/** Rand um das Kästchen, in den hinein ein Buchstabe überstehen darf. */
const PAD = 2;
export const MAX_PIXELS = 50e6;

const FORMATS: PaperFormat[] = ['A4', 'Letter'];

/** Liest eine ausgefüllte Vorlage ein (v2 oder v1). Wirft `EngineError` mit einem Text für die Oberfläche. */
export function scanPage(img: Rgba, opt: ScanOptions = {}): ScannedPage {
  const { sheet, align, bow } = locate(img);
  if (sheet.id?.extent === 'sample') throw new EngineError('scan-is-sample', { de: 'Das ist eine Seite der Textprobe. Lies sie dort ein.', en: 'This page belongs to the writing sample. Import it there.' });
  const warp = flatten(img, sheet, align, bow);
  opt.onProgress?.(0.08);
  return { sheet, cells: readCells(img, sheet, align, warp, opt), blurMm: align.blurMm, pxPerMm: align.pxPerMm };
}

/** Höhe der Wölbung in mm über die Blattbreite, gemessen von Eckmarke zu Eckmarke. */
export type Bow = (x: number) => number;

/** Weist Bilder ab, die zu groß für den Speicher oder zu klein zum Lesen sind. */
export function checkPhoto(img: Rgba): void {
  if (img.w * img.h > MAX_PIXELS) throw new EngineError('image-too-large', { de: 'Das Bild hat mehr als 50 Megapixel.', en: 'The image has more than 50 megapixels.' });
  if (Math.min(img.w, img.h) < 700) throw new EngineError('scan-too-small', { de: 'Das Bild ist zu klein. Nimm das Original der Kamera, nicht eine verkleinerte Kopie.', en: 'The image is too small. Use the original photo, not a resized copy.' });
}

export const blurred = (a: Alignment): boolean => a.blurMm > 0.75 || a.pxPerMm < 5;
export const blurError = (): EngineError => new EngineError('scan-blurred', { de: 'Das Bild ist zu unscharf oder zu klein. Halte die Kamera ruhig und fotografiere das Blatt formatfüllend.', en: 'The image is too blurry or too small. Hold the camera still and fill the frame with the sheet.' });

export function locate(img: Rgba): { sheet: Sheet; align: Alignment; bow: Bow } {
  checkPhoto(img);
  const pages = FORMATS.map((f) => {
    const { w, h } = pageSize(f);
    return { positions: markerPositions(w, h), size: 6 };
  });
  let blurry = false;
  for (const p of findPlacements(img, pages)) {
    for (const [i, page] of pages.entries()) {
      const align = refine(img, p.toImage, page);
      if (!align) continue;
      const found = readId(img, align.toImage, pageSize(FORMATS[i]!).w);
      if (blurred(align)) blurry = true;
      else if (found) return { ...found, align };
    }
  }
  if (blurry) throw blurError();
  throw new EngineError('scan-no-id', { de: 'Die Seitenkennung oben auf dem Blatt ist nicht lesbar. Ist sie verdeckt oder überschrieben?', en: 'The page code at the top of the sheet cannot be read. Is it covered or written over?' });
}

/** Mögliche Wölbungen, flache zuerst. Jede Lesung prüft 16 Bit Prüfsumme und 4 Bit Version, die paar Dutzend Versuche raten also nichts zusammen. */
const BOWS: readonly (readonly [bow: number, lean: number])[] = Array.from({ length: 33 }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.25).flatMap((b) => [0, -1, 1].map((l) => [b, l * Math.abs(b) * 0.8] as const));

/** Helligkeit einer Stelle auf dem Blatt, gemittelt über 0,7 mm. */
export const lumaAt = (img: Rgba, h: Homography) => (x: number, y: number): number => {
  let s = 0;
  for (const dx of [-0.35, 0, 0.35]) for (const dy of [-0.35, 0, 0.35]) s += sampleLuma(img, ...applyH(h, [x + dx, y + dy]));
  return s / 9;
};

/** Liest ein Kennungsfeld bei jeder Wölbung, bis `decode` etwas Gültiges erkennt. `from` und `to` sind die Mitten der Eckmarken. */
export function readCode<T>(at: (x: number, y: number) => number, box: { x: number; y: number; module: number; columns: number; rows: number }, from: number, to: number, black: number, decode: (bits: boolean[]) => T | null): { found: T; bow: Bow } | null {
  for (const [b, lean] of BOWS) {
    const bow: Bow = (x) => {
      const t = (x - from) / (to - from);
      return 4 * t * (1 - t) * (b + lean * (1 - 2 * t));
    };
    const values = Array.from({ length: box.columns * box.rows }, (_, i) => {
      const x = box.x + ((i % box.columns) + 0.5) * box.module;
      return at(x, box.y + (Math.floor(i / box.columns) + 0.5) * box.module + bow(x));
    });
    // Weiß wandert mit dem Schatten: je Stelle der hellste Wert der Umgebung.
    const bits = values.map((v, i) => {
      const col = i % box.columns;
      let white = 0;
      for (let k = Math.max(0, col - 6); k <= Math.min(box.columns - 1, col + 6); k++) for (let r = 0; r < box.rows; r++) white = Math.max(white, values[k + r * box.columns]!);
      return v < (white + black) / 2;
    });
    const found = decode(bits);
    if (found) return { found, bow };
  }
  return null;
}

/** Liest erst die Kennung der v2-Vorlage, sonst die sechs Kästchen der v1-Vorlage. */
function readId(img: Rgba, h: Homography, pageW: number): { sheet: Sheet; bow: Bow } | null {
  const at = lumaAt(img, h);
  const black = Math.max(at(15, 15), at(pageW - 15, 15));
  const [x, y] = idOrigin(pageW);
  const code = readCode(at, { x, y, module: ID_BOX.module, columns: ID_COLUMNS, rows: ID_BITS / ID_COLUMNS }, 11, pageW - 11, black, sheetFromBits);
  if (code) return { sheet: code.found, bow: code.bow };
  if (pageW !== 210) return null;
  let id = 0;
  for (let b = 0; b < V1_ID.bits; b++) {
    const x = V1_ID.x + b * (V1_ID.box + V1_ID.gap) + V1_ID.box / 2;
    const v = at(x, V1_ID.y + V1_ID.box / 2);
    const white = at(x + V1_ID.box / 2 + V1_ID.gap / 2, V1_ID.y + V1_ID.box / 2);
    if (white - black < 30) return null;
    if (v < (white + black) / 2) id |= 1 << b;
  }
  return id >= 1 && id <= V1_PAGES ? { sheet: legacySheet(id - 1), bow: () => 0 } : null;
}

/** Misst an Grundlinien und Rahmen, wie weit das Papier von der Ebene abweicht. */
export function flatten(img: Rgba, sheet: Sheet, align: Alignment, bow: Bow): (p: Point) => Point {
  const h = align.toImage;
  const reach = 1.3;
  const N = 40;
  // Auf der linierten Seite bedeckt Schrift oft mehr als die halbe Linie: Dort zählt je Höhe das Hellste, die Linie bleibt darin als Einschnitt.
  const lined = sheet.id?.extent === 'sample';
  const K = lined ? 60 : 25;
  /** Lage der dunklen Linie quer zur Suchrichtung; Median entlang der Linie blendet Tinte aus. */
  const offset = (from: Point, to: Point, across: Point): number | null => {
    const rows: number[][] = Array.from({ length: N + 1 }, () => []);
    for (let k = 0; k < K; k++) {
      const t = (k + 0.5) / K;
      for (let i = 0; i <= N; i++) {
        const d = -reach + (2 * reach * i) / N;
        const x = from[0] + (to[0] - from[0]) * t + across[0] * d;
        rows[i]!.push(sampleLuma(img, ...applyH(h, [x, from[1] + (to[1] - from[1]) * t + across[1] * d + bow(x)])));
      }
    }
    const profile = rows.map((r) => quantile(r, lined ? 0.85 : 0.5));
    const paper = quantile(profile, 0.7);
    let at = 0;
    for (let i = 1; i <= N; i++) if (profile[i]! < profile[at]!) at = i;
    const depth = paper - profile[at]!;
    const spread = quantile(profile.map((v) => Math.abs(v - paper)), 0.5);
    if (depth < Math.max(3, spread * 3.5) || at < 3 || at > N - 3) return null;
    let s = 0;
    let m = 0;
    for (let i = at - 4; i <= at + 4; i++) {
      const v = Math.max(0, paper - (profile[i] ?? paper) - depth * 0.25);
      s += v * i;
      m += v;
    }
    return -reach + (2 * reach * (s / m)) / N;
  };
  const dy: { x: number; y: number; v: number }[] = [];
  const dx: { x: number; y: number; v: number }[] = [];
  for (const c of sheet.cells) {
    const y = offset([c.x + c.inkX, c.y + c.baseY], [c.x + c.w - 1, c.y + c.baseY], [0, 1]);
    if (y !== null) dy.push({ x: c.x + c.w / 2, y: c.y + c.baseY, v: y + bow(c.x + c.w / 2) });
    // Die linierte Seite hat keine senkrechten Linien.
    const x = lined ? null : offset([c.x, c.y + 0.6], [c.x, c.y + c.h - 0.6], [1, 0]);
    if (x !== null) dx.push({ x: c.x, y: c.y + c.h / 2, v: x });
  }
  // Die Eckmarken sind durch die Entzerrung schon genau und halten die Fläche am Rand fest.
  for (const [x, y] of sheet.marker.positions)
    for (let i = 0; i < 3; i++) {
      dy.push({ x: x + 3, y: y + 3, v: 0 });
      dx.push({ x: x + 3, y: y + 3, v: 0 });
    }
  const fx = fitSurface(dx, sheet.w, sheet.h);
  const fy = fitSurface(dy, sheet.w, sheet.h);
  return ([x, y]) => [x + fx(x, y), y + fy(x, y)];
}

interface Extracted {
  cell: SheetCell;
  ch: Channels;
  snippet: Rgba;
}

function readCells(img: Rgba, sheet: Sheet, align: Alignment, warp: (p: Point) => Point, opt: ScanOptions): ScannedCell[] {
  // Unschärfe der Kamera in Zielpixeln: 20–80 %-Breite einer Kante = 1,68 σ.
  const blurPx = Math.max(0.6, (align.blurMm / 1.68) * SCALE);
  const extracted: Extracted[] = sheet.cells.map((cell, i) => {
    const w = cell.w + 2 * PAD;
    const h = cell.h + 2 * PAD;
    const ch = rectify(img, align.toImage, warp, cell.x - PAD, cell.y - PAD, w, h, SCALE);
    const snippet = toSnippet(ch, cell);
    absorb(ch, SCALE);
    const own = cellGuides(sheet, cell);
    const around = sheet.cells.filter((o) => o !== cell && Math.abs(o.x + o.w / 2 - cell.x - cell.w / 2) < (o.w + cell.w) / 2 + PAD && Math.abs(o.y + o.h / 2 - cell.y - cell.h / 2) < (o.h + cell.h) / 2 + PAD);
    removeGuides(ch, [own.base, ...own.other, ...own.frame], [PAD, PAD], SCALE, blurPx);
    for (const o of around) {
      const g = cellGuides(sheet, o);
      removeGuides(ch, [g.base, ...g.other, ...g.frame].filter((l) => !shared(l.a, l.b, o, cell)), [PAD + o.x - cell.x, PAD + o.y - cell.y], SCALE, blurPx);
    }
    opt.onProgress?.(0.08 + (0.5 * (i + 1)) / sheet.cells.length);
    return { cell, ch, snippet };
  });

  const color = inkColor(extracted);
  const inks = extracted.map((e) => {
    const ink = project(e.ch, color.rgb);
    gauss(ink, Math.min(1.1, 0.35 * (SCALE / align.pxPerMm) + 0.3));
    return ink;
  });
  const noise = quantile(inks.map((f) => spreadOf(f)), 0.5);
  const peaks = inks.map((f) => quantile(f.data, 0.995)).filter((p) => p > noise * 6);
  const pageInk = peaks.length ? quantile(peaks, 0.5) : 1;

  return extracted.map((e, i) => {
    const out = readCell(e, inks[i]!, noise, pageInk);
    opt.onProgress?.(0.58 + (0.42 * (i + 1)) / extracted.length);
    return out;
  });
}

const shared = (a: Point, b: Point, from: SheetCell, own: SheetCell): boolean => {
  // Eine Rahmenlinie, die auch zur eigenen Zelle gehört, ist schon entfernt.
  const vertical = a[0] === b[0];
  const at = vertical ? from.x + a[0] : from.y + a[1];
  const edges = vertical ? [own.x, own.x + own.w] : [own.y, own.y + own.h];
  const level = vertical ? Math.abs(from.y - own.y) < 0.01 : Math.abs(from.x - own.x) < 0.01;
  return level && edges.some((v) => Math.abs(v - at) < 0.01);
};

/** Rauschen aus dem mittleren Betrag kleiner Werte; Tinte bedeckt nie die Hälfte eines Kästchens. */
export const spreadOf = (f: Field): number => quantile(f.data.map(Math.abs), 0.5) * 1.48;

/** Farbe der kräftigsten Tinte der Seite als Lichtverlust je Kanal. */
export function inkColor(cells: readonly { ch: Channels; cell: Pick<SheetCell, 'inkX' | 'inkY'> }[], margin = PAD, scale = SCALE): { rgb: Point | number[] } {
  const px: { v: number; rgb: [number, number, number] }[] = [];
  for (const { ch, cell } of cells) {
    const [r, g, b] = ch;
    const x0 = Math.round((margin + cell.inkX) * scale);
    for (let y = Math.round((margin + cell.inkY) * scale); y < r.h - margin * scale; y += 3)
      for (let x = x0; x < r.w - margin * scale; x += 3) {
        const i = y * r.w + x;
        const v = r.data[i]! + g.data[i]! + b.data[i]!;
        if (v > 0.45) px.push({ v, rgb: [r.data[i]!, g.data[i]!, b.data[i]!] });
      }
  }
  if (px.length < 40) return { rgb: [0.8, 0.8, 0.8] };
  px.sort((a, b) => b.v - a.v);
  const top = px.slice(Math.floor(px.length * 0.02), Math.max(40, Math.floor(px.length * 0.25)));
  return { rgb: [0, 1, 2].map((c) => quantile(top.map((p) => p.rgb[c]!), 0.5)) };
}

/** Anteil der Tintenfarbe je Pixel; fremde Farben (Hilfslinien, Flecken) zählen weniger, das Rauschen mittelt sich. */
export function project(ch: Channels, rgb: readonly number[]): Field {
  const n = rgb.reduce((s, v) => s + v * v, 0);
  const [r, g, b] = ch;
  const [kr, kg, kb] = rgb.map((v) => v / n) as [number, number, number];
  const out = field(r.w, r.h);
  for (let i = 0; i < out.data.length; i++) out.data[i] = Math.min(1.2, r.data[i]! * kr + g.data[i]! * kg + b.data[i]! * kb);
  return out;
}

function toSnippet(ch: Channels, cell: SheetCell): Rgba {
  const k = SCALE / SNIPPET_SCALE;
  const img = blankRgba(Math.round(cell.w * SNIPPET_SCALE), Math.round(cell.h * SNIPPET_SCALE));
  const o = PAD * SCALE;
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      ch.forEach((f, c) => {
        let s = 0;
        for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) s += f.data[Math.min(f.h - 1, o + y * k + v) * f.w + Math.min(f.w - 1, o + x * k + u)]!;
        img.data[(y * img.w + x) * 4 + c] = s / (k * k);
      });
  return img;
}




function readCell({ cell, snippet }: Extracted, ink: Field, noise: number, pageInk: number): ScannedCell {
  const { mask, strength } = inkMask(ink, noise, pageInk, SCALE);
  // Links und bei Sätzen oben steht gedruckte Beschriftung; was überwiegend dort liegt, ist keine Handschrift.
  const x0 = Math.round((PAD + cell.inkX - 0.4) * SCALE);
  const y0 = Math.round((PAD + cell.inkY) * SCALE);
  const { spills } = keepOwn(mask, { x0: Math.round((PAD + cell.inkX) * SCALE), y0, x1: (PAD + cell.w) * SCALE, y1: (PAD + cell.h) * SCALE });
  for (let y = 0; y < mask.h; y++) mask.data.fill(0, y * mask.w, y * mask.w + (cell.inkY && y < y0 ? mask.w : x0));
  const traced = centerlines(ink, mask, { tolerance: 0.45, minLength: 0.3 * SCALE, keepDots: true });
  const lines = traced.map((t) => t.points.map(([x, y]): Point => [x / SCALE - PAD, y / SCALE - PAD]));
  const cap = cell.baseY - cell.capY;
  const strokes = cell.kind === 'sentence' ? lines : foldStubs(lines, 0.04 * cap, 0.4 * cap, 0.2 * cap);
  const base = { cell, snippet, strokes };
  if (!strokes.length) return { ...base, glyph: null, penWidth: 0, confidence: 1, issues: ['empty'] };
  const penWidth = penOf(traced) / SCALE;
  const { issues, confidence } = judge(cell, lines, { spills, strength, noise, pageInk });
  return { ...base, penWidth, confidence, issues, glyph: cell.kind === 'sentence' ? null : toGlyph(cell, strokes, confidence) };
}

const penOf = (t: readonly Traced[]): number => {
  const lines = t.filter((l) => !l.dot);
  return quantile((lines.length ? lines : t).map((l) => l.width), 0.5);
};

function toGlyph(cell: SheetCell, strokes: readonly Stroke[], confidence: number): Glyph {
  const b = bbox(strokes)!;
  const r = (v: number): number => Math.round(v * 10) / 10;
  return {
    id: `${cell.key}#${cell.position}#${cell.variant}`,
    advance: Math.round((b.maxX - b.minX) * UNITS_PER_MM) + LSB + RSB,
    strokes: strokes.map((s) => s.map(([x, y]): Point => [r((x - b.minX) * UNITS_PER_MM + LSB), r((cell.baseY - y) * UNITS_PER_MM)])),
    source: 'paper',
    position: cell.position,
    confidence,
  };
}

/** Zeichen, die absichtlich klein sind oder über der Grundlinie schweben. */
const SMALL = /^[.,;:\-'"“”„‚‘’…*°–_~+=]+$/u;

/** Auffälliges für die Prüfansicht: lieber einmal zu viel zeigen als still falsch übernehmen. */
function judge(cell: SheetCell, strokes: readonly Stroke[], m: { spills: boolean; strength: number; noise: number; pageInk: number }): { issues: ScanIssue[]; confidence: number } {
  const b = bbox(strokes)!;
  const issues: ScanIssue[] = [];
  let confidence = 1;
  const flag = (issue: ScanIssue, factor: number): void => {
    issues.push(issue);
    confidence *= factor;
  };
  if (m.spills) flag('spills', 0.6);
  if (m.strength < Math.max(m.noise * 8, m.pageInk * 0.55)) flag('faint', 0.6);
  if (cell.kind === 'glyph' && !SMALL.test(cell.key)) {
    const x = cell.baseY - cell.xHeightY;
    const height = b.maxY - b.minY;
    if (height < x * 0.45 || height > cell.h) flag('size', 0.5);
    if (b.minY > cell.baseY - x * 0.35 || b.maxY < cell.xHeightY) flag('position', 0.5);
  }
  if (strokes.length > 3 + [...cell.key].length * 3 && cell.kind === 'glyph') flag('messy', 0.5);
  return { issues, confidence: Math.round(confidence * 100) / 100 };
}
