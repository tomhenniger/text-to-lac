import { charIndex, markPen, textChars } from '../../engine/text/marks.ts';
import type { Pen, TextLayer } from '../../engine/types.ts';
import { editLayer } from '../../store/editor.ts';

/** Stifte einzelner Textstellen. */
export const markText = (id: string, { from, to }: { from: number; to: number }, pen: Pen | null): void =>
  editLayer(id, pen ? { de: 'Stelle mit eigenem Stift', en: 'Pen for marked text' } : { de: 'Stelle ohne eigenen Stift', en: 'Removed pen from marked text' }, (l) => (l.type === 'text' ? markPen(l, from, to, pen) : l));

/** Umkehrung von `charIndex`: Stelle im Eingabefeld zu einer Zählung in Zeichen. */
export function fieldIndex(text: string, index: number): number {
  const chars = textChars(text);
  const at = chars.slice(0, index).join('').length;
  if (charIndex(text, at) === index && !text.includes('\r')) return at;
  let i = 0;
  while (i < text.length && charIndex(text, i) < index) i++;
  return i;
}
/** Anzahl der Wörter oder Wortteile mit diesem Stift. */
export const spots = (l: TextLayer, pen: Pen): number => l.pens?.marks.filter((m) => m.pen === pen || JSON.stringify(m.pen) === JSON.stringify(pen)).length ?? 0;
