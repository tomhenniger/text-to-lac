import type { Rgba } from '../imaging/raster.ts';
import type { Param, ParamValues } from '../params.ts';
import type { Drawing, Label } from '../types.ts';
import type { Mesh } from './model.ts';

export type InputKind = 'mesh' | 'audio' | 'image' | 'code';
/** Eingelesene Datei eines Generators. */
export type GeneratorInput =
  | { kind: 'mesh'; mesh: Mesh }
  /** Spitzen 0..1, gleichmäßig über die Aufnahme verteilt. */
  | { kind: 'audio'; peaks: Float32Array }
  | { kind: 'image'; image: Rgba }
  | { kind: 'code'; svg: string };

export interface GeneratorEnv {
  penWidth: number;
  input: GeneratorInput | null;
}

export interface Generator {
  id: string;
  label: Label;
  /** Datei, ohne die er nichts zeichnet. */
  needs?: { kind: InputKind; label: Label; accept: string };
  params: readonly Param[];
  run(p: ParamValues, env: GeneratorEnv): Drawing;
}
