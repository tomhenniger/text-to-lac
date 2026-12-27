import { EngineError } from '../errors.ts';
import { clipStroke } from '../geometry.ts';
import type { Field } from '../imaging/raster.ts';
import type { Job } from '../job.ts';
import type { Lettering } from '../lettering.ts';
import type { Mesh } from '../model3d/mesh.ts';
import { type Param, type ParamValues, resolveParams } from '../params.ts';
import type { Drawing, Label, Lang, Stroke } from '../types.ts';

export type Category = 'code' | 'paper' | 'pattern' | 'nature' | 'picture' | 'model';

export interface GenContext {
  /** Stiftbreite in mm. */
  pen: number;
  lang: Lang;
  lettering: Lettering;
  /** `preview` darf vereinfachen, etwa während ein Modell gedreht wird. */
  quality: 'preview' | 'full';
  model?: Mesh;
  /** Helligkeit 0 (schwarz) bis 1 (weiß). */
  photo?: Field;
}

export interface Preset {
  id: string;
  label: Label;
  values: ParamValues;
}

export interface Generator {
  id: string;
  label: Label;
  hint: Label;
  category: Category;
  params: readonly Param[];
  presets: readonly Preset[];
  /** Diese Datei muss vorliegen, bevor etwas gezeichnet werden kann. */
  needs?: 'model' | 'photo';
  /** Reine Funktion: Werte sind aufgelöst und liegen in ihren Grenzen. */
  draw(v: ParamValues, c: GenContext): Drawing | Job<Drawing>;
}

export const drawing = (strokes: Stroke[], w: number, h: number): Drawing => ({ groups: [{ name: '', color: null, strokes }], w, h });

/** Alles außerhalb des Rahmens abschneiden. */
export const clipToFrame = (strokes: readonly Stroke[], w: number, h: number, margin = 0): Stroke[] =>
  strokes.flatMap((s) => clipStroke(s, { minX: margin, minY: margin, maxX: w - margin, maxY: h - margin }));

export const missing = (what: 'model' | 'photo'): EngineError =>
  what === 'model'
    ? new EngineError('needs-model', { de: 'Lade zuerst ein 3D-Modell (STL, OBJ oder 3MF).', en: 'Load a 3D model first (STL, OBJ or 3MF).' })
    : new EngineError('needs-photo', { de: 'Lade zuerst ein Foto.', en: 'Load a photo first.' });

const MAX_POINTS = 3_000_000;

/** Einziger Einstieg: Werte prüfen, zeichnen, Ergebnis prüfen. */
export function* runGenerator(g: Generator, raw: Readonly<Record<string, unknown>>, c: GenContext): Job<Drawing> {
  if (g.needs && !c[g.needs]) throw missing(g.needs);
  const made = g.draw(resolveParams(g.params, raw), c);
  const d = 'groups' in made ? made : yield* made;
  let points = 0;
  const groups = d.groups.map((q) => ({
    ...q,
    strokes: q.strokes.filter((s) => {
      points += s.length;
      return s.length > 1 && s.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    }),
  }));
  if (points > MAX_POINTS)
    throw new EngineError('too-dense', { de: 'Das werden zu viele Linien. Nimm einen größeren Abstand.', en: 'That makes too many lines. Use a wider spacing.' });
  return { ...d, groups };
}
