/** Merkmale eines zugeordneten Buchstabens, aus denen die Sicherheit entsteht. */
export interface Traits {
  /** Anteil aller Zerlegungen des Worts, die dasselbe Stück wählen. */
  prob: number;
  /** Abstand zur besten Vorlage, 0..1. */
  shape: number;
  /** Vorsprung vor dem ähnlichsten anderen Buchstaben. */
  lead: number;
  /** Mittlerer Formabstand des Worts, schlechtester Nachbar. */
  word: number;
  near: number;
  /** Vorsprung der Wortlage vor jeder anderen, je Wurzel der Weglänge. */
  margin: number;
  /** Fehlende Buchstaben und übrige Tinte im Wort. */
  faults: number;
  /** Seiten, an denen der Stift abgesetzt hat (0..2). */
  free: number;
  learned: number;
  ink: number;
  /** Abstand der Punkte zur üblichen Lage, 1 wenn sie fehlen, 0 wenn keine nötig sind. */
  mark: number;
}

export const SURE = 0.9;

export function confidenceOf(t: Traits): number {
  return t.prob * Math.max(0, 1 - t.shape);
}
