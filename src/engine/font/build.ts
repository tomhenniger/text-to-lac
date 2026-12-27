import { bbox, dist, mapStrokes, resample, strokeLength } from '../geometry.ts';
import { smoothCurves, flattenCubics } from '../centerline/bezier.ts';
import type { ScannedPage } from '../scan/index.ts';
import { type Extent, slotList } from '../template/charset.ts';
import { charsOf, haveKey, UNITS_PER_MM } from '../template/sheet.ts';
import type { Glyph, GlyphPosition, HandFont, Lang, Point, Stroke } from '../types.ts';
import { DEFAULT_STYLE, LSB, RSB, V1_METRICS } from './face.ts';
import { measureStyle, type StyleSample } from './style.ts';

export const newFont = (id: string, name: string, mode: HandFont['mode'], now: string): HandFont => ({
  format: 'handschrift-font',
  version: 2,
  id,
  name,
  mode,
  createdAt: now,
  updatedAt: now,
  metrics: { ...V1_METRICS },
  spaceWidth: 280,
  glyphs: [],
  style: { ...DEFAULT_STYLE },
});

const round = (v: number): number => Math.round(v * 10) / 10;

/** Freie Fläche links und rechts der Tinte wie in v1. */
export const autoAdvance = (strokes: readonly Stroke[]): number => {
  const b = bbox(strokes);
  return b ? Math.round(b.maxX) + RSB : 350;
};

export interface Captured {
  /** Striche in beliebiger Einheit, y nach unten. */
  strokes: Stroke[];
  /** y der Grundlinie und Versalhöhe in derselben Einheit. */
  baseline: number;
  cap: number;
  /** 0 = Punkte unverändert, 1 = Zittern der Hand oder Maus deutlich glätten. */
  smoothing?: number;
}

/** Macht aus gezeichneten Strichen (Bildschirm) eine Glyphe. null, wenn nichts Brauchbares da ist. */
export function captureGlyph(c: Captured, id: string, position: GlyphPosition = 'any'): Glyph | null {
  const k = V1_METRICS.cap / c.cap;
  const strokes = c.strokes
    .map((s) => s.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])).map(([x, y]): Point => [x * k, (c.baseline - y) * k]))
    .filter((s) => s.length > 0)
    .map((s) => (strokeLength(s) < 12 ? dot(s) : tidy(s, c.smoothing ?? 0.4)));
  const b = bbox(strokes);
  if (!b) return null;
  const moved = mapStrokes(strokes, ([x, y]) => [round(x - b.minX + LSB), round(y)]);
  return { id, advance: autoAdvance(moved), strokes: moved, source: 'screen', position };
}

/** Ein getippter Punkt wird ein kurzer Strich, sonst setzt der Stift nicht ab. */
function dot(s: Stroke): Stroke {
  const [x, y] = s[0]!;
  return [[x - 4, y], [x + 4, y]];
}

function tidy(s: Stroke, amount: number): Stroke {
  if (amount <= 0) return s;
  const pts = resample(s, 6);
  return flattenCubics(smoothCurves(pts, { tolerance: 1 + amount * 6, cornerReach: 30 }), 0.8);
}

/** Setzt oder ergänzt eine Form. Gleiche `id` ersetzt, sonst kommt sie dazu. */
export function putGlyph(font: HandFont, key: string, glyph: Glyph, now: string): HandFont {
  const k = key.normalize('NFC');
  const known = font.glyphs.some((g) => g.key === k);
  const glyphs = known
    ? font.glyphs.map((g) => (g.key === k ? { key: k, variants: g.variants.some((v) => v.id === glyph.id) ? g.variants.map((v) => (v.id === glyph.id ? glyph : v)) : [...g.variants, glyph] } : g))
    : [...font.glyphs, { key: k, variants: [glyph] }];
  return { ...font, updatedAt: now, glyphs };
}

export function dropGlyph(font: HandFont, key: string, id: string, now: string): HandFont {
  return { ...font, updatedAt: now, glyphs: font.glyphs.map((g) => (g.key === key ? { ...g, variants: g.variants.filter((v) => v.id !== id) } : g)).filter((g) => g.variants.length) };
}

export interface ScanMerge {
  font: HandFont;
  added: number;
  /** Kästchen, die leer geblieben sind. */
  empty: string[];
}

/** Übernimmt eingelesene Seiten. Dieselbe Seite noch einmal ersetzt ihre Formen, statt sie zu verdoppeln. */
export function mergeScan(font: HandFont, pages: readonly ScannedPage[], now: string): ScanMerge {
  let out = font;
  let added = 0;
  const empty: string[] = [];
  for (const page of pages)
    for (const c of page.cells) {
      if (c.cell.kind === 'sentence') continue;
      if (!c.glyph) empty.push(c.cell.key);
      else {
        out = putGlyph(out, c.cell.key, { ...c.glyph, id: `paper:${c.glyph.id}` }, now);
        added++;
      }
    }
  const samples = pages.flatMap((p) =>
    p.cells.flatMap((c): StyleSample[] => (c.cell.kind === 'sentence' && c.strokes.length ? [{ text: c.cell.key, strokes: mapStrokes(c.strokes, ([x, y]) => [x * UNITS_PER_MM, (c.cell.baseY - y) * UNITS_PER_MM]) }] : [])),
  );
  return { font: samples.length ? applyStyle(out, samples, now) : out, added, empty };
}

/** Misst das Stilprofil neu; ohne verwertbare Sätze bleibt das alte. */
export function applyStyle(font: HandFont, samples: readonly StyleSample[], now: string): HandFont {
  const style = measureStyle(samples, font);
  return style ? { ...font, style, updatedAt: now } : font;
}

/** Wie viele Formen je Schlüssel schon da sind, für `createSheets({ have })`. */
export function coverage(font: HandFont): Map<string, number> {
  const out = new Map<string, number>();
  for (const g of font.glyphs)
    for (const v of g.variants) {
      const k = haveKey(g.key, v.position);
      out.set(k, (out.get(k) ?? 0) + 1);
    }
  return out;
}

export interface CaptureTask {
  key: string;
  variant: number;
  position: GlyphPosition;
  kind: 'glyph' | 'sentence';
}

/** Was für den gewählten Umfang noch fehlt, in der Reihenfolge der Vorlage. Trägt auch den Bildschirm-Weg. */
export function openTasks(font: HandFont, extent: Extent, lang: Lang, positions: boolean): CaptureTask[] {
  const have = coverage(font);
  return slotList(extent, lang).filter((s) => (s.kind === 'sentence' ? !font.style.measured : (s.position === 'any' || positions) && s.variant >= (have.get(haveKey(s.key, s.position)) ?? 0)));
}

/** „Nur was ich brauche“: die Zeichen eines Texts, von denen es noch keine eigene Form gibt. */
export function textTasks(font: HandFont, text: string): CaptureTask[] {
  const own = new Set(font.glyphs.filter((g) => g.variants.length).map((g) => g.key));
  return charsOf(text).filter((key) => !own.has(key)).map((key) => ({ key, variant: 0, position: 'any', kind: 'glyph' }));
}

/** Formen, deren Enden sich fast berühren, gelten beim Zeichnen als ein Strich; für Editor und Radierer. */
export function joinTouching(strokes: readonly Stroke[], gap: number): Stroke[] {
  const out = strokes.map((s) => s.slice());
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) {
      const [a, b] = [out[i]!, out[j]!];
      const ends: [Point, Point, () => Stroke][] = [
        [a[a.length - 1]!, b[0]!, () => [...a, ...b]],
        [a[a.length - 1]!, b[b.length - 1]!, () => [...a, ...b.slice().reverse()]],
        [a[0]!, b[b.length - 1]!, () => [...b, ...a]],
        [a[0]!, b[0]!, () => [...a.slice().reverse(), ...b]],
      ];
      const hit = ends.find(([p, q]) => dist(p, q) <= gap);
      if (!hit) continue;
      out[i] = hit[2]();
      out.splice(j, 1);
      j = i;
    }
  return out;
}
