import type { Rgba } from '../imaging/raster.ts';
import type { Job } from '../job.ts';
import type { Lettering } from '../lettering.ts';
import type { Mesh } from '../model3d/mesh.ts';
import type { Param, ParamValues } from '../params.ts';
import type { Drawing, Label } from '../types.ts';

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
  /** Breite des Stifts für die Maße, wenn sie einen eigenen haben. */
  dimPenWidth?: number | null;
  input: GeneratorInput | null;
  /** Beschriftungen, Vorgabe: schlichte Ein-Linien-Schrift. */
  lettering?: Lettering;
  /** `preview` darf vereinfachen, etwa während ein Modell gedreht wird. */
  quality?: 'preview' | 'full';
  /** Fläche in mm für Zeichnungen, die das ganze Papier füllen. */
  room?: { w: number; h: number } | null;
}

export type Category = 'code' | 'paper' | 'pattern' | 'nature' | 'picture' | 'model';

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
  /** Datei, ohne die er nichts zeichnet. */
  needs?: { kind: InputKind; label: Label; accept: string };
  params: readonly Param[];
  /** Zwei bis vier fertige Einstellungen, die gut aussehen. */
  presets: readonly Preset[];
  /** Übersetzt gespeicherte Werte früherer Fassungen. */
  upgrade?(raw: ParamValues): ParamValues;
  /** Reine Funktion: Werte sind aufgelöst und liegen in ihren Grenzen. Lange Rechnungen laufen als Job. */
  run(p: ParamValues, env: Required<GeneratorEnv>): Drawing | Job<Drawing>;
}
