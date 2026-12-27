import { PROBE_TEXTS } from '../../engine/align/texts.ts';
import type { Edit } from '../../engine/align/align.ts';
import type { PenStroke } from '../../engine/align/types.ts';
import { joinSamplePages, type SamplePage } from '../../engine/scan/sample.ts';
import type { Lang } from '../../engine/types.ts';
import { getMeta, setMeta } from '../../store/db.ts';

export const sampleTextFor = (lang: Lang): string => PROBE_TEXTS[lang];

/** Gelesene oder am Bildschirm geschriebene Seiten der Textprobe, bis sie zugeordnet sind. */
export interface StoredSample {
  text: string;
  lang: Lang;
  source: 'screen' | 'paper';
  strokes: readonly PenStroke[];
  baselines: readonly { y: number; slope: number }[];
  edits: readonly Edit[];
}
const KEY = 'textprobe';
export const loadSample = async (): Promise<StoredSample | null> => ((await getMeta(KEY)) as StoredSample | undefined) ?? null;
export const saveSample = (s: StoredSample | null): Promise<void> => setMeta(KEY, s ?? undefined);

/** Papierseiten in Druckreihenfolge. Die Sprache steht in der gedruckten Kennung. */
export async function savePages(pages: readonly SamplePage[]): Promise<void> {
  const lang = pages[0]!.sheet.id?.lang ?? 'de';
  await saveSample({ ...joinSamplePages(pages), text: sampleTextFor(lang), lang, source: 'paper', edits: [] });
}
