import type { Lang } from '../types.ts';

/** `date`: ISO-Tag. Alles, was auf dem Prüfblatt steht; Maße, Datum und Betrag so, wie die Sprache sie schreibt. */
export interface ProofText {
  title: string;
  /** Nummer ergibt sich aus der Reihenfolge; Umbrüche im Hinweis sind gesetzt. */
  sections: Record<'compare' | 'alphabet' | 'repeat' | 'joins' | 'daily' | 'sizes' | 'ruler', [title: string, hint: string]>;
  /** Der erste Satz enthält jeden Buchstaben des Alphabets. */
  sentences: readonly [string, string, string];
  alphabet: readonly string[];
  repeat: readonly string[];
  joins: readonly [readonly string[], readonly string[]];
  daily: (date: string) => readonly [readonly string[], string, string];
  sample: string;
  longDate: (date: string) => string;
  shortDate: (date: string) => string;
  footer: { seed: string; size: (mm: string, percent: number) => string; layout: string };
}

const MONTHS: Record<Lang, readonly string[]> = {
  de: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const parts = (date: string): [y: number, m: number, d: number] => date.slice(0, 10).split('-').map(Number) as [number, number, number];
const longDate: Record<Lang, (date: string) => string> = {
  de: (date) => {
    const [y, m, d] = parts(date);
    return `${d}. ${MONTHS.de[m - 1]} ${y}`;
  },
  en: (date) => {
    const [y, m, d] = parts(date);
    return `${MONTHS.en[m - 1]} ${d}, ${y}`;
  },
};

export const PROOF_TEXTS: Readonly<Record<Lang, ProofText>> = {
  de: {
    title: 'Prüfblatt',
    sections: {
      compare: ['Vergleich', 'Schreib jeden\nSatz darunter\nselbst.'],
      alphabet: ['Alphabet', 'Punkt darunter:\nnoch ergänzt'],
      repeat: ['Wiederholung', 'Gleich und doch\nverschieden?'],
      joins: ['Verbindungen', 'Zuerst allein,\ndann im Wort'],
      daily: ['Alltag', 'Datum, Adresse,\nUhrzeit, Betrag'],
      sizes: ['Größen', 'In Millimetern'],
      ruler: ['Maß', 'Beide Schenkel messen genau 50 mm.'],
    },
    sentences: ['Falsches Üben von Xylophonmusik quält jeden größeren Zwerg.', 'Am Samstag bringe ich frisches Brot und ein Glas Honig mit.', 'Hast du gehört, dass Jule und Max im Mai heiraten?'],
    alphabet: ['abcdefghijklmnopqrstuvwxyzäöüß', 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ', '0123456789.,;:!?-()"/&+=%@€'],
    repeat: ['nennen', 'Kaffeesatz', 'Mississippi', 'Teller', 'nebeneinander'],
    joins: [['sch', 'ch', 'ck', 'tt', 'ei', 'st'], ['Schnee', 'Licht', 'Brücke', 'Mitte', 'Reise', 'Fenster']],
    daily: (date) => [[longDate.de(date), '14:35 Uhr', '48,90 €'], 'Jonas Brandt, Hafenstraße 2, 20359 Hamburg', 'Viele Grüße und bis bald!'],
    sample: 'Gute Reise!',
    longDate: longDate.de,
    shortDate: (date) => {
      const [y, m, d] = parts(date);
      return `${d}.${m}.${y}`;
    },
    footer: { seed: 'Startwert', size: (mm, percent) => `Größe ${mm.replace('.', ',')} mm, Lebendigkeit ${percent} %`, layout: 'Aufbau' },
  },
  en: {
    title: 'Test sheet',
    sections: {
      compare: ['Comparison', 'Write each\nsentence below\nit yourself.'],
      alphabet: ['Alphabet', 'Dot below:\nfilled in for you'],
      repeat: ['Repetition', 'The same and\nyet different?'],
      joins: ['Joins', 'First alone,\nthen in a word'],
      daily: ['Everyday', 'Date, address,\ntime, amount'],
      sizes: ['Sizes', 'In millimetres'],
      ruler: ['Scale', 'Both legs measure exactly 50 mm.'],
    },
    sentences: ['Sphinx of black quartz, judge my vow!', 'On Saturday I will bring fresh bread and a jar of honey along.', 'Have you heard that June and Max are getting married in May?'],
    alphabet: ['abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '0123456789.,;:!?-()\'"/&+=%@#$'],
    repeat: ['banana', 'coffee', 'Mississippi', 'letter', 'nineteen'],
    joins: [['th', 'sh', 'ch', 'ing', 'ou', 'ea'], ['then', 'shine', 'lunch', 'bring', 'house', 'bread']],
    daily: (date) => [[longDate.en(date), '2:35 PM', '$48.90'], 'Emma Carter, 12 Harbor Street, Boston, MA 02110', 'Best wishes and see you soon!'],
    sample: 'Safe travels!',
    longDate: longDate.en,
    shortDate: (date) => {
      const [y, m, d] = parts(date);
      return `${m}/${d}/${y}`;
    },
    footer: { seed: 'Seed', size: (mm, percent) => `Size ${mm} mm, variation ${percent}%`, layout: 'Layout' },
  },
};
