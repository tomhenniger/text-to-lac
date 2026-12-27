/// <reference path="./opentype.d.ts" />
import { EngineError } from '../errors.ts';
import type { Glyph, Point, Stroke } from '../types.ts';
import { type Cubic, flattenCubics } from '../centerline/bezier.ts';
import { DEFAULT_STYLE, type FontFace, makeFace } from './face.ts';

export const MAX_FONT_BYTES = 12e6;
/** Mehr Zeichen braucht kein Text hier; ostasiatische Schriften bringen Zehntausende mit. */
const MAX_GLYPHS = 1200;

/** Liest TTF oder OTF. Der Stift fährt nur die Umrisse nach. */
export async function loadOutlineFont(bytes: ArrayBuffer, id: string, fileName: string): Promise<FontFace> {
  const bad = (cause?: unknown): EngineError => {
    const e = new EngineError('font-unreadable', { de: 'Diese Schriftdatei lässt sich nicht lesen. Es gehen TTF und OTF.', en: 'This font file cannot be read. TTF and OTF work.' });
    if (cause) e.cause = cause;
    return e;
  };
  if (bytes.byteLength > MAX_FONT_BYTES) throw new EngineError('font-too-large', { de: 'Die Schriftdatei ist größer als 12 MB.', en: 'The font file is larger than 12 MB.' });
  const { parse } = await import('opentype.js');
  try {
    const font = parse(bytes);
    const capGlyph = font.charToGlyph('H').getBoundingBox();
    const cap = capGlyph.y2 > 0 ? capGlyph.y2 : font.unitsPerEm * 0.7;
    const k = 700 / cap;
    // In beschädigten Dateien fehlen ganze Tabellen, opentype.js liefert dann `undefined`.
    if (!Number.isFinite(k)) throw bad();
    const xBox = font.charToGlyph('x').getBoundingBox();
    const glyphs = new Map<string, Glyph[]>();
    for (const code of Object.keys(font.tables.cmap?.glyphIndexMap ?? {}).map(Number).sort((a, b) => a - b)) {
      if (glyphs.size >= MAX_GLYPHS) break;
      if (code < 32 || code > 0x2fff) continue;
      const ch = String.fromCodePoint(code);
      const g = font.charToGlyph(ch);
      const strokes = outline(g.getPath(0, 0, font.unitsPerEm).commands, k);
      const advance = Math.round((g.advanceWidth ?? font.unitsPerEm / 2) * k);
      if (!Number.isFinite(advance) || strokes.some((s) => s.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1])))) continue;
      glyphs.set(ch, [{ id: `${ch}#0`, advance, strokes, source: 'import', position: 'any' }]);
    }
    if (!glyphs.size) throw bad();
    const name = fileName.replace(/\.[^.]+$/, '').slice(0, 80);
    return makeFace({
      id,
      name: { de: name, en: name },
      kind: 'outline',
      metrics: { upem: 1000, cap: 700, xHeight: Math.round((xBox.y2 > 0 ? xBox.y2 : cap * 0.7) * k), ascent: Math.round((font.ascender || font.unitsPerEm * 0.8) * k), descent: Math.round((font.descender || -font.unitsPerEm * 0.2) * k) },
      spaceWidth: glyphs.get(' ')?.[0]?.advance ?? 350,
      glyphs,
      style: { ...DEFAULT_STYLE, sizeJitter: 0, baselineJitter: 0, baselineDrift: 0, spacingJitter: 0 },
    });
  } catch (e) {
    throw e instanceof EngineError ? e : bad(e);
  }
}

interface Command {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

function outline(commands: readonly Command[], k: number): Stroke[] {
  const out: Stroke[] = [];
  let cur: Stroke = [];
  const p = (x = 0, y = 0): Point => [x * k, -y * k];
  const close = (): void => {
    if (cur.length > 1) {
      const [a, b] = [cur[0]!, cur[cur.length - 1]!];
      if (a[0] !== b[0] || a[1] !== b[1]) cur.push([a[0], a[1]]);
      out.push(cur.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]));
    }
    cur = [];
  };
  const curve = (c: Cubic): void => {
    cur.push(...flattenCubics([c], 2).slice(1));
  };
  for (const c of commands) {
    const at = cur[cur.length - 1] ?? [0, 0];
    if (c.type === 'M') {
      close();
      cur = [p(c.x, c.y)];
    } else if (c.type === 'L') cur.push(p(c.x, c.y));
    else if (c.type === 'C') curve([at, p(c.x1, c.y1), p(c.x2, c.y2), p(c.x, c.y)]);
    else if (c.type === 'Q') {
      const q = p(c.x1, c.y1);
      const e = p(c.x, c.y);
      curve([at, [at[0] + ((q[0] - at[0]) * 2) / 3, at[1] + ((q[1] - at[1]) * 2) / 3], [e[0] + ((q[0] - e[0]) * 2) / 3, e[1] + ((q[1] - e[1]) * 2) / 3], e]);
    } else if (c.type === 'Z') close();
  }
  close();
  return out;
}
