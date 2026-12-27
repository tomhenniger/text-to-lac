import { EngineError } from '../errors.ts';
import type { GlyphPosition, Lang, Point } from '../types.ts';
import { type Extent, type Slot, slotList } from './charset.ts';
import { decodePageId, encodePageId, ID_COLUMNS, MASK_BITS, type PageId } from './page-id.ts';

export type Rgb = [number, number, number];

/** Gedrucktes in mm auf dem Blatt; daraus entstehen PDF, Vorschau und Testbilder. */
export interface PageArt {
  w: number;
  h: number;
  rects: { x: number; y: number; w: number; h: number; rgb: Rgb }[];
  lines: { a: Point; b: Point; width: number; rgb: Rgb; dash?: number }[];
  texts: { x: number; y: number; text: string; size: number; rgb: Rgb }[];
}

export interface Guide {
  a: Point;
  b: Point;
  width: number;
  dash?: number;
}

export interface SheetCell {
  key: string;
  variant: number;
  position: GlyphPosition;
  kind: 'glyph' | 'sentence';
  x: number;
  y: number;
  w: number;
  h: number;
  /** Ab hier darf Tinte stehen, davor ist die Beschriftung gedruckt. Relativ zur Zellecke, wie alle folgenden. */
  inkX: number;
  inkY: number;
  capY: number;
  xHeightY: number;
  baseY: number;
  descY: number;
}

export interface Sheet {
  template: 'v1' | 'v2';
  format: PaperFormat;
  page: number;
  w: number;
  h: number;
  marker: { size: number; positions: [Point, Point, Point, Point] };
  cells: SheetCell[];
  /** y des Bands „Bis hier reicht es“ unter dem Minimum; null, wenn die Seite keins hat. */
  divider: number | null;
  id: PageId | null;
}

export type PaperFormat = 'A4' | 'Letter';
const PAGE: Record<PaperFormat, { w: number; h: number; row: number }> = { A4: { w: 210, h: 297, row: 17 }, Letter: { w: 215.9, h: 279.4, row: 16.2 } };

const MARGIN = 12;
const MARKER = 6;
const GRID_TOP = 26;
const COLUMNS = 8;
const ROWS = 14;
/** Höhe des Bands zwischen Minimum und Rest; breiter als der Rand, den der Scan um ein Kästchen mitliest. */
const DIVIDER = 6;
/** Versalhöhe auf der Vorlage: 7 mm = 700 Font-Einheiten, wie in v1. */
export const UNITS_PER_MM = 100;
const CAP = 7;
export const ID_BOX = { module: 2, y: 13 };

/** Reihenfolge: oben links, oben rechts, unten rechts, unten links. */
export function markerPositions(w: number, h: number): [Point, Point, Point, Point] {
  const r = w - MARGIN - MARKER;
  const b = h - MARGIN - MARKER;
  return [[MARGIN, MARGIN], [r, MARGIN], [r, b], [MARGIN, b]];
}

export const pageSize = (f: PaperFormat): { w: number; h: number } => PAGE[f];
export const idOrigin = (w: number): Point => [(w - ID_COLUMNS * ID_BOX.module) / 2, ID_BOX.y];

const spanOf = (s: Slot): number => (s.kind === 'sentence' ? COLUMNS : [...s.key].length > 2 ? 2 : 1);

/** Verteilt Kästchen auf das Raster; hört auf, wenn das Blatt voll ist, und meldet, wie viele passten. */
function place(slots: readonly Slot[], format: PaperFormat): { cells: SheetCell[]; used: number; divider: number | null } {
  const page = PAGE[format];
  const split = slots.some((s) => s.starter) && slots.some((s) => !s.starter);
  const height = split ? page.row - DIVIDER / ROWS : page.row;
  let divider: number | null = null;
  const cw = (page.w - 2 * MARGIN) / COLUMNS;
  const cells: SheetCell[] = [];
  let row = 0;
  let col = 0;
  for (const s of slots) {
    const span = spanOf(s);
    const ends = split && divider === null && !s.starter;
    if (col + span > COLUMNS || (ends && col > 0)) {
      row++;
      col = 0;
    }
    if (row >= ROWS) return { cells, used: cells.length, divider };
    if (ends) divider = GRID_TOP + row * height;
    const sentence = s.kind === 'sentence';
    const baseY = sentence ? 12 : 10.4;
    cells.push({
      key: s.key,
      variant: s.variant,
      position: s.position,
      kind: s.kind,
      x: MARGIN + col * cw,
      y: GRID_TOP + row * height + (divider === null ? 0 : DIVIDER),
      w: span * cw,
      h: height,
      inkX: sentence ? 0.5 : labelWidth(s),
      inkY: sentence ? 3.4 : 0,
      capY: baseY - CAP,
      xHeightY: baseY - CAP * (480 / 700),
      baseY,
      descY: baseY + CAP * (250 / 700),
    });
    col += span;
  }
  return { cells, used: slots.length, divider };
}

const labelWidth = (s: Slot): number => (spanOf(s) > 1 ? 7.5 : [...s.key].length > 1 ? 4.6 : 4);

function sheetFrom(id: PageId, slots: readonly Slot[]): Sheet {
  const { w, h } = PAGE[id.format];
  const { cells, divider } = place(slots, id.format);
  return { template: 'v2', format: id.format, page: id.page, w, h, marker: { size: MARKER, positions: markerPositions(w, h) }, cells, divider, id };
}

export interface SheetRequest {
  extent: Extent;
  lang: Lang;
  format: PaperFormat;
  /** Eigene Formen für Wortanfang, -mitte und -ende (nur detailliert). */
  positions: boolean;
  /** Wie viele Formen je Schlüssel schon da sind; die werden nicht noch einmal gedruckt. */
  have?: ReadonlyMap<string, number>;
  /** Für `extent: 'text'`: nur die Zeichen, die darin vorkommen. */
  text?: string;
}

export const haveKey = (key: string, position: GlyphPosition): string => (position === 'any' ? key : `${key}\n${position}`);

/** Die Zeichen eines Texts, jedes einmal, in der Reihenfolge ihres Auftretens. */
export const charsOf = (text: string): string[] => [...new Set(text.normalize('NFC').replace(/\s/gu, ''))];

export function createSheets(req: SheetRequest): Sheet[] {
  const all = slotList(req.extent, req.lang);
  const only = req.extent === 'text' ? new Set(charsOf(req.text ?? '')) : null;
  const wanted = all.flatMap((s, i) =>
    (only && !only.has(s.key)) || (s.position !== 'any' && !req.positions) || (s.kind === 'glyph' && s.variant < (req.have?.get(haveKey(s.key, s.position)) ?? 0)) ? [] : [i],
  );
  const sheets: Sheet[] = [];
  for (let at = 0; at < wanted.length; ) {
    const start = wanted[at]!;
    const window = wanted.slice(at).filter((i) => i - start < MASK_BITS);
    const { used } = place(window.map((i) => all[i]!), req.format);
    const chosen = window.slice(0, used);
    const id: PageId = { format: req.format, lang: req.lang, extent: req.extent, page: sheets.length, start, mask: chosen.map((i) => i - start) };
    sheets.push(sheetFrom(id, chosen.map((i) => all[i]!)));
    at += used;
  }
  if (!sheets.length) throw new EngineError('template-nothing-left', { de: 'Für diesen Umfang ist schon alles erfasst.', en: 'Everything for this scope is already captured.' });
  return sheets;
}

/** Baut die Seite aus ihrer gedruckten Kennung wieder auf; null, wenn die Prüfsumme nicht stimmt. */
export function sheetFromBits(bits: readonly boolean[]): Sheet | null {
  const id = decodePageId(bits);
  if (!id) return null;
  if (id.extent === 'sample') return sampleSheet(id);
  const all = slotList(id.extent, id.lang);
  const slots = id.mask.map((m) => all[id.start + m]);
  return slots.length && slots.every((s) => s !== undefined) ? sheetFrom(id, slots) : null;
}

const GUIDE: Rgb = [176, 212, 242];
const GUIDE_FAINT: Rgb = [208, 229, 246];
const LABEL: Rgb = [96, 150, 196];
const BLACK: Rgb = [0, 0, 0];

/** Hilfslinien einer Zelle, relativ zu ihrer Ecke. Rahmen und Grundlinie braucht der Scan zum Ausrichten. */
export function cellGuides(sheet: Sheet, c: SheetCell): { base: Guide; frame: Guide[]; other: Guide[] } {
  const legacy = sheet.template === 'v1';
  const from = legacy ? c.inkX : 0;
  const to = legacy ? c.w - 1 : c.w;
  const line = (y: number, width: number, dash?: number): Guide => ({ a: [from, y], b: [to, y], width, ...(dash ? { dash } : {}) });
  const frameWidth = legacy ? 0.2 : 0.15;
  return {
    base: line(c.baseY, legacy ? 0.3 : 0.25),
    frame: [
      { a: [0, 0], b: [0, c.h], width: frameWidth },
      { a: [c.w, 0], b: [c.w, c.h], width: frameWidth },
      { a: [0, 0], b: [c.w, 0], width: frameWidth },
      { a: [0, c.h], b: [c.w, c.h], width: frameWidth },
    ],
    other: legacy ? [line(c.capY, 0.2, 1), line(c.xHeightY, 0.2, 1), line(c.descY, 0.2, 1)] : [line(c.capY, 0.15), line(c.xHeightY, 0.15), line(c.descY, 0.15)],
  };
}

const TEXT = {
  de: {
    title: 'Handschrift',
    how: 'Mit dunklem Stift in die Kästchen schreiben, Buchstaben auf die kräftigere Linie. Fehler einfach leer lassen. Danach das ganze Blatt mit allen vier Ecken fotografieren.',
    print: 'In Originalgröße drucken (100 %)',
    page: 'Seite',
    divider: 'Bis hier reicht es, der Rest macht die Schrift lebendiger.',
  },
  en: {
    title: 'Handschrift',
    how: 'Write in the boxes with a dark pen, letters on the stronger line. Leave a box empty if unsure. Then photograph the whole sheet with all four corners.',
    print: 'Print at actual size (100%)',
    page: 'Page',
    divider: 'This is enough to start. The rest makes your handwriting livelier.',
  },
};
const POSITION_MARK: Record<GlyphPosition, [string, string]> = { any: ['', ''], initial: ['', '-'], medial: ['-', '-'], final: ['-', ''] };

/** Eckmarken und Seitenkennung, auf jeder Vorlage gleich. */
function headArt(sheet: Sheet, id: PageId): PageArt {
  const art: PageArt = { w: sheet.w, h: sheet.h, rects: [], lines: [], texts: [] };
  for (const [x, y] of sheet.marker.positions) art.rects.push({ x, y, w: MARKER, h: MARKER, rgb: BLACK });
  const [ox, oy] = idOrigin(sheet.w);
  encodePageId(id).forEach((bit, i) => {
    if (bit) art.rects.push({ x: ox + (i % ID_COLUMNS) * ID_BOX.module, y: oy + Math.floor(i / ID_COLUMNS) * ID_BOX.module, w: ID_BOX.module, h: ID_BOX.module, rgb: BLACK });
  });
  return art;
}

export function sheetArt(sheet: Sheet, pageCount: number): PageArt {
  const id = sheet.id;
  if (!id) throw new Error('Nur Vorlagen der Version 2 lassen sich drucken.');
  const art = headArt(sheet, id);
  const t = TEXT[id.lang];
  art.texts.push({ x: 21, y: 22.6, text: t.how, size: 6.2, rgb: [110, 110, 110] });
  art.texts.push({ x: 21, y: sheet.h - 13.5, text: `${t.title} · ${t.page} ${sheet.page + 1}/${pageCount} · ${t.print}`, size: 7, rgb: [110, 110, 110] });

  if (sheet.divider !== null) {
    const y = sheet.divider + DIVIDER / 2;
    art.texts.push({ x: MARGIN, y: y + 0.9, text: t.divider, size: 7.5, rgb: LABEL });
    // Helvetica läuft im Mittel eine halbe Schriftgröße je Zeichen, dazu etwas Luft.
    art.lines.push({ a: [MARGIN + 3 + t.divider.length * 7.5 * 0.3528 * 0.62, y], b: [sheet.w - MARGIN, y], width: 0.25, rgb: GUIDE });
  }

  const seen = new Set<string>();
  for (const c of sheet.cells) {
    const g = cellGuides(sheet, c);
    const add = (guide: Guide, rgb: Rgb): void => {
      const a: Point = [c.x + guide.a[0], c.y + guide.a[1]];
      const b: Point = [c.x + guide.b[0], c.y + guide.b[1]];
      // Benachbarte Zellen teilen sich Rahmenlinien; doppelt gedruckt wären sie auf manchen Druckern dunkler.
      const key = [...a, ...b].map((v) => v.toFixed(2)).join();
      if (seen.has(key)) return;
      seen.add(key);
      art.lines.push({ a, b, width: guide.width, rgb });
    };
    g.frame.forEach((l) => add(l, GUIDE_FAINT));
    g.other.forEach((l) => add(l, GUIDE_FAINT));
    add(g.base, GUIDE);
    const [before, after] = POSITION_MARK[c.position];
    if (c.kind === 'sentence') art.texts.push({ x: c.x + 1, y: c.y + 2.8, text: c.key, size: 7.5, rgb: LABEL });
    else art.texts.push({ x: c.x + 0.7, y: c.y + c.baseY, text: before + c.key + after, size: c.key.length > 2 ? 8 : c.key.length > 1 || before || after ? 7.5 : 9, rgb: LABEL });
  }
  return art;
}

/** Linierte Seite der Textprobe. */
const LINE = { first: 36, pitch: 9, segments: 6 };

export const sampleLines = (sheet: Sheet): number[] => [...new Set(sheet.cells.map((c) => c.y + c.baseY))];

/** Jede Linie zerfällt in Abschnitte: An ihnen misst der Scan die Wölbung des Papiers. */
function sampleSheet(id: PageId): Sheet {
  const { w, h } = PAGE[id.format];
  const rows = Math.floor((h - 26 - LINE.first) / LINE.pitch) + 1;
  const cw = (w - 2 * MARGIN) / LINE.segments;
  const cells = Array.from({ length: rows * LINE.segments }, (_, i): SheetCell => {
    const x = MARGIN + (i % LINE.segments) * cw;
    const y = LINE.first + Math.floor(i / LINE.segments) * LINE.pitch - 7;
    return { key: '', variant: 0, position: 'any', kind: 'sentence', x, y, w: cw, h: LINE.pitch, inkX: 0, inkY: 0, capY: 1, xHeightY: 4, baseY: 7, descY: LINE.pitch };
  });
  return { template: 'v2', format: id.format, page: id.page, w, h, marker: { size: MARKER, positions: markerPositions(w, h) }, cells, divider: null, id };
}

export const createSampleSheets = (lang: Lang, format: PaperFormat, pages = 2): Sheet[] =>
  Array.from({ length: pages }, (_, page) => sampleSheet({ format, lang, extent: 'sample', page, start: 0, mask: [] }));

const SAMPLE_TEXT = {
  de: { how: 'Schreib den Text so, wie du immer schreibst: dunkler Stift, auf die Linien. Verschreiben und Durchstreichen ist in Ordnung.', text: 'Text zum Abschreiben' },
  en: { how: 'Write the text the way you always write: dark pen, on the lines. Mistakes and crossing out are fine.', text: 'Text to copy' },
};

export function sampleArt(sheet: Sheet, pageCount: number): PageArt {
  const id = sheet.id!;
  const art = headArt(sheet, id);
  const t = TEXT[id.lang];
  art.texts.push({ x: 21, y: 22.6, text: SAMPLE_TEXT[id.lang].how, size: 7, rgb: [110, 110, 110] });
  art.texts.push({ x: 21, y: sheet.h - 13.5, text: `${t.title} · ${t.page} ${sheet.page + 1}/${pageCount} · ${t.print}`, size: 7, rgb: [110, 110, 110] });
  for (const y of sampleLines(sheet)) art.lines.push({ a: [MARGIN, y], b: [sheet.w - MARGIN, y], width: 0.25, rgb: GUIDE });
  return art;
}

/** Beiblatt mit dem Text zum Danebenlegen; es wird nicht eingelesen. */
export function sampleTextArt(text: string, lang: Lang, format: PaperFormat): PageArt[] {
  const { w, h } = PAGE[format];
  const blank = (): PageArt => ({ w, h, rects: [], lines: [], texts: [{ x: 20, y: 24, text: SAMPLE_TEXT[lang].text, size: 16, rgb: [30, 30, 30] }] });
  const pages = [blank()];
  // Helvetica läuft im Mittel eine halbe Schriftgröße je Zeichen; 78 Zeichen bei 12 pt passen auch mit breiten Buchstaben.
  let y = 38;
  for (const paragraph of text.split('\n')) {
    let line = '';
    const flush = (): void => {
      if (!line) return;
      if (y > h - 15) {
        pages.push(blank());
        y = 38;
      }
      pages.at(-1)!.texts.push({ x: 20, y, text: line, size: 12, rgb: [30, 30, 30] });
      y += 7.5;
      line = '';
    };
    for (const word of paragraph.split(/\s+/)) {
      if (line && line.length + word.length + 1 > 78) flush();
      line = line ? `${line} ${word}` : word;
    }
    flush();
    y += 3;
  }
  return pages;
}
