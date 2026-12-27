import { PEN_PRESETS, presetFor } from '../engine/pens.ts';
import type { Label, Pen } from '../engine/types.ts';

const ink = (hex: string, de: string, en: string): { hex: string; label: Label } => ({ hex, label: { de, en } });
/** Tinten, die Handschrift selbst anbietet: die Töne aus DESIGN.md, von Blau bis Rosa. */
export const INKS = [ink('#23408f', 'Blau', 'Blue'), ink('#24272b', 'Schwarz', 'Black'), ink('#a63a26', 'Rot', 'Red'), ink('#2c6a4a', 'Grün', 'Green'), ink('#1a6d7f', 'Türkis', 'Teal'), ink('#93600f', 'Ocker', 'Ochre'), ink('#b03d66', 'Rosa', 'Pink')] as const;

/** Nächste Tinte, die noch nicht dabei ist. */
export const another = (pens: readonly Pen[]): Pen => {
  const last = pens[pens.length - 1]!;
  const order = ['#23408f', '#a63a26', '#2c6a4a', '#24272b', '#1a6d7f', '#93600f', '#b03d66'];
  return { ...last, name: undefined, color: order.find((c) => !pens.some((p) => p.color.toLowerCase() === c)) ?? order[0]! };
};

const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** Wie man den Stift nennt: sein eigener Name, sonst die Farbe. */
export function penName(p: Pen): Label {
  if (p.name) return { de: p.name, en: p.name };
  const hex = p.color.toLowerCase();
  const own = INKS.find((c) => c.hex === hex)?.label;
  const suite = PEN_PRESETS[0]!.colors.find((c) => c.hex === hex)?.label;
  return own ?? (suite ? { de: suite.de, en: capital(suite.en) } : spoken(hex));
}
/** Eigene und aus Fotos gelesene Farben: das nächste Wort statt einer Nummer. */
function spoken(hex: string): Label {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (max - min < 28) return max < 70 ? { de: 'Schwarz', en: 'Black' } : max < 200 ? { de: 'Grau', en: 'Gray' } : { de: 'Weiß', en: 'White' };
  const hue = (60 * (max === r ? (g - b) / (max - min) : max === g ? 2 + (b - r) / (max - min) : 4 + (r - g) / (max - min)) + 360) % 360;
  const [, de, en] = HUES.find(([to]) => hue < to)!;
  return max < 90 ? { de: `Dunkel${de.toLowerCase()}`, en: `Dark ${en.toLowerCase()}` } : { de, en };
}
const HUES: readonly (readonly [to: number, de: string, en: string])[] = [[18, 'Rot', 'Red'], [42, 'Orange', 'Orange'], [68, 'Gelb', 'Yellow'], [160, 'Grün', 'Green'], [198, 'Türkis', 'Teal'], [255, 'Blau', 'Blue'], [290, 'Violett', 'Purple'], [345, 'Rosa', 'Pink'], [361, 'Rot', 'Red']];
/** Sorte und Breite, etwa „Fineliner 0,5“. */
export function penSort(p: Pen): Label {
  const width = String(p.width);
  const kind = p.kind && presetFor({ ...p, width: PEN_PRESETS.find((x) => x.kind === p.kind)!.width }).label;
  const word = (s: string | undefined, plain: string): string => s?.replace(/ [\d.,]+ mm$/, '') ?? plain;
  return { de: `${word(kind?.de, 'Stift')} ${width.replace('.', ',')}`, en: `${word(kind?.en, 'Pen')} ${width}` };
}
