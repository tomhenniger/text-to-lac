import type { Lang } from '../types.ts';

/** Je rund eine A4-Seite. Die Abdeckung rechnet `coverage` nach und sichert ein Test. */
export const PROBE_TEXTS: Readonly<Record<Lang, string>> = {
  de: `Liebe Yvonne, am Freitag sind wir endlich in Quedlinburg angekommen. Die Fahrt mit dem Zug dauerte 6 Stunden, weil bei Celle ein Baum auf den Gleisen lag. Xaver hat trotzdem gute Laune und übt jeden Abend auf seinem Saxophon, sehr zur Freude der Nachbarn!
Unser Zimmer ist klein, aber bequem und hübsch: zwei Betten, ein Tisch, ein großer Ofen und ein Fenster zum Garten. Morgens gibt es Kaffee, Brötchen und Quittengelee. Clara möchte jetzt täglich Äpfel pflücken, Jonas jagt lieber quakende Frösche am Bach. Gestern waren wir im Zoo und sahen Affen, Igel, Vögel und einen alten Löwen. Übrigens kostet der Eintritt nur 7,50 Euro.
Öfter denke ich an unsere Reise nach Ägypten im Jahr 1984. Weißt du noch, wie Onkel Paul mit dem Taxi quer durch die Wüste fahren wollte? Heute wäre er 93 geworden. Typisch für ihn: kein Plan, kein Wasser, aber zwölf Hüte im Koffer.
Am 25. Oktober kommen wir zurück. Vielleicht passt es dir dann, bei uns zu essen? Es gibt Nudeln mit rotem Pesto, ein paar Oliven und als Nachtisch eine Torte mit Nüssen. Bring bitte Max mit, ja? Thymian und Ysop haben wir selbst. Das Rezept für den Kuchen schicke ich dir noch. Es ist recht verrückt, doch er schmeckt ausgezeichnet.
Viele Grüße von uns allen, auch vom Hund! Deine Tante Käthe`,
  en: `Dear Yvonne, we finally arrived in Quebec on Friday. The journey took 6 hours, because a tree had fallen across the tracks near Exeter Junction. Xavier is in a good mood anyway and practises his saxophone every evening, much to the joy of the neighbours!
Our room is small but quiet and lovely: two beds, a table, a big old stove and a window facing the garden. In the morning there is coffee, fresh bread and quince jelly. Zoe wants to pick apples all day, while Jack would rather jump after frogs by the brook. Nobody minds. Yesterday we went to the zoo and saw monkeys, kangaroos, a zebra and a very lazy lion. Kids pay only 7.50 dollars.
I often think of our trip to Egypt in 1984. Do you remember how Uncle Paul wanted to cross the desert in a taxi? He would have been 93 today. That was just like him: no plan, no water, but exactly twelve hats in his luggage.
We will be back on 25 October. Perhaps you would like to come over for dinner then? Some of the Clarks will join us. There will be noodles, red cabbage and a cake with hazelnuts for dessert. Please bring Max and some thyme from your garden. I will send you the recipe quite soon; it is a little crazy, but it always works.
Give my love to Victoria, Rose and Lucy. Best wishes from all of us, and from the dog too! Your Aunt Kate`,
};

/** Drei bis vier Zeilen mit jedem Kleinbuchstaben: für alle, die das Minimum schon erfasst haben. */
export const SHORT_TEXTS: Readonly<Record<Lang, string>> = {
  de: 'Liebe Yvonne, am Freitag fahren wir mit Max und Jule quer durch Köln zum großen Zoo. Packst du Äpfel, Käse und süße Brötchen ein? Ich freue mich jetzt schon sehr, das wird ein typisch schöner Tag!',
  en: 'Dear Zoe, on Friday we drive to Quebec with Max and Jack to visit the big zoo. Could you bring apples, quince jelly and some extra bread? The weather will be lovely, I am so excited just thinking of it!',
};

/**
 * Ab so vielen Buchstaben bekommt mit erfasstem Minimum die große Mehrheit der Zeichen im Text eine sichere eigene Form
 * (Messung in docs/PRUEFSTAND-TEXTPROBE.md): in Druckschrift gut 80 % der Kleinbuchstaben, verbunden rund zwei Drittel.
 */
export const WORTHWHILE: Readonly<Record<'print' | 'joined', number>> = { print: 70, joined: 150 };

export interface Coverage {
  /** Häufigkeit je Zeichen, absteigend; Kleinbuchstaben zusätzlich nach Lage im Wort. */
  counts: { char: string; total: number; initial: number; medial: number; final: number }[];
  /** Erwartete Zeichen, die gar nicht vorkommen. */
  missing: string[];
  /** Kommen vor, aber zu selten für mehrere sichere Formen. */
  rare: string[];
  /** Häufige Kleinbuchstaben, denen eine Lage fehlt, obwohl die Sprache sie kennt. */
  positions: { char: string; missing: ('initial' | 'medial' | 'final')[] }[];
  letters: number;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
export const EXPECTED: Readonly<Record<Lang, string>> = {
  de: `${LETTERS}äöüß${LETTERS.toUpperCase()}ÄÖÜ0123456789.,!?:`,
  en: `${LETTERS}${LETTERS.toUpperCase()}0123456789.,!?:;`,
};
/** Buchstaben, die in der Sprache wirklich an allen drei Stellen stehen. */
const EVERYWHERE: Readonly<Record<Lang, string>> = { de: 'adefghiklmnrstu', en: 'adeghklmnoprsty' };

export const words = (text: string): string[] => text.normalize('NFC').split(/\s+/u).filter(Boolean);
const isLetter = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c);

export function positionIn(chars: readonly string[], i: number): 'any' | 'initial' | 'medial' | 'final' {
  const before = isLetter(chars[i - 1]);
  const after = isLetter(chars[i + 1]);
  return !isLetter(chars[i]) || (!before && !after) ? 'any' : !before ? 'initial' : after ? 'medial' : 'final';
}

export function coverage(text: string, lang: Lang, minCount = 3): Coverage {
  const table = new Map<string, Coverage['counts'][number]>();
  for (const w of words(text)) {
    const chars = [...w];
    chars.forEach((char, i) => {
      const e = table.get(char) ?? { char, total: 0, initial: 0, medial: 0, final: 0 };
      e.total++;
      const p = positionIn(chars, i);
      if (p !== 'any') e[p]++;
      table.set(char, e);
    });
  }
  const counts = [...table.values()].sort((a, b) => b.total - a.total || (a.char < b.char ? -1 : 1));
  const expected = [...EXPECTED[lang]];
  return {
    counts,
    missing: expected.filter((c) => !table.has(c)),
    rare: expected.filter((c) => {
      const n = table.get(c)?.total ?? 0;
      return n > 0 && n < (/\p{Ll}/u.test(c) ? minCount : 1);
    }),
    positions: [...EVERYWHERE[lang]].flatMap((char) => {
      const e = table.get(char);
      const missing = (['initial', 'medial', 'final'] as const).filter((p) => !e?.[p]);
      return missing.length ? [{ char, missing }] : [];
    }),
    letters: counts.reduce((s, e) => s + e.total, 0),
  };
}
