import type { GlyphPosition, Lang } from '../types.ts';

/** Ein Kästchen der Vorlage. Die Reihenfolge der Listen steckt in gedruckten Seitenkennungen: nur anhängen, nie umsortieren. */
export interface Slot {
  key: string;
  variant: number;
  position: GlyphPosition;
  kind: 'glyph' | 'sentence';
}
export type Extent = 'basic' | 'detailed';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const GERMAN_LOWER = 'äöüß';
const GERMAN_UPPER = 'ÄÖÜ';
const PUNCTUATION = '.,;:!?-\'()"@€&+=/%';
/** Kommt so oft vor, dass eine einzelne Form sofort auffällt. Füllt Einfach auf genau 14 Reihen zu 8. */
const FREQUENT = 'abcdefghiklmnoprstuvwzäüß';
const EXTENDED = 'éèêáàâçñæøåÉÈÀÇÑÆØÅ–„“‚‘’…*#§°$£_[]<>|~×÷';

/** Die Zeichen, die eine einfache Schrift abdeckt. */
export const BASIC_CHARS = LOWER + UPPER + DIGITS + GERMAN_LOWER + GERMAN_UPPER + PUNCTUATION;

export const JOINS: Record<Lang, string[]> = {
  de: ['ch', 'sch', 'ck', 'ei', 'ie', 'en', 'er', 'st', 'tt', 'll', 'ff', 'ss', 'nn', 'mm', 'te', 'ge', 'be', 'un', 'in', 'an', 'au', 'eu', 'ng', 'sp', 'tz', 'pf', 'qu'],
  en: ['th', 'he', 'in', 'er', 'an', 're', 'on', 'at', 'en', 'nd', 'ing', 'st', 'ou', 'ea', 'll', 'tt', 'ff', 'ss', 'ee', 'oo', 'ch', 'sh', 'wh', 'ck', 'gh', 'ow', 'qu'],
};
export const WORDS: Record<Lang, string[]> = {
  de: ['und', 'der', 'die', 'das', 'ist', 'nicht', 'ich', 'ein', 'mit', 'für', 'auf', 'von', 'den', 'dem', 'wir', 'dir'],
  en: ['the', 'and', 'for', 'you', 'that', 'with', 'have', 'are', 'not', 'this', 'but', 'from', 'your', 'all', 'was', 'we'],
};
export const SENTENCES: Record<Lang, readonly string[]> = {
  de: ['Der Hund schläft heute im Garten.', 'Morgen fahren wir mit dem Zug.', 'Ich schreibe dir bald einen Brief.'],
  en: ['The dog sleeps in the garden now.', 'We take the early train tomorrow.', 'I will write you a letter soon.'],
};

const each = (chars: string | string[], variants: number, position: GlyphPosition = 'any'): Slot[] =>
  [...chars].flatMap((key) => Array.from({ length: variants }, (_, variant): Slot => ({ key, variant, position, kind: 'glyph' })));

const basic = (): Slot[] => [...BASIC_CHARS].flatMap((key) => each([key], FREQUENT.includes(key) ? 2 : 1));

const detailed = (lang: Lang): Slot[] => [
  ...each(LOWER + GERMAN_LOWER, 4),
  ...each(UPPER + GERMAN_UPPER, 3),
  ...each(DIGITS, 3),
  ...each(PUNCTUATION, 2),
  ...SENTENCES[lang].map((key): Slot => ({ key, variant: 0, position: 'any', kind: 'sentence' })),
  ...each(JOINS[lang], 2),
  ...each(WORDS[lang], 1),
  ...each(EXTENDED, 1),
  ...[...LOWER].flatMap((c) => (['initial', 'medial', 'final'] as const).flatMap((p) => each(c, 1, p))),
];

const cache = new Map<string, readonly Slot[]>();
export function slotList(extent: Extent, lang: Lang): readonly Slot[] {
  const id = extent === 'basic' ? 'basic' : `detailed-${lang}`;
  let list = cache.get(id);
  if (!list) {
    list = extent === 'basic' ? basic() : detailed(lang);
    cache.set(id, list);
  }
  return list;
}

const joins = new Set(Object.values(JOINS).flat());
/** Ganze Wörter gelten nur an Wortgrenzen, Verbindungen wie „sch“ überall. */
export const isWordKey = (key: string): boolean => [...key].length > 2 && /^\p{L}+$/u.test(key) && !joins.has(key.toLowerCase());
