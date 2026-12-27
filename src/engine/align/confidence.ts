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

/** Eingänge der logistischen Funktion. */
export function inputs(t: Traits, page: number): number[] {
  const p = Math.min(0.999, Math.max(0.001, t.prob));
  return [
    Math.log(p / (1 - p)),
    p > 0.95 ? 1 : 0,
    t.shape,
    Math.max(0, t.shape - 0.25),
    Math.min(0.3, Math.max(-0.2, t.lead)),
    t.word,
    t.near,
    Math.log1p(Math.max(0, Math.min(20, t.margin))),
    Math.min(3, t.faults),
    t.free,
    t.free === 2 ? 1 : 0,
    t.learned,
    Math.log(t.ink + 0.1),
    t.mark,
    page,
  ];
}

/** Geeicht mit tools/pruefstand/textprobe-eichen.ts auf der Abstimmmenge, nicht von Hand ändern. */
const BIAS = 3.142;
const WEIGHTS: readonly number[] = [0.156, -0.191, -8.704, 5.907, 1.096, 1.479, -2.069, 0.080, -0.469, 0.472, 0.859, -0.822, 0.676, -1.181, -5.483];

/** Wird ohne Nachfrage übernommen? In verbundener Schrift sind falsche Grenzen häufiger, dort gilt mehr. */
export const isSure = (t: Traits, confidence: number): boolean => confidence >= (t.free === 2 ? 0.96 : 0.98);

export function confidenceOf(t: Traits, page: number): number {
  let z = BIAS;
  inputs(t, page).forEach((v, i) => (z += v * WEIGHTS[i]!));
  return 1 / (1 + Math.exp(-z));
}
