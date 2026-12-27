import { useStore } from 'zustand';
import type { Label, Lang } from '../engine/types.ts';
import { settings } from '../store/settings.ts';

/**
 * Wörterbuch. Jeder Ordner legt seine Texte selbst in einer `texts.ts` ab:
 *
 *   export const texts = defineTexts({
 *     save: { de: 'Sichern', en: 'Save' },
 *     lines: { de: (n: number) => `${n} Zeilen`, en: (n: number) => `${n} lines` },
 *   });
 *
 * Fehlt eine Sprache oder ein Schlüssel, ist das ein Typfehler.
 */
// Parameter sind kontravariant: `never` lässt jede Signatur zu, die Aufrufstelle behält die echte.
type Phrase = string | ((...args: never[]) => string);
type Both<P> = P extends (...args: infer A) => string ? { de: (...args: A) => string; en: (...args: A) => string } : { de: string; en: string };
type Dictionary = Record<string, { de: Phrase; en: Phrase }>;
export type Texts<D> = { readonly [K in keyof D]: D[K] extends { de: infer P } ? (P extends string ? string : P) : never };

const views = new WeakMap<object, Record<Lang, unknown>>();

export function defineTexts<const D extends Dictionary>(dictionary: D & { [K in keyof D]: Both<D[K]['de']> }): D {
  const pick = (lang: Lang): unknown => Object.fromEntries(Object.entries(dictionary).map(([k, v]) => [k, (v as { de: Phrase; en: Phrase })[lang]]));
  views.set(dictionary, { de: pick('de'), en: pick('en') });
  return dictionary;
}

/** Texte in der Sprache der Oberfläche, außerhalb von React. */
export const textsOf = <D extends Dictionary>(dictionary: D, lang: Lang = settings.getState().lang): Texts<D> => views.get(dictionary)![lang] as Texts<D>;

export const useLang = (): Lang => useStore(settings, (s) => s.lang);
export const useTexts = <D extends Dictionary>(dictionary: D): Texts<D> => textsOf(dictionary, useLang());

/** Beschriftungen aus der Engine (`Label`) in der Sprache der Oberfläche. */
export function useLabel(): (label: Label) => string {
  const lang = useLang();
  return (label) => label[lang];
}
