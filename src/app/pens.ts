import { PEN_PRESETS, presetFor } from '../engine/pens.ts';
import type { Label, Pen } from '../engine/types.ts';

const ink = (hex: string, de: string, en: string): { hex: string; label: Label } => ({ hex, label: { de, en } });
/** Tinten, die Handschrift selbst anbietet: die Töne aus DESIGN.md, von Blau bis Rosa. */
export const INKS = [ink('#23408f', 'Blau', 'Blue'), ink('#24272b', 'Schwarz', 'Black'), ink('#a63a26', 'Rot', 'Red'), ink('#2c6a4a', 'Grün', 'Green'), ink('#1a6d7f', 'Türkis', 'Teal'), ink('#93600f', 'Ocker', 'Ochre'), ink('#b03d66', 'Rosa', 'Pink')] as const;

const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** Wie man den Stift nennt: sein eigener Name, sonst die Farbe. */
export function penName(p: Pen): Label {
  if (p.name) return { de: p.name, en: p.name };
  const hex = p.color.toLowerCase();
  const own = INKS.find((c) => c.hex === hex)?.label;
  const suite = PEN_PRESETS[0]!.colors.find((c) => c.hex === hex)?.label;
  return own ?? (suite ? { de: suite.de, en: capital(suite.en) } : { de: hex, en: hex });
}
/** Sorte und Breite, etwa „Fineliner 0,5“. */
export function penSort(p: Pen): Label {
  const width = String(p.width);
  const kind = p.kind && presetFor({ ...p, width: PEN_PRESETS.find((x) => x.kind === p.kind)!.width }).label;
  const word = (s: string | undefined, plain: string): string => s?.replace(/ [\d.,]+ mm$/, '') ?? plain;
  return { de: `${word(kind?.de, 'Stift')} ${width.replace('.', ',')}`, en: `${word(kind?.en, 'Pen')} ${width}` };
}
