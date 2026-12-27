import type { Glyph, Label, Point } from '../types.ts';
import { DEFAULT_STYLE, type FontFace, makeFace } from './face.ts';

interface Raw {
  name: Label;
  xHeight: number;
  ascent: number;
  descent: number;
  /** Je Eintrag: Zeichen, Vorschub, dann die Striche als x, y, x, y … */
  glyphs: (string | number | number[])[][];
}

const load = (id: string): Promise<{ default: Raw }> => LOADERS[id]!();
const LOADERS: Record<string, () => Promise<{ default: Raw }>> = {
  EMSAllure: () => import('./builtin/EMSAllure.json', { with: { type: 'json' } }),
  EMSElfin: () => import('./builtin/EMSElfin.json', { with: { type: 'json' } }),
  EMSFelix: () => import('./builtin/EMSFelix.json', { with: { type: 'json' } }),
  EMSNixish: () => import('./builtin/EMSNixish.json', { with: { type: 'json' } }),
  EMSNixishItalic: () => import('./builtin/EMSNixishItalic.json', { with: { type: 'json' } }),
  EMSOsmotron: () => import('./builtin/EMSOsmotron.json', { with: { type: 'json' } }),
  EMSReadability: () => import('./builtin/EMSReadability.json', { with: { type: 'json' } }),
  EMSReadabilityItalic: () => import('./builtin/EMSReadabilityItalic.json', { with: { type: 'json' } }),
  EMSTech: () => import('./builtin/EMSTech.json', { with: { type: 'json' } }),
  HersheyGothEnglish: () => import('./builtin/HersheyGothEnglish.json', { with: { type: 'json' } }),
  HersheySans1: () => import('./builtin/HersheySans1.json', { with: { type: 'json' } }),
  HersheySansMed: () => import('./builtin/HersheySansMed.json', { with: { type: 'json' } }),
  HersheyScript1: () => import('./builtin/HersheyScript1.json', { with: { type: 'json' } }),
  HersheyScriptMed: () => import('./builtin/HersheyScriptMed.json', { with: { type: 'json' } }),
  HersheySerifBold: () => import('./builtin/HersheySerifBold.json', { with: { type: 'json' } }),
  HersheySerifBoldItalic: () => import('./builtin/HersheySerifBoldItalic.json', { with: { type: 'json' } }),
  HersheySerifMed: () => import('./builtin/HersheySerifMed.json', { with: { type: 'json' } }),
  HersheySerifMedItalic: () => import('./builtin/HersheySerifMedItalic.json', { with: { type: 'json' } }),
};

const n = (id: string, de: string, en: string): { id: string; name: Label } => ({ id, name: { de, en } });
/** Liste für die Auswahl; die Striche lädt erst `loadBuiltinFont`. */
export const BUILTIN_FONTS: readonly { id: string; name: Label }[] = [
  n('EMSAllure', 'EMS Allure (Schreibschrift)', 'EMS Allure (script)'),
  n('EMSElfin', 'EMS Elfin (verspielt)', 'EMS Elfin (playful)'),
  n('EMSFelix', 'EMS Felix (locker)', 'EMS Felix (casual)'),
  n('EMSNixish', 'EMS Nixish', 'EMS Nixish'),
  n('EMSNixishItalic', 'EMS Nixish Kursiv', 'EMS Nixish Italic'),
  n('EMSOsmotron', 'EMS Osmotron (Retro)', 'EMS Osmotron (retro)'),
  n('EMSReadability', 'EMS Readability (klar)', 'EMS Readability (clean)'),
  n('EMSReadabilityItalic', 'EMS Readability Kursiv', 'EMS Readability Italic'),
  n('EMSTech', 'EMS Tech', 'EMS Tech'),
  n('HersheyGothEnglish', 'Hershey Gotisch', 'Hershey Gothic'),
  n('HersheySans1', 'Hershey Sans dünn', 'Hershey Sans thin'),
  n('HersheySansMed', 'Hershey Sans', 'Hershey Sans'),
  n('HersheyScript1', 'Hershey Schreibschrift dünn', 'Hershey Script thin'),
  n('HersheyScriptMed', 'Hershey Schreibschrift', 'Hershey Script'),
  n('HersheySerifBold', 'Hershey Serif Fett', 'Hershey Serif Bold'),
  n('HersheySerifBoldItalic', 'Hershey Serif Fett-Kursiv', 'Hershey Serif Bold Italic'),
  n('HersheySerifMed', 'Hershey Serif', 'Hershey Serif'),
  n('HersheySerifMedItalic', 'Hershey Serif Kursiv', 'Hershey Serif Italic'),
];
export const DEFAULT_FONT_ID = 'EMSReadability';

const cache = new Map<string, Promise<FontFace>>();

/** null, wenn es die eingebaute Schrift nicht gibt. */
export function loadBuiltinFont(id: string): Promise<FontFace> | null {
  if (!Object.hasOwn(LOADERS, id)) return null;
  let face = cache.get(id);
  if (!face) {
    face = load(id).then((m) => decode(id, m.default));
    // Ein Netzfehler beim Nachladen darf nicht für die ganze Sitzung gelten.
    face.catch(() => cache.delete(id));
    cache.set(id, face);
  }
  return face;
}

function decode(id: string, raw: Raw): FontFace {
  const glyphs = new Map<string, Glyph[]>();
  for (const [key, advance, ...strokes] of raw.glyphs) {
    glyphs.set(key as string, [
      {
        id: `${key as string}#0`,
        advance: advance as number,
        strokes: (strokes as number[][]).filter((s) => s.length > 3).map((s) => Array.from({ length: s.length / 2 }, (_, i): Point => [s[i * 2]!, s[i * 2 + 1]!])),
        source: 'import',
        position: 'any',
      },
    ]);
  }
  return makeFace({ id, name: raw.name, kind: 'builtin', metrics: { upem: 1000, cap: 700, xHeight: raw.xHeight, ascent: raw.ascent, descent: raw.descent }, spaceWidth: glyphs.get(' ')?.[0]?.advance ?? 350, glyphs, style: DEFAULT_STYLE });
}
