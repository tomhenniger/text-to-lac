import { clamp } from './geometry.ts';
import type { Label } from './types.ts';

export type ParamValue = number | string | boolean;
export type ParamValues = Readonly<Record<string, ParamValue>>;

interface ParamBase {
  key: string;
  label: Label;
  hint?: Label;
  /** Nur zeigen, wenn ein anderer Parameter einen dieser Werte hat. */
  visibleIf?: { key: string; in: readonly ParamValue[] };
  /** Nicht zeigen, solange ein anderer Parameter einen dieser Werte hat. */
  hiddenIf?: { key: string; in: readonly ParamValue[] };
  /** Kennung des Eingabefelds in v1, für die Übernahme alter Projekte. */
  v1?: string;
}
export interface NumberParam extends ParamBase {
  kind: 'number';
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
}
export interface SelectParam extends ParamBase {
  kind: 'select';
  options: readonly { value: string; label: Label }[];
  default: string;
}
export interface BoolParam extends ParamBase {
  kind: 'bool';
  default: boolean;
  /** Wert für Projekte, die den Schalter noch nicht kannten; sonst sähen sie nach dem Öffnen anders aus. */
  before?: boolean;
}
export interface TextParam extends ParamBase {
  kind: 'text';
  default: string;
  maxLength: number;
  multiline?: boolean;
  placeholder?: string;
}
export type Param = NumberParam | SelectParam | BoolParam | TextParam;

export const defaults = (params: readonly Param[]): ParamValues => Object.fromEntries(params.map((p) => [p.key, p.default]));

/** Füllt Vorgaben auf und zwingt jeden Wert in seine Grenzen. Unbekannte Schlüssel fallen weg. */
export function resolveParams(params: readonly Param[], raw: Readonly<Record<string, unknown>>): ParamValues {
  return Object.fromEntries(params.map((p) => [p.key, coerce(p, Object.hasOwn(raw, p.key) ? raw[p.key] : undefined)]));
}

function coerce(p: Param, v: unknown): ParamValue {
  switch (p.kind) {
    case 'number': {
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
      return Number.isFinite(n) ? clamp(n, p.min, p.max) : p.default;
    }
    case 'select':
      return p.options.some((o) => o.value === v) ? (v as string) : p.default;
    case 'bool':
      return typeof v === 'boolean' ? v : (p.before ?? p.default);
    case 'text':
      return typeof v === 'string' ? v.slice(0, p.maxLength) : p.default;
  }
}

export const isVisible = (p: Param, values: ParamValues): boolean =>
  (!p.visibleIf || p.visibleIf.in.includes(values[p.visibleIf.key]!)) && !p.hiddenIf?.in.includes(values[p.hiddenIf.key]!);

/** Typisierter Zugriff auf aufgelöste Werte. */
export const num = (v: ParamValues, key: string): number => v[key] as number;
export const str = (v: ParamValues, key: string): string => v[key] as string;
export const flag = (v: ParamValues, key: string): boolean => v[key] as boolean;

const L = (de: string, en: string): Label => ({ de, en });
export { L as label };

type Extra = Partial<Pick<ParamBase, 'hint' | 'visibleIf' | 'hiddenIf' | 'v1'>>;
export const number = (key: string, l: Label, min: number, max: number, step: number, def: number, unit = '', extra: Extra = {}): NumberParam => ({
  kind: 'number',
  key,
  label: l,
  min,
  max,
  step,
  default: def,
  ...(unit && { unit }),
  ...extra,
});
export const select = (key: string, l: Label, options: readonly [string, string, string][], def: string, extra: Extra = {}): SelectParam => ({
  kind: 'select',
  key,
  label: l,
  options: options.map(([value, de, en]) => ({ value, label: L(de, en) })),
  default: def,
  ...extra,
});
export const bool = (key: string, l: Label, def: boolean, extra: Extra & Pick<BoolParam, 'before'> = {}): BoolParam => ({ kind: 'bool', key, label: l, default: def, ...extra });
export const text = (key: string, l: Label, def: string, extra: Extra & Partial<Pick<TextParam, 'multiline' | 'placeholder' | 'maxLength'>> = {}): TextParam => ({
  kind: 'text',
  key,
  label: l,
  default: def,
  maxLength: 500,
  ...extra,
});
