import { contours } from './contours.ts';
import { flow } from './flow.ts';
import { model } from './model.ts';
import { ridges } from './ridges.ts';
import { truchet } from './truchet.ts';
import type { Generator } from './types.ts';

/** Reihenfolge = Reihenfolge in der Auswahl. */
export const GENERATORS: readonly Generator[] = [model, contours, flow, ridges, truchet];

const byId = new Map(GENERATORS.map((g) => [g.id, g]));
export const generatorById = (id: string): Generator | null => byId.get(id) ?? null;

export { type Category, type GenContext, type Generator, type Preset, runGenerator } from './types.ts';
