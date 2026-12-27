import { EngineError } from '../errors.ts';
import { type ParamValues, resolveParams } from '../params.ts';
import type { Drawing } from '../types.ts';
import { qr, spotify } from './codes.ts';
import { fxplot } from './fxplot.ts';
import { tsp, wave } from './media.ts';
import { model } from './model.ts';
import { maze, spacefill, spiro } from './patterns.ts';
import { paper, pentest } from './sheets.ts';
import { shapes } from './shapes.ts';
import type { Generator, GeneratorEnv } from './types.ts';

export type { Generator, GeneratorEnv, GeneratorInput, InputKind } from './types.ts';

export const GENERATORS: readonly Generator[] = [shapes, qr, spotify, paper, maze, spacefill, spiro, fxplot, wave, tsp, model, pentest];

export function generator(id: string): Generator {
  const g = GENERATORS.find((x) => x.id === id);
  if (!g) throw new EngineError('generator-unknown', { de: `Den Generator „${id}“ gibt es nicht.`, en: `There is no generator “${id}”.` });
  return g;
}

/** Zeichnet mit geprüften Werten. Fehlt eine nötige Datei, ist das Ergebnis leer. */
export function generate(id: string, params: ParamValues, env: GeneratorEnv): Drawing {
  const g = generator(id);
  if (g.needs && env.input?.kind !== g.needs.kind) return { groups: [], w: 0, h: 0 };
  return g.run(resolveParams(g.params, params), { ...env, penWidth: Math.max(0.05, env.penWidth) });
}
