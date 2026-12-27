import { readFileSync } from 'node:fs';
import { bbox, resample, simplify } from '../../../src/engine/geometry.ts';
import type { GlyphEntry, HandFont, Point, Stroke } from '../../../src/engine/types.ts';
import { loadLegacy } from '../legacy.ts';

/** Zeichenvorrat eines Schreibers: x-Höhe 1, Grundlinie 0, y nach oben. */
export interface Script {
  name: string;
  glyphs: Map<string, { strokes: Stroke[]; advance: number }[]>;
  space: number;
}

let fonts: ReturnType<typeof loadLegacy>['SL_FONTS'] | null = null;

export function fontScript(name: string): Script {
  fonts ??= loadLegacy('fonts.js').SL_FONTS;
  const f = fonts[name]!;
  const strokesOf = (c: string): Stroke[] => (f.glyphs[c]?.strokes ?? []).filter((s) => s.length > 1);
  const xh = bbox(strokesOf('x'))!.maxY;
  const glyphs: Script['glyphs'] = new Map();
  for (const [c, g] of Object.entries(f.glyphs)) {
    const strokes = strokesOf(c).map((s) => s.map(([x, y]): Point => [x / xh, y / xh]));
    if (strokes.length) glyphs.set(c, [{ strokes, advance: g.adv / xh }]);
  }
  return { name, glyphs, space: f.glyphs[' ']!.adv / xh };
}

/** UJIpenchars2 (CC BY 4.0), nur aus dem Scratch-Ordner. Rückgabe je Schreiber und Sitzung. */
export function ujiScripts(file: string): Map<string, Script> {
  const out = new Map<string, Script>();
  let cur: Stroke[] = [];
  let mm = 100;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const w = /^WORD (\S+) (\S+)/.exec(line);
    if (w) {
      const id = w[2]!;
      // UPV zeichnete im Maßstab 1,52 auf.
      mm = id.includes('UPV') ? 152 : 100;
      cur = [];
      let s = out.get(id);
      if (!s) out.set(id, (s = { name: id, glyphs: new Map(), space: 0.8 }));
      s.glyphs.set(w[1]!, [{ strokes: cur, advance: 0 }]);
      continue;
    }
    const p = /POINTS \d+ # (.*)/.exec(line);
    if (!p) continue;
    const v = p[1]!.trim().split(/\s+/).map(Number);
    const s: Stroke = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      const q: Point = [v[i]! / mm / 5.2, (12.7 - v[i + 1]! / mm) / 5.2];
      const l = s.at(-1);
      if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-3) s.push(q);
    }
    if (s.length === 1) s.push([s[0]![0] + 0.03, s[0]![1] - 0.03]);
    if (s.length) cur.push(s);
  }
  for (const s of out.values()) {
    // Lage und Größe folgen den eigenen Kleinbuchstaben, nicht den Hilfslinien des Kästchens.
    const lows = [...'acemnorsuvwxz'].map((c) => bbox(s.glyphs.get(c)?.[0]?.strokes ?? [])).filter((b) => b !== null);
    const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!;
    const base = mid(lows.map((b) => b.minY));
    const xh = mid(lows.map((b) => b.maxY)) - base;
    for (const [g] of s.glyphs.values()) {
      const b = bbox(g!.strokes)!;
      g!.strokes = g!.strokes.map((st) => st.map(([x, y]): Point => [(x - b.minX) / xh + 0.12, (y - base) / xh]));
      g!.advance = (b.maxX - b.minX) / xh + 0.24;
    }
  }
  return out;
}

/** Startvorlagen aus einer oder mehreren Quellen als gewöhnliche Schrift. */
export function toHandFont(scripts: Script[], id = 'start'): HandFont {
  const U = 480;
  const glyphs = new Map<string, GlyphEntry>();
  for (const s of scripts)
    for (const [key, variants] of s.glyphs) {
      const e = glyphs.get(key) ?? { key, variants: [] };
      for (const v of variants)
        e.variants.push({
          id: `${s.name}-${key}-${e.variants.length}`,
          advance: v.advance * U,
          strokes: v.strokes.map((st) => simplify(st.map(([x, y]): Point => [x * U, y * U]), 2)),
          source: 'import',
          position: 'any',
        });
      glyphs.set(key, e);
    }
  return {
    format: 'handschrift-font',
    version: 2,
    id,
    name: id,
    mode: 'basic',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    metrics: { upem: 1000, cap: 700, xHeight: U, ascent: 800, descent: -250 },
    spaceWidth: 300,
    glyphs: [...glyphs.values()],
    style: { measured: false, slantDeg: 0, sizeJitter: 0, baselineJitter: 0, baselineDrift: 0, letterSpacing: 0, spacingJitter: 0, wordSpacing: 1, connect: 0 },
  };
}

/** Gleichmäßig dichte, runde Linie; Knicke über 60° bleiben. */
export function smooth(s: Stroke, step: number): Stroke {
  if (s.length < 3) return resample(s, step);
  const turn = (i: number): number => {
    const a = Math.atan2(s[i]![1] - s[i - 1]![1], s[i]![0] - s[i - 1]![0]);
    const b = Math.atan2(s[i + 1]![1] - s[i]![1], s[i + 1]![0] - s[i]![0]);
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  };
  const hard = s.map((_, i) => i === 0 || i === s.length - 1 || turn(i) > 1.05);
  const out: Stroke = [s[0]!];
  for (let i = 0; i + 1 < s.length; i++) {
    const [b, c] = [s[i]!, s[i + 1]!];
    const a = hard[i] ? b : s[i - 1]!;
    const d = hard[i + 1] ? c : s[i + 2]!;
    for (let k = 1; k <= 5; k++) {
      const t = k / 5;
      const f = (j: 0 | 1): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  return resample(out, step);
}
