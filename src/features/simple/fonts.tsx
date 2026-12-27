import { useMemo, useState } from 'react';
import { bbox } from '../../engine/geometry.ts';
import { BUILTIN_FONTS } from '../../engine/font/builtin.ts';
import type { FontFace } from '../../engine/font/face.ts';
import { newTextLayer } from '../../engine/text/defaults.ts';
import { layoutText } from '../../engine/text/layout.ts';
import type { Label } from '../../engine/types.ts';
import { useLabel, useTexts } from '../../i18n/index.ts';
import { useLibrary } from '../../store/library.ts';
import { Button } from '../../ui/button.tsx';
import { OptionList } from '../../ui/choice.tsx';
import { Ink } from '../../ui/ink.tsx';
import { useFace } from './text-model.ts';
import { texts } from './texts.ts';

const FRIENDLY: Record<string, Label> = {
  EMSAllure: { de: 'Schwungvoll', en: 'Flowing' },
  HersheyScript1: { de: 'Schreibschrift', en: 'Script' },
  EMSTech: { de: 'Druckschrift', en: 'Print' },
};
export interface FontChoice {
  value: string;
  label: string;
  own: boolean;
}
/** Alle Schriften: eigene zuerst, dann drei bewährte, dann der Rest. */
export function useFonts(current: string): FontChoice[] {
  const label = useLabel();
  const own = useLibrary((s) => s.fonts);
  const face = useFace(current);
  const first = Object.keys(FRIENDLY);
  const built = [...first.map((id) => BUILTIN_FONTS.find((f) => f.id === id)!), ...BUILTIN_FONTS.filter((f) => !first.includes(f.id))];
  // Eine hineingezogene TTF steht in keiner Liste, gehört aber zu ihrem Text.
  const known = own.some((f) => f.id === current) || BUILTIN_FONTS.some((f) => f.id === current);
  return [
    ...(known || !face ? [] : [{ value: current, label: label(face.name), own: false }]),
    ...own.map((f) => ({ value: f.id, label: f.name, own: true })),
    ...built.map((f) => ({ value: f.id, label: label(FRIENDLY[f.id] ?? f.name), own: false })),
  ];
}

const HEIGHT = 27;
/** Der Name der Schrift, in ihr selbst geschrieben. */
export function FontSample({ id, text }: { id: string; text: string }) {
  const face = useFace(id);
  const drawn = useMemo(() => face && sample(face, text), [face, text]);
  if (!drawn) return <span className="ui-truncate">{text}</span>;
  const { strokes, w } = drawn;
  return <Ink groups={[{ strokes, width: 0.62 }]} box={{ minX: 0, minY: -2, maxX: w, maxY: 9.5 }} pad={0} className="font-sample" style={{ width: w * (HEIGHT / 11.5), height: HEIGHT }} />;
}
function sample(face: FontFace, text: string) {
  const { strokes } = layoutText({ ...newTextLayer(text, face, { size: 6, seed: 7 }) }, face);
  return { strokes, w: (bbox(strokes)?.maxX ?? 1) + 1 };
}

const SHORT = 4;
/** Schriften als Schriftproben. Die gewählte ist immer dabei, der Rest kommt auf Wunsch. */
export function FontList({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const t = useTexts(texts);
  const fonts = useFonts(value);
  const [all, setAll] = useState(false);
  const [kept] = useState(value);
  const short = fonts.slice(0, SHORT);
  // Beim Wählen bleibt die Reihe stehen; nur wer von woanders kommt, steht zusätzlich oben.
  const extra = fonts.find((f) => f.value === kept && !short.includes(f)) ?? fonts.find((f) => f.value === value && !short.includes(f));
  const shown = all ? fonts : extra ? [extra, ...short.slice(0, SHORT - 1)] : short;
  const more = fonts.length - shown.length;
  return (
    <div>
      <div className="text-row">
        <span className="font-medium">{t.font}</span>
        {(more > 0 || all) && (
          <Button variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? t.fewer : t.more(more)}
          </Button>
        )}
      </div>
      <OptionList className="font-list" label={t.font} value={value} onChange={onChange} options={shown}>
        {(o) => (
          <>
            <FontSample id={o.value} text={o.label} />
            {o.own && <span className="ui-quiet text-small">{t.own}</span>}
          </>
        )}
      </OptionList>
    </div>
  );
}
