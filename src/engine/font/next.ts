import type { HandFont, Label, Lang } from '../types.ts';
import { isDerivable } from './supplement.ts';
import { type CaptureTask, openTasks, textTasks } from './build.ts';

export interface NextStep {
  kind: 'minimum' | 'text' | 'glyphs' | 'forms' | 'sentences' | 'joins';
  tasks: CaptureTask[];
  seconds: number;
  label: Label;
  duration: Label;
}

const SECONDS_PER_BOX = 3;
const SECONDS_PER_SENTENCE = 20;
const PACK = 5;

/** Häufigkeit je 1000 Zeichen, häufigste zuerst. */
const COMMON: Record<Lang, [string, number[]]> = {
  de: ['enisratdhulcgmobwfkzpvüäößjyxq', [174, 98, 76, 73, 70, 65, 62, 51, 48, 44, 34, 31, 30, 25, 25, 19, 19, 17, 12, 11, 8, 7, 6, 5, 3, 3, 3, 0.4, 0.3, 0.2]],
  en: ['etaoinshrdlcumwfgypbvkjxqz', [127, 91, 82, 75, 70, 67, 63, 61, 60, 43, 40, 28, 28, 24, 24, 22, 20, 20, 19, 15, 10, 8, 2, 2, 1, 1]],
};
const CAPITALS: Record<Lang, string> = { de: 'SDEAGMBWIHKFVPTRNLZJUÜÄOÖCQXY', en: 'TIASWHMBCNPDFRLEGOYJKVUQZX' };

function frequency(key: string, lang: Lang): number {
  const [letters, share] = COMMON[lang];
  const at = letters.indexOf(key);
  if (at >= 0) return share[at]!;
  const big = CAPITALS[lang].indexOf(key);
  if (big >= 0) return 8 / (1 + big * 0.35);
  return /\d/.test(key) ? 2.5 : 1;
}

/** Was ein Kästchen bringt: Fremdes durch Eigenes ersetzen, oder verhindern, dass sich eine häufige Form wiederholt. */
const gain = (t: CaptureTask, lang: Lang): number => {
  const f = frequency(t.key, lang);
  if (t.variant > 0) return (f * f) / 250 / (t.variant * (t.variant + 1));
  return isDerivable(t.key) ? f : f * 3;
};

const seconds = (tasks: readonly CaptureTask[]): number => tasks.reduce((s, t) => s + (t.kind === 'sentence' ? SECONDS_PER_SENTENCE : SECONDS_PER_BOX), 0);

function durationLabel(s: number): Label {
  if (s < 55) {
    const v = Math.max(5, Math.ceil(s / 5) * 5);
    return { de: `rund ${v} Sekunden`, en: `about ${v} seconds` };
  }
  const v = Math.round(s / 60);
  return v === 1 ? { de: 'rund eine Minute', en: 'about a minute' } : { de: `rund ${v} Minuten`, en: `about ${v} minutes` };
}

const count = (n: number, one: Label, many: Label): Label => (n === 1 ? { de: `Noch ${one.de}`, en: `One more ${one.en}` } : { de: `Noch ${n} ${many.de}`, en: `${n} more ${many.en}` });
const SIGNS: [Label, Label] = [{ de: 'ein Zeichen', en: 'character' }, { de: 'Zeichen', en: 'characters' }];
const LETTERS: [Label, Label] = [{ de: 'ein Buchstabe', en: 'letter' }, { de: 'Buchstaben', en: 'letters' }];
const join = (a: Label, b: Label): Label => ({ de: a.de + b.de, en: a.en + b.en });

const step = (kind: NextStep['kind'], tasks: CaptureTask[], label: Label): NextStep => ({ kind, tasks, seconds: seconds(tasks), label, duration: durationLabel(seconds(tasks)) });

/** Der nächste Schritt, der am meisten bringt; null, wenn nichts mehr fehlt. Mit `text` zählt zuerst, was darin vorkommt. */
export function nextStep(font: HandFont, lang: Lang, text = ''): NextStep | null {
  const start = openTasks(font, 'minimum', lang, false);
  const needed = textTasks(font, text);
  if (needed.length && (!start.length || needed.length < start.length))
    return step('text', needed, join(count(needed.length, ...SIGNS), { de: ', dann ist dein Text ganz in deiner Schrift.', en: ' and your text is entirely in your handwriting.' }));
  if (start.length) return step('minimum', start, join(count(start.length, ...SIGNS), { de: ', dann kannst du mit deiner Schrift schreiben.', en: ' and you can write with your handwriting.' }));

  const open = openTasks(font, 'basic', lang, false).map((t) => ({ t, gain: gain(t, lang) })).sort((a, b) => b.gain - a.gain);
  const pack = (fresh: boolean): typeof open => open.filter((x) => (x.t.variant === 0) === fresh).slice(0, PACK);
  const worth = (p: typeof open): number => p.reduce((s, x) => s + x.gain, 0) / (p.length || 1);
  const [glyphs, forms] = [pack(true), pack(false)];
  if (forms.length && worth(forms) > worth(glyphs)) {
    const tasks = forms.map((x) => x.t);
    const key = tasks[0]!.key;
    return step('forms', tasks, join(count(tasks.length, ...LETTERS), { de: `, dann sieht nicht mehr jedes ${key} gleich aus.`, en: ` and your ${key} no longer looks the same every time.` }));
  }
  if (glyphs.length) {
    const tasks = glyphs.map((x) => x.t);
    const keys = tasks.map((t) => t.key).join(' ');
    return step('glyphs', tasks, join(count(tasks.length, ...SIGNS), { de: `, dann ist auch das von dir: ${keys}`, en: ` and these are yours too: ${keys}` }));
  }
  const rest = openTasks(font, 'detailed', lang, false);
  const sentences = rest.filter((t) => t.kind === 'sentence');
  if (sentences.length) return step('sentences', sentences, { de: 'Noch drei Sätze, dann stimmen auch Neigung und Abstände.', en: 'Three more sentences and slant and spacing are yours too.' });
  const joins = rest.filter((t) => t.variant === 0 && [...t.key].length > 1).slice(0, 8);
  if (joins.length) return step('joins', joins, { de: `Noch ${joins.length} Verbindungen, dann fließt ${joins[0]!.key} wie bei dir.`, en: `${joins.length} more joins and ${joins[0]!.key} flows the way you write it.` });
  return null;
}
