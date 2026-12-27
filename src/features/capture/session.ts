import { usualPaper } from '../../store/editor.ts';
import { useMemo } from 'react';
import { go, useRoute } from '../../app/route.ts';
import { newFont } from '../../engine/font/build.ts';
import type { Extent } from '../../engine/template/charset.ts';
import type { PaperFormat } from '../../engine/template/sheet.ts';
import type { HandFont, Lang } from '../../engine/types.ts';
import { textsOf } from '../../i18n/index.ts';
import { newId, now } from '../../store/ids.ts';
import { addFont, useLibrary } from '../../store/library.ts';
import { useSettings } from '../../store/settings.ts';
import { texts } from './texts.ts';

/** Stationen der Ansicht `erfassen`, als `schritt` in der Adresse. Der Stand selbst steckt immer in der Schrift. */
export type Step = 'wahl' | 'schreiben' | 'papier' | 'pruefen' | 'textprobe' | 'zuordnen' | 'pruefblatt' | 'schriften';
export type Choice = Extent | 'sample';
export const CHOICES: readonly Choice[] = ['minimum', 'basic', 'detailed', 'sample', 'text'];

export interface Session {
  step: Step;
  font: HandFont | null;
  choice: Choice;
  /** Für „Nur was ich brauche“. */
  text: string;
  lang: Lang;
  format: PaperFormat;
}

export function useSession(): Session {
  const params = useRoute((s) => s.params);
  const fonts = useLibrary((s) => s.fonts);
  const lang = useSettings((s) => s.writingLang);
  return useMemo(
    () => ({
      step: (params.schritt ?? (params.font ? 'pruefen' : 'wahl')) as Step,
      font: fonts.find((f) => f.id === params.font) ?? null,
      choice: CHOICES.find((c) => c === params.umfang) ?? 'minimum',
      text: params.text ?? '',
      lang,
      format: params.format === 'Letter' || params.format === 'A4' ? params.format : usualPaper() === 'Letter' ? 'Letter' : 'A4',
    }),
    [params, fonts, lang],
  );
}

/** Geht zu einer Station. Was nicht genannt ist, bleibt, wie es war. */
export function step(schritt: Step, change: Record<string, string | null> = {}, replace = false): void {
  const { view, params } = useRoute.getState();
  const next: Record<string, string | null> = { ...(view === 'erfassen' ? params : {}), schritt, ...change };
  go('erfassen', Object.fromEntries(Object.entries(next).filter((e): e is [string, string] => e[1] !== null)), replace);
}

/** Legt eine leere Schrift an, sobald es etwas zu speichern gibt, und hängt sie an die Adresse. */
export async function createFont(choice: Choice): Promise<HandFont> {
  const t = textsOf(texts);
  const taken = new Set(useLibrary.getState().fonts.map((f) => f.name));
  let name = t.newFontName;
  for (let i = 2; taken.has(name); i++) name = `${t.newFontName} ${i}`;
  const font = newFont(newId(), name, choice === 'detailed' ? 'detailed' : 'basic', now());
  await addFont(font);
  return font;
}
