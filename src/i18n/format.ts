import type { Lang } from '../engine/types.ts';
import { useLang } from './index.ts';

const NB = '\u00a0';
const locale = (lang: Lang): string => (lang === 'de' ? 'de-DE' : 'en-US');
const cache = new Map<string, Intl.NumberFormat>();

function numberFormat(lang: Lang, digits: number): Intl.NumberFormat {
  const key = lang + digits;
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.NumberFormat(locale(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f;
}

/** Zahlen, Maße, Zeit und Datum so, wie man sie in der Sprache schreibt. */
export function formatter(lang: Lang) {
  // -0 aus Rundungen soll nie als „-0,0“ dastehen.
  const number = (n: number, digits = 0): string => numberFormat(lang, digits).format(Math.abs(n) < 0.5 * 10 ** -digits ? 0 : n);
  const about = lang === 'de' ? 'etwa' : 'about';
  const unit = (value: string, u: string): string => (u === '%' && lang === 'en' ? `${value}%` : u === '°' || !u ? value + u : value + NB + u);
  return {
    number,
    unit,
    mm: (n: number, digits = 1): string => unit(number(n, digits), 'mm'),
    /** 0,62 → 62 % */
    percent: (n: number): string => unit(number(n * 100), '%'),
    /** Länge in mm als Meter: 7,2 m */
    meters: (mm: number): string => unit(number(mm / 1000, 1), 'm'),
    /** Gerundete Dauer: 17 s, 7 min, 1 h 5 min */
    duration(seconds: number): string {
      if (seconds < 59.5) return unit(number(seconds), 's');
      const min = Math.round(seconds / 60);
      return min < 60 ? unit(number(min), 'min') : `${unit(number(Math.floor(min / 60)), 'h')} ${unit(number(min % 60), 'min')}`;
    },
    aboutDuration(seconds: number): string {
      return `${about} ${this.duration(seconds)}`;
    },
    /** 4:39 */
    clock: (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`,
    time: (at: Date | number): string => new Intl.DateTimeFormat(locale(lang), { hour: 'numeric', minute: '2-digit' }).format(at),
    /** heute, 14:32 · 19. Dezember · 3. Mai 2025 */
    date(at: Date | number, now = new Date()): string {
      const d = new Date(at);
      if (d.toDateString() === now.toDateString()) return `${lang === 'de' ? 'heute' : 'today'}, ${this.time(d)}`;
      return new Intl.DateTimeFormat(locale(lang), { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) }).format(d);
    },
    /** Liest „146,7“, „146.7 mm“ und „1.234,5“. null, wenn es keine Zahl ist. */
    parse(text: string): number | null {
      let s = text.replace(/[^\d.,+-]/g, '');
      const [point, comma] = [s.lastIndexOf('.'), s.lastIndexOf(',')];
      if (point >= 0 && comma >= 0) s = point > comma ? s.replaceAll(',', '') : s.replaceAll('.', '');
      s = s.replace(',', '.');
      return s && Number.isFinite(Number(s)) ? Number(s) : null;
    },
  };
}
export type Formatter = ReturnType<typeof formatter>;

const both = { de: formatter('de'), en: formatter('en') };
export const formatOf = (lang: Lang): Formatter => both[lang];
export const useFormat = (): Formatter => both[useLang()];
