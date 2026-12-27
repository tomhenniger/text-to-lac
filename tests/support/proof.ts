import { existsSync } from 'node:fs';
import { loadBuiltinFont } from '../../src/engine/font/builtin.ts';
import { type FontFace, faceOf, makeFace } from '../../src/engine/font/face.ts';
import { completeFace, HELPER_FONTS } from '../../src/engine/font/supplement.ts';
import type { ProofSheet } from '../../src/engine/proof/sheet.ts';
import type { HandFont, Stroke } from '../../src/engine/types.ts';
import { UJI_FILE } from './textprobe/cases.ts';
import { toHandFont, ujiScripts } from './textprobe/scripts.ts';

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
