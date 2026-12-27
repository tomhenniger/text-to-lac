import { existsSync } from 'node:fs';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { type FontFace, faceOf, makeFace } from '../../src/engine/font/face.ts';
import { completeFace, HELPER_FONTS } from '../../src/engine/font/supplement.ts';
import { resample } from '../../src/engine/geometry.ts';
import type { ProofPlan, ProofSheet } from '../../src/engine/proof/sheet.ts';
import { hashString, rngAt } from '../../src/engine/rng.ts';
import { newTextLayer } from '../../src/engine/text/defaults.ts';
import { layoutText } from '../../src/engine/text/layout.ts';
import type { HandFont, Point, Stroke } from '../../src/engine/types.ts';
import type { Rgba } from '../../src/engine/imaging/raster.ts';
import { type Camera, type Ink, photograph, SCANNER } from './synth.ts';
import { UJI_FILE } from './textprobe/cases.ts';
import { type Script, toHandFont, ujiScripts } from './textprobe/scripts.ts';
import { HAND, writePage, writer } from './textprobe/writer.ts';

const helpers = Promise.all(HELPER_FONTS.map((id) => loadBuiltinFont(id)!));
export const complete = async (font: HandFont, without?: string): Promise<FontFace> => completeFace(faceOf(font), (await helpers).filter((f) => f.id !== without));

/** Eine eingebaute Schrift als eigene, wahlweise nur mit dem Minimum und verzerrt. */
export async function ownFont(id: string, { minimum = false, sx = 1, sy = 1, slant = 0 } = {}): Promise<HandFont> {
  const f = (await loadBuiltinFont(id))!;
  return {
    format: 'handschrift-font',
    version: 2,
    id: `own-${id}`,
    name: 'Meine Handschrift',
    mode: 'basic',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    metrics: f.metrics,
    spaceWidth: f.spaceWidth * sx,
    style: f.style,
    glyphs: [...f.glyphs]
      .filter(([k]) => k !== ' ' && (!minimum || /^[a-zß.,!?]$/u.test(k)))
      .map(([key, variants]) => ({ key, variants: variants.map((g) => ({ ...g, advance: g.advance * sx, strokes: g.strokes.map((s) => s.map(([x, y]) => [x * sx + y * sy * slant, y * sy] as [number, number])) })) })),
  };
}

export const hasUji = existsSync(UJI_FILE);
/** Echte Zeichen eines Schreibers (UJIpenchars2), nur das Minimum. */
export function ujiMinimum(name: string): HandFont {
  const s = ujiScripts(UJI_FILE).get(name)!;
  return toHandFont([{ ...s, glyphs: new Map([...s.glyphs].filter(([k]) => /^[a-z.,!?]$/.test(k))) }], name);
}

export const renamed = (f: FontFace, name: string): FontFace => makeFace({ ...f, name: { de: name, en: name } });

export const proofStrokes = (s: ProofSheet): Stroke[] => s.doc.layers.flatMap((l) => (l.type === 'path' ? l.paths.flatMap((p) => (p.kind === 'line' ? [p.points] : [])) : []));

export function proofSvg(s: ProofSheet, extra: { strokes: readonly Stroke[]; color: string }[] = []): string {
  const path = (list: readonly Stroke[], color: string): string =>
    `<path fill="none" stroke="${color}" stroke-width="${s.plan.penWidth}" stroke-linecap="round" stroke-linejoin="round" d="${list.map((q) => `M${q.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L')}`).join('')}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s.plan.w} ${s.plan.h}" width="${s.plan.w}mm" height="${s.plan.h}mm"><rect width="100%" height="100%" fill="#fcfcf9"/>${path(proofStrokes(s), '#1d2226')}${extra.map((e) => path(e.strokes, e.color)).join('')}</svg>`;
}

export interface Truth {
  /** Faktoren gegenüber der Schrift auf dem Blatt; Abstand in Font-Einheiten dazu, Steigung in mm auf 1 m. */
  tall: number;
  wide: number;
  slantDeg: number;
  spacing: number;
  words: number;
  rise: number;
  /** Anteil der natürlichen Schwankung. */
  live: number;
}
export const SAME: Truth = { tall: 1, wide: 1, slantDeg: 0, spacing: 0, words: 1, rise: 0, live: 1 };

/** Schreibt Zeilen mit einer Schrift von Hand auf die Strichellinien; `texts` ersetzt die Sätze des Blatts. */
export function handLines(plan: ProofPlan, face: FontFace, truth: Partial<Truth> = {}, seed = 1, texts: readonly string[] = plan.lines.map((l) => l.text)): Stroke[][] {
  const t = { ...SAME, ...truth };
  const glyphs = new Map([...face.glyphs].map(([k, v]) => [k, v.map((g) => ({ ...g, advance: g.advance * t.wide, strokes: g.strokes.map((s) => s.map(([x, y]): Point => [x * t.wide, y])) }))]));
  const hand: FontFace = { ...face, glyphs, spaceWidth: face.spaceWidth * t.wide };
  return plan.lines.map((l, i) => {
    const size = plan.size * t.tall;
    const layer = newTextLayer(texts[i] ?? '', hand, { size, seed: seed * 100 + i, slant: face.style.slantDeg + t.slantDeg, letterSpacing: (face.style.letterSpacing + t.spacing) / face.metrics.cap, wordSpacing: face.style.wordSpacing * t.words });
    for (const k of Object.keys(layer.variation) as (keyof typeof layer.variation)[]) layer.variation[k] *= t.live;
    return layoutText(layer, hand).strokes.map((s) => s.map(([x, y]): Point => [l.x0 + 1 + x, l.baseline + y - size - (x * t.rise) / 1000]));
  });
}

/** Wie `handLines`, aber verbunden geschrieben: 8 von 10 Buchstabenpaaren ohne Absetzen, Punkte und Querstriche erst am Wortende. */
export function joinedLines(plan: ProofPlan, face: FontFace, truth: Partial<Truth> = {}, seed = 1, texts: readonly string[] = plan.lines.map((l) => l.text), habit = 0.4): Stroke[][] {
  const t = { ...SAME, ...truth };
  const xh = face.metrics.xHeight;
  const lean = Math.tan((face.style.slantDeg * Math.PI) / 180) + Math.tan((t.slantDeg * Math.PI) / 180);
  const glyphs = new Map([...face.glyphs].map(([k, v]) => [k, v.map((g) => ({ advance: (g.advance * t.wide + face.style.letterSpacing + t.spacing) / xh, strokes: g.strokes.map((s) => s.map(([x, y]): Point => [(x * t.wide + y * lean) / xh, y / xh])) }))]));
  const gap = (face.spaceWidth * t.wide * face.style.wordSpacing * t.words + face.style.letterSpacing + t.spacing) / xh;
  const script: Script = { name: face.id, glyphs, space: (gap - 0.55) / 0.6 };
  const xHeightMm = (plan.size * t.tall * xh) / face.metrics.cap;
  return plan.lines.map((l, i) => {
    if (!texts[i]) return [];
    const page = writePage(texts[i], script, { ...HAND, connect: 0.8, habit, jitter: 0.7 * t.live, trouble: 0, xHeightMm }, seed * 100 + i, { widthMm: 1e4 });
    return page.strokes.map((s) => s.points.map(([x, y]): Point => [l.x0 + x - 14, l.baseline + y - 20 - (x * t.rise) / 1000]));
  });
}

/** Dieselbe Schrift aus der Hand eines anderen Tages: jede Form leicht anders, `habit` gibt feste Eigenheiten dazu. */
export function varied(face: FontFace, habit: number, jitter: number, seed: number): FontFace {
  const xh = face.metrics.xHeight;
  const glyphs = new Map(
    [...face.glyphs].map(([k, v]) => {
      const draw = writer({ name: 'x', glyphs: new Map([[k, v.map((g) => ({ advance: g.advance / xh, strokes: g.strokes.map((s) => s.map(([x, y]): Point => [x / xh, y / xh])) }))]]), space: 1 } as unknown as Script, { ...HAND, habit, jitter }, seed);
      const r = rngAt(seed, hashString(k));
      return [k, Array.from({ length: 6 }, (_, i) => {
        const d = draw(k, r);
        return d ? { ...v[i % v.length]!, advance: d.advance * xh, strokes: d.strokes.map((s) => s.map(([x, y]): Point => [x * xh, y * xh])) } : v[0]!;
      })];
    }),
  );
  return { ...face, glyphs };
}

export const PROOF_PHONE: Camera = { ...SCANNER, pxPerMm: 10.5, rotation: 1.8, tiltX: 0.06, tiltY: 0.09, bend: 1, blurPx: 0.9, noise: 3.5, light: [1, 0.86, 0.72, 0.86], paper: [236, 232, 222], table: [96, 74, 58] };
/** Foto des gezeichneten Blatts samt eigener Zeilen; lange Striche brauchen Zwischenpunkte, sonst folgen sie der Wölbung nicht. */
export function proofPhoto(s: ProofSheet, written: readonly (readonly Stroke[])[], cam: Partial<Camera> = {}, seed = 3, ink: Ink = { rgb: [28, 36, 96], width: 0.45 }): Rgba {
  const pen = s.doc.layers[0]!.pen;
  const rgb = [1, 3, 5].map((i) => parseInt(pen.color.slice(i, i + 2), 16)) as [number, number, number];
  return photograph({ w: s.plan.w, h: s.plan.h, rects: [], lines: [], texts: [] }, [{ strokes: proofStrokes(s).map((q) => resample(q, 1)), ink: { rgb, width: pen.width } }, { strokes: written.flat() as Stroke[], ink }], { ...PROOF_PHONE, ...cam }, seed);
}
