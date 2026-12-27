import { defineTexts, useTexts } from '../i18n/index.ts';

const texts = defineTexts({
  fills: { de: 'Füllt das Blatt von selbst, auch wenn du das Papier wechselst.', en: 'Fills the sheet by itself, even when you change the paper.' },
});
/** Steht statt Lage und Größe bei allem, was das Papier füllt. */
export function FillsSheet() {
  const t = useTexts(texts);
  return <p className="ui-hint">{t.fills}</p>;
}
