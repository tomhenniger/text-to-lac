import { PROBE_TEXTS } from '../../engine/align/texts.ts';
import type { Lang } from '../../engine/types.ts';

export const sampleTextFor = (lang: Lang): string => PROBE_TEXTS[lang];
