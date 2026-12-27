import type { Edit } from '../../engine/align/align.ts';
import { PROBE_TEXTS, SHORT_TEXTS } from '../../engine/align/texts.ts';
import type { AlignInput, PenStroke } from '../../engine/align/types.ts';
import { joinSamplePages, type SamplePage } from '../../engine/scan/sample.ts';
import type { HandFont, Lang } from '../../engine/types.ts';
import { getMeta, setMeta } from '../../store/db.ts';
import { newId } from '../../store/ids.ts';
import { BASE, MM, ROW, written } from './lines.ts';

export type Length = 'short' | 'long';
export const sampleTextFor = (lang: Lang, length: Length): string => (length === 'short' ? SHORT_TEXTS : PROBE_TEXTS)[lang];
/** Der kurze Text reicht nur, wenn jeder Kleinbuchstabe schon einmal von Hand da ist. */
export const enoughForShort = (font: HandFont | null): boolean => {
  const have = new Set(font?.glyphs.filter((g) => g.variants.length).map((g) => g.key));
  return [...'abcdefghijklmnopqrstuvwxyz'].every((c) => have.has(c));
};

/** Eine Textprobe, bis sie zugeordnet und übernommen ist. Papier und Bildschirm liegen getrennt. */
export interface StoredSample {
  id: string;
  text: string;
  lang: Lang;
  source: 'screen' | 'paper';
  strokes: readonly PenStroke[];
  baselines: readonly { y: number; slope: number }[];
  edits: readonly Edit[];
  /** Umbruch und Breite in px, mit denen am Bildschirm begonnen wurde: Beides gilt weiter, auch nach dem Drehen. */
  sheet?: { lines: readonly string[]; width: number };
}
const key = (source: StoredSample['source']): string => `textprobe:${source}`;
export const loadSample = async (source: StoredSample['source']): Promise<StoredSample | null> => ((await getMeta(key(source))) as StoredSample | undefined) ?? null;
export const saveSample = (s: StoredSample): Promise<void> => setMeta(key(s.source), s);
export const dropSample = (source: StoredSample['source']): Promise<void> => setMeta(key(source), undefined);

/** Welcher Text zuletzt gedruckt wurde: Auf den linierten Seiten steht er nicht. */
const PRINTED = 'textprobe:gedruckt';
export const notePrinted = (lang: Lang, length: Length): Promise<void> => setMeta(PRINTED, { lang, length });

/** Papierseiten in Druckreihenfolge. Die Sprache steht in der gedruckten Kennung. */
export async function savePages(pages: readonly SamplePage[]): Promise<void> {
  const lang = pages[0]!.sheet.id?.lang ?? 'de';
  const printed = (await getMeta(PRINTED)) as { lang: Lang; length: Length } | undefined;
  await saveSample({ ...joinSamplePages(pages), id: newId(), text: sampleTextFor(lang, printed?.lang === lang ? printed.length : 'long'), lang, source: 'paper', edits: [] });
}

/** Was die Zuordnung braucht. Am Bildschirm zählt der Text nur bis zur letzten beschriebenen Zeile. */
export function toMatch({ text, strokes, baselines, sheet }: StoredSample): Pick<AlignInput, 'text' | 'strokes' | 'baselines'> {
  if (!sheet) return { text, strokes, baselines };
  const lines = sheet.lines.slice(0, written(sheet.lines, strokes).last + 1);
  return { text: lines.join(' '), strokes, baselines: lines.map((_, i) => ({ y: (i * ROW + BASE) * MM, slope: 0 })) };
}
