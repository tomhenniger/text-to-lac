import { EngineError } from '../errors.ts';
import { type Job, runSync } from '../job.ts';
import { plainLettering } from '../lettering.ts';
import { defaults, type ParamValues, resolveParams } from '../params.ts';
import type { Drawing, Lang } from '../types.ts';
import { qr, spotify } from './codes.ts';
import { contours } from './contours.ts';
import { flow } from './flow.ts';
import { fxplot } from './fxplot.ts';
import { harmonograph } from './harmonograph.ts';
import { letter } from './letter.ts';
import { mandala } from './mandala.ts';
import { tsp, wave } from './media.ts';
import { model } from './model.ts';
import { maze, spacefill, spiro } from './patterns.ts';
import { plant } from './plant.ts';
import { ridges } from './ridges.ts';
import { shapes } from './shapes.ts';
import { paper, pentest } from './sheets.ts';
import { truchet } from './truchet.ts';
import type { Generator, GeneratorEnv } from './types.ts';
import { voronoi } from './voronoi.ts';

export type { Category, Generator, GeneratorEnv, GeneratorInput, InputKind, Preset } from './types.ts';

/** Reihenfolge = Reihenfolge in der Auswahl. */
export const GENERATORS: readonly Generator[] = [
  shapes, qr, spotify, letter, paper, model,
  contours, plant, flow, ridges, truchet, voronoi, mandala, harmonograph, spiro, spacefill, maze,
  fxplot, wave, tsp, pentest,
];

export function generator(id: string): Generator {
  const g = GENERATORS.find((x) => x.id === id);
  if (!g) throw new EngineError('generator-unknown', { de: `Den Generator „${id}“ gibt es nicht.`, en: `There is no generator “${id}”.` });
  return g;
}

/** Werte einer neuen Zeichnung: Vorgaben, Voreinstellung, Sprache fester Wörter, darüber `over`. */
export const startValues = (g: Generator, lang: Lang, over: ParamValues = {}, preset = g.presets[0]): ParamValues => ({ ...defaults(g.params), ...preset?.values, ...(g.params.some((p) => p.key === 'lang') && { lang }), ...over });

const MAX_POINTS = 3_000_000;

/** Zeichnet mit geprüften Werten, mit Fortschritt und abbrechbar. Fehlt eine nötige Datei, ist das Ergebnis leer. */
export function* generateJob(id: string, params: ParamValues, env: GeneratorEnv): Job<Drawing> {
  const g = generator(id);
  if (g.needs && env.input?.kind !== g.needs.kind) return { groups: [], w: 0, h: 0 };
  const values = resolveParams(g.params, g.upgrade?.(params) ?? params);
  const made = g.run(values, { lettering: plainLettering, quality: 'full', room: null, dimPenWidth: null, ...env, penWidth: Math.max(0.05, env.penWidth) });
  const d = 'groups' in made ? made : yield* made;
  if (d.groups.reduce((n, q) => n + q.strokes.reduce((m, s) => m + s.length, 0), 0) > MAX_POINTS)
    throw new EngineError('too-dense', { de: 'Das werden zu viele Linien. Nimm einen größeren Abstand.', en: 'That makes too many lines. Use a wider spacing.' });
  return d;
}

/** Dasselbe am Stück, für kleine Zeichnungen und Tests. */
export const generate = (id: string, params: ParamValues, env: GeneratorEnv, onProgress?: (fraction: number) => void): Drawing => runSync(generateJob(id, params, env), onProgress);
