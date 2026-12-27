import type { Label, Layer, Pen, PenKind } from '../../engine/types.ts';
import { type Formatter, formatOf } from '../../i18n/format.ts';
import { useEditor } from '../../store/editor.ts';
import { setPen } from '../../store/pens.ts';
import { settings } from '../../store/settings.ts';
import { historyLabel } from '../../app/layers.ts';
import { report } from '../../app/notify.ts';
import { markedRange, setStudio, useStudio, useTextEdit } from './state.ts';
import { inkTexts } from './texts.ts';

/** Namen der Sorten wie in der Bambu Suite, in beiden Sprachen gleich. */
export const KINDS: readonly { kind: PenKind; name: string; widths: readonly number[] }[] = [
  { kind: 'fine', name: 'Fine Point', widths: [0.3, 0.5, 0.7] },
  { kind: 'gel', name: 'Gel', widths: [0.5, 1] },
  { kind: 'marker', name: 'Marker', widths: [1, 2.5] },
  { kind: 'watercolor', name: 'Water Color', widths: [2, 2.5] },
];
export const INKS = ['#24272b', '#23408f', '#a63a26', '#2c6a4a', '#1a6d7f', '#93600f', '#b03d66'] as const;
const OWN: Label = { de: 'Eigene Farbe', en: 'Custom color' };
export const inkLabel = (color: string): Label => (color in inkTexts ? inkTexts[color as keyof typeof inkTexts] : color === '#000000' ? inkTexts['#24272b'] : OWN);
/** Breite im Feld: „0,3 mm“ */
export const penWidth = (p: Pen, f: Formatter): string => f.mm(p.width, p.width * 10 === Math.round(p.width * 10) ? 1 : 2);
/** „Rot, Gel 0,5“ */
export function penShort(p: Pen): string {
  const { lang } = settings.getState();
  const kind = KINDS.find((k) => k.kind === p.kind)?.name;
  return `${p.name ?? inkLabel(p.color)[lang]}, ${kind ? `${kind} ` : ''}${formatOf(lang).number(p.width, 1)}`;
}

/** Stift, den die Bedienung gerade zeigt: der markierten Stelle, der Ebene oder für Neues. */
export function shownPen(layer: Layer | undefined, range: { from: number; to: number } | null, fallback: Pen): Pen {
  if (!layer) return fallback;
  if (layer.type === 'text' && range) return layer.pens?.marks.find((m) => m.from <= range.from && m.to > range.from)?.pen ?? layer.pen;
  return layer.pen;
}
export function useShownPen(): Pen {
  const layer = useEditor((s) => s.doc.layers.find((l) => l.id === s.selection[0]));
  const edit = useTextEdit();
  const own = useStudio((s) => s.pen);
  return shownPen(layer, layer ? markedRange(edit, layer.id) : null, own);
}

/** Nimmt einen Stift: für die markierte Textstelle, sonst für die Auswahl, und immer für alles, was danach entsteht. */
export function takePen(pen: Pen): void {
  const { selection } = useEditor.getState();
  const range = selection.length === 1 ? markedRange(useTextEdit.getState(), selection[0]!) : null;
  if (range) void import('./text-pens.ts').then((m) => m.markText(selection[0]!, range, pen), report);
  else if (selection.length) setPen(selection, pen, historyLabel(selection, 'mit neuem Stift', 'New pen for'));
  setStudio({ pen });
}
