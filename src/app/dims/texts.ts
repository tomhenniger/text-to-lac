import { defineTexts } from '../../i18n/index.ts';

/** Maße als eigener Teil des Blatts: in der Ebenenliste, in den Eigenschaften und im einfachen Modus. */
export const dimTexts = defineTexts({
  dims: { de: 'Maße', en: 'Dimensions' },
  show: { de: 'Maße einblenden', en: 'Show dimensions' },
  hide: { de: 'Maße ausblenden', en: 'Hide dimensions' },
  hidden: { de: 'Die Maße sind ausgeblendet. Auswahl und Lage bleiben erhalten.', en: 'Dimensions are hidden. Your selection and positions are kept.' },
  pen: { de: 'Stift der Maße', en: 'Pen for dimensions' },
  same: { de: 'Wie die Zeichnung', en: 'Same as the drawing' },
  reset: { de: 'Wieder wie die Zeichnung', en: 'Same as the drawing again' },
});
