import type { FontFace } from './font/face.ts';
import { NO_OFFSET, type Offset } from './output/guard.ts';
import { newPaper } from './papers.ts';
import { frameText, type PlacedText, placePaper } from './place.ts';
import type { Box as Rect } from './geometry.ts';
import { type Limit, limits, reachableBox, reaches } from './reach.ts';
import type { Label, Lang, Paper, TextFrame, TextLayer } from './types.ts';

export interface OccasionField {
  id: string;
  label: Label;
  /** Beispieltext, blass in leeren Feldern. */
  sample: Label;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Größte Versalhöhe in mm; längerer Text wird kleiner. */
  size: number;
  align?: TextLayer['align'];
  valign?: TextFrame['align'];
  /** Fließtext. In allen anderen Feldern bleiben die geschriebenen Zeilen ganz. */
  flow?: boolean;
}
/** Fertiger Aufbau eines Blatts. Man füllt Felder aus, die Plätze stimmen. */
export interface Occasion {
  id: string;
  label: Label;
  /** Üblich in dieser Gegend; die Oberfläche zeigt nach Sprache die passende zuerst. */
  region: 'din' | 'us';
  /** Kennung aus `PAPERS`. */
  paper: string;
  /** Falz ab der oberen (`y`) oder linken (`x`) Kante. */
  folds: { x?: number; y?: number }[];
  fields: readonly OccasionField[];
}

const L = (de: string, en: string): Label => ({ de, en });
type Box = readonly [x: number, y: number, w: number, h: number];
const field = (id: string, label: Label, sample: Label, [x, y, w, h]: Box, size: number, more: Pick<OccasionField, 'align' | 'valign' | 'flow'> = {}): OccasionField => ({ id, label, sample, x, y, w, h, size, ...more });

const TO = L('Erika Mustermann\nMusterstraße 12\n12345 Musterstadt', 'Jane Sample\n12 Example Street\nSpringfield, IL 62701');
const FROM = L('Max Muster\nBeispielweg 3\n54321 Beispielort', 'John Sample\n3 Sample Lane\nPortland, OR 97201');
const from = (box: Box, size = 3.5): OccasionField => field('from', L('Absender', 'Sender'), FROM, box, size);
const to = (box: Box, size = 5): OccasionField => field('to', L('Empfänger', 'Recipient'), TO, box, size);
const date = (box: Box, align: TextLayer['align'] = 'left'): OccasionField => field('date', L('Datum', 'Date'), L('27. Dezember 2026', 'December 27, 2026'), box, 4, { align });
const subject = (box: Box): OccasionField => field('subject', L('Betreff', 'Subject'), L('Danke für die schönen Tage', 'Thank you for the lovely stay'), box, 5);
const body = (box: Box, size = 4.5): OccasionField =>
  field('body', L('Text', 'Message'), L('Liebe Erika,\n\nvielen Dank für die schönen Tage bei euch. Wir denken noch oft daran und freuen uns auf das nächste Mal.', 'Dear Jane,\n\nThank you for the lovely days at your place. We think of them often and look forward to next time.'), box, size, { flow: true });
const closing = (box: Box): OccasionField => field('closing', L('Gruß', 'Closing'), L('Herzliche Grüße\nMax', 'With love,\nJohn'), box, 5);
const front = (box: Box): OccasionField => field('front', L('Vorderseite', 'Front'), L('Alles Gute!', 'Best wishes!'), box, 16, { align: 'center', valign: 'middle', flow: true });
const imprint = (box: Box): OccasionField => field('back', L('Rückseite', 'Back'), L('Selbst geschrieben', 'Handmade'), box, 3, { align: 'center', valign: 'bottom' });
const inside = (box: Box): OccasionField => field('body', L('Text', 'Message'), L('Liebe Oma,\n\nalles Gute zum Geburtstag und viele schöne Tage im neuen Jahr!\n\nDeine Lena', 'Dear Grandma,\n\nHappy birthday, and many good days in the year ahead!\n\nLove, Lena'), box, 5.5, { valign: 'middle', flow: true });

/** Etikettenbogen: je Etikett ein Feld, von oben links zeilenweise. */
const labels = (cols: number, rows: number, w: number, h: number, left: number, top: number, dx: number, dy: number, pad: number): OccasionField[] =>
  Array.from({ length: cols * rows }, (_, i) => {
    const n = i + 1;
    return { ...to([left + (i % cols) * dx + pad, top + Math.floor(i / cols) * dy + pad, w - 2 * pad, h - 2 * pad], 4.5), id: `label-${n}`, label: L(`Etikett ${n}`, `Label ${n}`), valign: 'middle' };
  });

/**
 * Maße in mm und ihre Herkunft:
 * - Brief: DIN 5008 Form B. Anschriftfeld 85 × 45 ab 20/45, davon oben 17,7 Vermerke und 27,3 Anschrift; Text 5 mm
 *   eingerückt. Informationsblock ab 125/50, 75 breit. Betreff bei 98,46. Ränder 25 links, 20 rechts. Falz bei 105 und
 *   210. Gefaltet liegt die Anschrift im Fenster nach DIN 680 (90 × 45, 20 von links, 15 von unten).
 * - Umschläge und Postkarte: Deutsche Post, oben rechts 74 × 40 für die Marke, links daneben der Absender, darunter die
 *   Anschrift mit 15 Abstand zum Rand; unten bleiben 15 für den Strichcode frei.
 * - Nr. 10 und US-Postkarte: USPS DMM 202, Lesebereich ½ Zoll von den Seiten, 5/8 bis 2¾ Zoll von unten.
 * - US-Brief: Blockform mit einem Zoll Rand. Etiketten: 24 je A4 (70 × 37), 30 je Letter (2⅝ × 1 Zoll, Avery 5160).
 */
export const OCCASIONS: readonly Occasion[] = [
  {
    id: 'letter-din', label: L('Brief', 'Letter (A4)'), region: 'din', paper: 'A4P', folds: [{ y: 105 }, { y: 210 }],
    fields: [from([125, 50, 65, 26]), date([125, 80, 65, 8]), to([25, 62.7, 80, 27.3]), subject([25, 98.46, 165, 8.5]), body([25, 115, 165, 130]), closing([25, 249, 100, 28])],
  },
  {
    id: 'letter-us', label: L('Brief (US Letter)', 'Letter'), region: 'us', paper: 'Letter', folds: [{ y: 93.1 }, { y: 186.3 }],
    fields: [from([25.4, 25.4, 90, 20]), date([25.4, 50, 90, 7]), to([25.4, 62, 90, 22], 4), subject([25.4, 89, 165.1, 8]), body([25.4, 102, 165.1, 122]), closing([25.4, 228, 90, 26])],
  },
  { id: 'envelope-dl', label: L('Umschlag DIN lang', 'Envelope DL'), region: 'din', paper: 'DL', folds: [], fields: [from([15, 9, 120, 27]), to([110, 45, 95, 50], 6)] },
  { id: 'envelope-c6', label: L('Umschlag C6', 'Envelope C6'), region: 'din', paper: 'C6', folds: [], fields: [from([10, 9, 72, 27], 3), to([72, 45, 75, 54], 5.5)] },
  { id: 'envelope-c5', label: L('Umschlag C5', 'Envelope C5'), region: 'din', paper: 'C5', folds: [], fields: [from([15, 9, 130, 27], 4), to([110, 80, 104, 60], 6.5)] },
  { id: 'envelope-10', label: L('Umschlag Nr. 10 (USA)', 'Envelope No. 10'), region: 'us', paper: 'No10', folds: [], fields: [from([12.7, 9, 95, 23]), to([105, 38, 120, 48], 6)] },
  { id: 'postcard-din', label: L('Postkarte', 'Postcard A6'), region: 'din', paper: 'A6L', folds: [], fields: [body([8, 9, 60, 87], 4), to([80, 46, 53, 43], 4)] },
  { id: 'postcard-us', label: L('Postkarte 6 × 4 Zoll', 'Postcard 6 × 4 in'), region: 'us', paper: 'Card6x4', folds: [], fields: [body([8, 8, 62, 76], 4), to([80, 42, 59.7, 42], 4)] },
  { id: 'card-din-outside', label: L('Klappkarte A6 außen', 'Folded card A6, outside'), region: 'din', paper: 'A5L', folds: [{ x: 105 }], fields: [front([115, 20, 85, 108]), imprint([15, 125, 75, 12])] },
  { id: 'card-din-inside', label: L('Klappkarte A6 innen', 'Folded card A6, inside'), region: 'din', paper: 'A5L', folds: [{ x: 105 }], fields: [inside([117, 14, 81, 120])] },
  { id: 'card-us-outside', label: L('Klappkarte 4¼ × 5½ Zoll außen', 'Folded card 4¼ × 5½ in, outside'), region: 'us', paper: 'HalfLetterL', folds: [{ x: 107.95 }], fields: [front([118, 18, 88, 103]), imprint([15, 117, 78, 12])] },
  { id: 'card-us-inside', label: L('Klappkarte 4¼ × 5½ Zoll innen', 'Folded card 4¼ × 5½ in, inside'), region: 'us', paper: 'HalfLetterL', folds: [{ x: 107.95 }], fields: [inside([120, 13, 84, 113])] },
  { id: 'labels-a4', label: L('Etiketten 70 × 37 mm (A4)', 'Labels 70 × 37 mm (A4)'), region: 'din', paper: 'A4P', folds: [], fields: labels(3, 8, 70, 37, 0, 0.5, 70, 37, 5) },
  { id: 'labels-letter', label: L('Etiketten 2⅝ × 1 Zoll (US Letter)', 'Labels 2⅝ × 1 in (US Letter)'), region: 'us', paper: 'Letter', folds: [], fields: labels(3, 10, 66.675, 25.4, 4.7625, 12.7, 69.85, 25.4, 3) },
];

/** Blatt so auf der Matte, dass der Stift möglichst viel davon erreicht: mittig und unten angelegt. */
export const occasionPaper = (o: Occasion): Paper => placePaper(newPaper(o.paper), { h: 'center', v: 'end' });

/** Felder, die der Stift auf diesem Blatt ganz erreicht. Den anderen fehlt der Streifen oben auf der Matte. */
export function reachableFields(o: Occasion, paper: Paper = occasionPaper(o), offset: Offset = NO_OFFSET): Set<string> {
  const all = limits(paper, offset);
  return new Set(o.fields.filter((f) => reaches(all, { minX: f.x, minY: f.y, maxX: f.x + f.w, maxY: f.y + f.h })).map((f) => f.id));
}

/** Der Teil eines Felds, den der Stift erreicht. Bliebe zu wenig zum Schreiben, behält das Feld seinen Platz. */
function within(f: OccasionField, all: readonly Limit[]): Rect {
  const box = { minX: f.x, minY: f.y, maxX: f.x + f.w, maxY: f.y + f.h };
  if (reaches(all, box)) return box;
  const b = reachableBox(box, all);
  return b.maxX - b.minX > f.w / 2 && b.maxY - b.minY > Math.min(f.h / 2, 10) ? b : box;
}

/** Setzt die ausgefüllten Felder als eingepasste Texte. Leere Felder ergeben keine Ebene. */
export function fillOccasion(o: Occasion, values: Readonly<Record<string, string>>, face: FontFace, paper: Paper = occasionPaper(o), offset: Offset = NO_OFFSET): (PlacedText & { field: OccasionField })[] {
  const all = limits(paper, offset);
  return o.fields.flatMap((f) => {
    const text = Object.hasOwn(values, f.id) ? values[f.id]!.trim() : '';
    if (!text) return [];
    const placed = frameText(text, face, paper, within(f, all), true, { onRuling: false, align: f.align ?? 'left', size: f.size, frame: { maxSize: f.size, align: f.valign ?? 'top', keepLines: !f.flow } });
    return [{ ...placed, field: f }];
  });
}

/** Datum, wie man es in einem Brief schreibt: „27. Dezember 2026“, „December 27, 2026“. */
export const letterDate = (date: Date, lang: Lang): string => new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-US', { dateStyle: 'long' }).format(date);
