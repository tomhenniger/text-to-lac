import { EngineError } from '../engine/errors.ts';

/**
 * Prüft fremde Daten und baut sie Feld für Feld neu auf. Was nicht zum Schema gehört, kommt nie mit,
 * auch keine geerbten Schlüssel wie `__proto__`.
 */
export type Check<T> = (v: unknown, at: string, count: Count) => T;
/** Punkte einer ganzen Datei; verhindert, dass viele erlaubte Teile zusammen den Speicher füllen. */
export interface Count {
  points: number;
}

const MAX_POINTS = 5_000_000;

export class FormatError extends EngineError {
  constructor(at: string, why: string) {
    super('file-invalid', { de: `Die Datei ist beschädigt oder keine Handschrift-Datei (${at}: ${why}).`, en: `The file is damaged or not a Handschrift file (${at}).` });
  }
}

export const check = <T>(c: Check<T>, v: unknown, at = 'Datei'): T => c(v, at, { points: MAX_POINTS });

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Dateien der alten Anwendung. Ihr Umbau (`v1.ts`) wird erst geladen, wenn es eine ist. */
export const isV1Font = (v: unknown): boolean => isRecord(v) && isRecord(v.glyphsVar);
export const isV1Layout = (v: unknown): boolean => isRecord(v) && v.format === 'handschrift-studio';

export const num = (min: number, max: number): Check<number> => (v, at) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new FormatError(at, 'keine Zahl');
  if (v < min || v > max) throw new FormatError(at, 'Zahl außerhalb der Grenzen');
  return v;
};
export const int = (min: number, max: number): Check<number> => (v, at, n) => Math.round(num(min, max)(v, at, n));
export const text = (max: number): Check<string> => (v, at) => {
  if (typeof v !== 'string') throw new FormatError(at, 'kein Text');
  if (v.length > max) throw new FormatError(at, 'Text zu lang');
  return v;
};
export const bool: Check<boolean> = (v, at) => {
  if (typeof v !== 'boolean') throw new FormatError(at, 'weder wahr noch falsch');
  return v;
};
export const oneOf = <const T extends string | number | null>(...values: T[]): Check<T> => (v, at) => {
  if (!values.includes(v as T)) throw new FormatError(at, 'unbekannter Wert');
  return v as T;
};
export const orNull = <T>(c: Check<T>): Check<T | null> => (v, at, n) => (v === null || v === undefined ? null : c(v, at, n));
export const optional = <T>(c: Check<T>, fallback: T): Check<T> => (v, at, n) => (v === undefined ? fallback : c(v, at, n));
export const list = <T>(c: Check<T>, max: number, min = 0): Check<T[]> => (v, at, n) => {
  if (!Array.isArray(v)) throw new FormatError(at, 'keine Liste');
  if (v.length > max || v.length < min) throw new FormatError(at, 'falsche Anzahl');
  return v.map((x, i) => c(x, `${at}[${i}]`, n));
};
export const object = <T extends object>(shape: { [K in keyof T]-?: Check<T[K]> }): Check<T> => (v, at, n) => {
  if (!isRecord(v)) throw new FormatError(at, 'kein Objekt');
  return Object.fromEntries((Object.entries(shape) as [string, Check<unknown>][]).map(([k, c]) => [k, c(Object.hasOwn(v, k) ? v[k] : undefined, `${at}.${k}`, n)])) as T;
};
export const id: Check<string> = (v, at, n) => {
  const s = text(100)(v, at, n);
  if (!s) throw new FormatError(at, 'leer');
  return s;
};
/** Richtungs- und Steuerzeichen täuschen in Dateinamen und Listen etwas anderes vor („gnp.exe“). */
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
export const plainName = (s: string): string => s.replace(HIDDEN, '');
export const name: Check<string> = (v, at, n) => plainName(text(300)(v, at, n));
